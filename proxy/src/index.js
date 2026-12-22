// Cloudflare Worker proxy that pays for Civic Library's default Gemini model calls
// and serves the library's five read-only tools over stateless MCP (/mcp).
// Accepts OpenAI-compatible POST /v1/chat/completions from allowed origins without a
// visitor key, adds the site's GEMINI_API_KEY secret, pins the model to GEMINI_MODEL,
// enforces per-visitor IP and whole-site daily limits, caps request size and output
// tokens, and streams Gemini's reply back unchanged.

import { CivicMcpServer } from "./mcp.js";

/**
 * SQLite-backed Durable Object that counts site-wide requests per UTC day so the free
 * allowance cannot be exceeded across concurrent visitors or edge locations.
 */
export class DailyQuota {
  /**
   * Store the Durable Object state and initialise its counter table on first use.
   *
   * :param state: Cloudflare DurableObjectState providing storage.sql.
   */
  constructor(state) {
    this.state = state;
    this.ready = false;
  }

  /**
   * Ensure the daily_counts SQLite table exists.
   */
  ensureTable() {
    if (this.ready) {
      return;
    }
    this.state.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS daily_counts (day TEXT PRIMARY KEY, count INTEGER NOT NULL)",
    );
    this.ready = true;
  }

  /**
   * Consume one request from the given UTC day's allowance if under the limit.
   *
   * :param day: UTC date key in YYYY-MM-DD format.
   * :param limit: Maximum allowed requests for the day.
   * :return: Object with allowed (boolean), count (number), and limit (number).
   */
  consume(day, limit) {
    this.ensureTable();
    const rows = this.state.storage.sql
      .exec("SELECT count FROM daily_counts WHERE day = ?", day)
      .toArray();
    const current = rows.length ? Number(rows[0].count) : 0;
    if (current >= limit) {
      return { allowed: false, count: current, limit };
    }
    const next = current + 1;
    this.state.storage.sql.exec(
      "INSERT INTO daily_counts (day, count) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET count = count + 1",
      day,
    );
    // Drop previous days so storage stays tiny.
    this.state.storage.sql.exec("DELETE FROM daily_counts WHERE day < ?", day);
    return { allowed: true, count: next, limit };
  }

  /**
   * Handle internal requests from the proxy Worker to consume daily quota.
   *
   * :param request: Internal Fetch Request with JSON { day, limit }.
   * :return: JSON Response with { allowed, count, limit }.
   */
  async fetch(request) {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }
    const { day, limit } = await request.json();
    const result = this.consume(String(day), Number(limit));
    return Response.json(result);
  }
}

/**
 * Proxies chat completion requests from the browser runtime to Gemini's OpenAI-compatible
 * endpoint. Holds no instance state; every rule lives on static methods.
 */
export class GeminiProxy {
  /**
   * Gemini's OpenAI-compatible chat completions endpoint.
   */
  static UPSTREAM_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

  /**
   * The single API path this proxy serves.
   */
  static CHAT_PATH = "/v1/chat/completions";

  /**
   * Fallback output token cap when MAX_TOKENS is unset or invalid.
   */
  static DEFAULT_MAX_TOKENS = 4096;

  /**
   * Fallback request body size cap in bytes (128 KiB) when MAX_BODY_BYTES is unset or invalid.
   */
  static DEFAULT_MAX_BODY_BYTES = 131072;

  /**
   * Fallback whole-site daily request cap when DAILY_LIMIT is unset or invalid.
   */
  static DEFAULT_DAILY_LIMIT = 450;

  /**
   * The message when Gemini stays overloaded after every retry.
   */
  static BUSY_MESSAGE = "The free AI model is very busy right now. Please ask again in a minute, or add your own key in ⚙ AI model settings.";

  /**
   * How long to wait before each retry when Gemini answers 503, "high demand", in milliseconds.
   */
  static RETRY_DELAYS_MS = [400, 1200];

  /**
   * The message when the site's or Google's allowance is used up.
   */
  static LIMIT_MESSAGE = "Today's free allowance on this site is used up. To keep going, add your own key in ⚙ AI model settings.";

  /**
   * Handle an incoming HTTP request to the Worker.
   *
   * :param request: The incoming Fetch Request.
   * :param env: The Worker's environment bindings and variables.
   * :return: A Fetch Response with CORS headers when the origin is allowed.
   */
  static async handle(request, env) {
    const url = new URL(request.url);
    if (url.pathname === CivicMcpServer.PATH || url.pathname === `${CivicMcpServer.PATH}/`) {
      return CivicMcpServer.handle(request, env);
    }

    const allowedOrigins = GeminiProxy.parseAllowedOrigins(env.ALLOWED_ORIGINS);
    const origin = request.headers.get("Origin") || "";
    const corsOrigin = origin && allowedOrigins.has(origin) ? origin : null;

    if (request.method === "OPTIONS") {
      return GeminiProxy.preflightResponse(corsOrigin);
    }

    if (url.pathname !== GeminiProxy.CHAT_PATH) {
      return GeminiProxy.textError(404, "Not found.", corsOrigin);
    }

    if (request.method !== "POST") {
      return GeminiProxy.textError(405, "Method not allowed.", corsOrigin, { Allow: "POST, OPTIONS" });
    }

    // Browser requests from an unlisted origin are refused. Non-browser callers send no
    // Origin header; they are still subject to body size and rate limits.
    if (origin && !corsOrigin) {
      return GeminiProxy.textError(403, "Origin not allowed.", null);
    }

    if (!env.GEMINI_API_KEY || !env.GEMINI_MODEL) {
      return GeminiProxy.textError(503, "The site's free AI proxy is not configured yet.", corsOrigin);
    }

    const visitorAllowed = await GeminiProxy.checkVisitorLimit(request, env);
    if (!visitorAllowed) {
      return GeminiProxy.textError(429, GeminiProxy.LIMIT_MESSAGE, corsOrigin);
    }

    return GeminiProxy.forwardChat(request, env, corsOrigin);
  }

  /**
   * Extract the visitor's IP address for per-visitor rate limiting.
   *
   * :param request: The incoming Fetch Request.
   * :return: An IP string, or "unknown" when no IP header is present.
   */
  static clientIp(request) {
    const cfIp = request.headers.get("CF-Connecting-IP");
    if (cfIp && cfIp.trim()) {
      return cfIp.trim();
    }
    const forwarded = request.headers.get("X-Forwarded-For");
    if (forwarded) {
      const first = forwarded.split(",")[0].trim();
      if (first) {
        return first;
      }
    }
    return "unknown";
  }

  /**
   * Enforce the per-visitor IP rate limit via Cloudflare's Workers rate-limiting binding.
   *
   * :param request: The incoming Fetch Request.
   * :param env: The Worker's environment bindings.
   * :return: True when the visitor is within the rate limit.
   */
  static async checkVisitorLimit(request, env) {
    if (!env.VISITOR_LIMITER || typeof env.VISITOR_LIMITER.limit !== "function") {
      return true;
    }
    const { success } = await env.VISITOR_LIMITER.limit({ key: GeminiProxy.clientIp(request) });
    return Boolean(success);
  }

  /**
   * Enforce the whole-site UTC daily request cap via the DailyQuota Durable Object.
   *
   * :param env: The Worker's environment bindings and variables.
   * :return: True when the daily allowance has not been exhausted.
   */
  static async checkDailyLimit(env) {
    if (!env.DAILY_QUOTA) {
      return true;
    }
    const limit = GeminiProxy.positiveInt(env.DAILY_LIMIT, GeminiProxy.DEFAULT_DAILY_LIMIT);
    const day = new Date().toISOString().slice(0, 10);
    const id = env.DAILY_QUOTA.idFromName("global");
    const stub = env.DAILY_QUOTA.get(id);
    const response = await stub.fetch("https://daily-quota/consume", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ day, limit }),
    });
    if (!response.ok) {
      return false;
    }
    const result = await response.json();
    return Boolean(result.allowed);
  }

  /**
   * Parse the comma-separated ALLOWED_ORIGINS variable into a set of trimmed origins.
   *
   * :param raw: The ALLOWED_ORIGINS string from wrangler.toml or Worker settings.
   * :return: A Set of allowed origin strings (scheme + host + optional port).
   */
  static parseAllowedOrigins(raw) {
    const origins = new Set();
    for (const part of String(raw || "").split(",")) {
      const value = part.trim().replace(/\/+$/, "");
      if (value) {
        origins.add(value);
      }
    }
    return origins;
  }

  /**
   * Parse a positive integer environment variable, falling back when unset or invalid.
   *
   * :param raw: The raw environment variable value.
   * :param fallback: The default positive integer.
   * :return: A positive integer.
   */
  static positiveInt(raw, fallback) {
    const value = Number.parseInt(String(raw ?? ""), 10);
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  /**
   * Build CORS response headers for an allowed origin.
   *
   * :param corsOrigin: The matched Origin header value, or null.
   * :return: A plain headers object.
   */
  static corsHeaders(corsOrigin) {
    if (!corsOrigin) {
      return { Vary: "Origin" };
    }
    return {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
  }

  /**
   * Answer a CORS preflight OPTIONS request.
   *
   * :param corsOrigin: The matched Origin header value, or null.
   * :return: A 204 response when allowed, or 403 when disallowed.
   */
  static preflightResponse(corsOrigin) {
    if (!corsOrigin) {
      return new Response(null, { status: 403, headers: { Vary: "Origin" } });
    }
    return new Response(null, {
      status: 204,
      headers: GeminiProxy.corsHeaders(corsOrigin),
    });
  }

  /**
   * Build a plain-text error response, always including CORS headers for allowed origins
   * so the browser runtime can read and display the message.
   *
   * :param status: The HTTP status code.
   * :param message: Short plain-text error message.
   * :param corsOrigin: The matched Origin header value, or null.
   * :param extraHeaders: Optional additional headers.
   * :return: A Fetch Response with Content-Type: text/plain.
   */
  static textError(status, message, corsOrigin, extraHeaders = {}) {
    return new Response(message, {
      status,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        ...GeminiProxy.corsHeaders(corsOrigin),
        ...extraHeaders,
      },
    });
  }

  /**
   * Read the request body up to maxBytes so oversized payloads are rejected before parsing.
   *
   * :param request: The incoming Fetch Request.
   * :param maxBytes: Maximum permitted body length in bytes.
   * :return: The decoded UTF-8 text, or null when the body exceeds maxBytes.
   */
  static async readCappedText(request, maxBytes) {
    const contentLength = Number.parseInt(request.headers.get("Content-Length") || "", 10);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return null;
    }
    if (!request.body) {
      return "";
    }
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const combined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(combined);
  }

  /**
   * Call Gemini, trying again when it is briefly overloaded. Without this, one 503 makes the
   * assistant start a step over. Nothing has been streamed yet when the status arrives, so a
   * retry never repeats part of an answer.
   *
   * :param url: The upstream URL.
   * :param init: The fetch options.
   * :param fetchImpl: The fetch function, replaced in tests.
   * :param delays: The wait before each retry, in milliseconds.
   * :return: The first response that is not a 503, or the last 503.
   */
  static async fetchWithRetry(url, init, fetchImpl = fetch, delays = GeminiProxy.RETRY_DELAYS_MS) {
    let response = await fetchImpl(url, init);
    for (const delay of delays) {
      if (response.status !== 503) {
        break;
      }
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, delay));
      response = await fetchImpl(url, init);
    }
    return response;
  }

  /**
   * Build the sanitized upstream payload: pin the model, enforce max_tokens, and keep only
   * the chat-completion fields the browser runtime sends.
   *
   * :param incoming: The parsed JSON object from the browser.
   * :param model: The configured GEMINI_MODEL name.
   * :param maxTokens: The configured output token cap.
   * :return: A plain object ready to serialize for Gemini.
   */
  static buildUpstreamBody(incoming, model, maxTokens) {
    const payload = {
      model,
      messages: incoming.messages,
      stream: incoming.stream !== false,
      max_tokens: maxTokens,
    };
    if (Array.isArray(incoming.tools) && incoming.tools.length > 0) {
      payload.tools = incoming.tools;
      if (incoming.tool_choice !== undefined) {
        payload.tool_choice = incoming.tool_choice;
      }
    }
    return payload;
  }

  /**
   * Validate the request, check the whole-site daily cap, forward to Gemini with the site's
   * secret key, and stream the reply back unchanged. Never forwards any Authorization header
   * from the browser.
   *
   * :param request: The incoming Fetch Request.
   * :param env: The Worker's environment bindings and variables.
   * :param corsOrigin: The matched Origin header value, or null.
   * :return: The streamed upstream Response or a plain-text error Response.
   */
  static async forwardChat(request, env, corsOrigin) {
    const maxBytes = GeminiProxy.positiveInt(env.MAX_BODY_BYTES, GeminiProxy.DEFAULT_MAX_BODY_BYTES);
    const rawBody = await GeminiProxy.readCappedText(request, maxBytes);
    if (rawBody === null) {
      return GeminiProxy.textError(413, "Request body is too large.", corsOrigin);
    }

    let incoming;
    try {
      incoming = JSON.parse(rawBody);
    } catch {
      return GeminiProxy.textError(400, "Request body must be valid JSON.", corsOrigin);
    }

    if (!incoming || typeof incoming !== "object" || !Array.isArray(incoming.messages) || incoming.messages.length === 0) {
      return GeminiProxy.textError(400, "Request must include a non-empty messages list.", corsOrigin);
    }

    const dailyAllowed = await GeminiProxy.checkDailyLimit(env);
    if (!dailyAllowed) {
      return GeminiProxy.textError(429, GeminiProxy.LIMIT_MESSAGE, corsOrigin);
    }

    const maxTokens = GeminiProxy.positiveInt(env.MAX_TOKENS, GeminiProxy.DEFAULT_MAX_TOKENS);
    const upstreamBody = GeminiProxy.buildUpstreamBody(incoming, env.GEMINI_MODEL, maxTokens);

    // Build a fresh header set so no browser Authorization or Cookie header is ever forwarded.
    let upstream;
    try {
      upstream = await GeminiProxy.fetchWithRetry(GeminiProxy.UPSTREAM_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.GEMINI_API_KEY}`,
        },
        body: JSON.stringify(upstreamBody),
      });
    } catch {
      return GeminiProxy.textError(502, "Could not reach the AI provider. Please try again in a moment.", corsOrigin);
    }

    if (upstream.status === 503) {
      await upstream.body?.cancel();
      return GeminiProxy.textError(503, GeminiProxy.BUSY_MESSAGE, corsOrigin);
    }

    if (upstream.status === 429) {
      return GeminiProxy.textError(429, GeminiProxy.LIMIT_MESSAGE, corsOrigin);
    }

    const responseHeaders = new Headers(GeminiProxy.corsHeaders(corsOrigin));
    responseHeaders.set("Cache-Control", "no-store");
    const contentType = upstream.headers.get("Content-Type");
    if (contentType) {
      responseHeaders.set("Content-Type", contentType);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  }
}

export default {
  /**
   * Worker entry point.
   *
   * :param request: The incoming Fetch Request.
   * :param env: The Worker's environment bindings and variables.
   * :return: The HTTP Response.
   */
  async fetch(request, env) {
    return GeminiProxy.handle(request, env);
  },
};
