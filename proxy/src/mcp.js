// Stateless MCP (Model Context Protocol, Streamable HTTP 2025-11-25) endpoint for Civic Library.
// Exposes the same seven read-only tools as the page, reusing SiteActions definitions from
// site-actions.js, schema validation from runtime/actions.js, and Library from js/library.js
// loaded from the live site's data/*.json (cached in memory per Worker isolate).

import { Library } from "../../js/library.js";
import { SiteActions } from "../../site-actions.js";
import { cloneData, validateData } from "../../runtime/actions.js";

/**
 * Stateless Model Context Protocol handler for Civic Library's seven read-only tools.
 * Holds only an in-memory cache of the loaded Library fetched from the live static site.
 */
export class CivicMcpServer {
  /**
   * The MCP HTTP endpoint path served by this Worker.
   */
  static PATH = "/mcp";

  /**
   * Protocol versions this server negotiates in initialize, newest first.
   */
  static SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

  /**
   * Default protocol version returned when a client asks for an unsupported version.
   */
  static DEFAULT_VERSION = "2025-11-25";

  /**
   * Server metadata returned during MCP initialization.
   */
  static SERVER_INFO = {
    name: "civic-library",
    title: "Civic Library",
    version: "1.0.0",
  };

  /**
   * Brief grounding note returned to MCP clients on initialize.
   */
  static INSTRUCTIONS = "Read-only tools for Nigeria's 1999 Constitution as altered to 2023, plus the Sixth Alteration (2026) clause by clause, the consumer parts of the Federal Competition and Consumer Protection Act, 2018 (FCCPA), the main parts of the Police Act, 2020, the Anti-Torture Act, 2017, the Violence Against Persons (Prohibition) Act, 2015 (VAPP Act), the Lagos State law on domestic violence, 2007, the main parts of the Child's Rights Act, 2003, the Labour Act and the Data Protection Act, 2023, and the Freedom of Information Act, 2011. Quote only from tool results and name the section.";

  /**
   * Fallback origin used to fetch data/constitution.json, data/changes.json and data/acts.json.
   */
  static DEFAULT_SITE_ORIGIN = "https://civic-library.pages.dev";

  /**
   * Maximum JSON-RPC request body size in bytes (64 KiB).
   */
  static MAX_BODY_BYTES = 65536;

  /**
   * Cached loading promises keyed by site origin so each isolate fetches the JSON once.
   */
  static libraryCache = new Map();

  /**
   * Return the seven tool definitions directly from SiteActions, paired with the Library
   * method that runs each one.
   *
   * :return: Array of { action, run } entries in the site's canonical order.
   */
  static toolEntries() {
    return [
      {
        action: SiteActions.searchAction(),
        run: (library, args) => library.search(args.query, args.limit || 6, args.chapter || ""),
      },
      {
        action: SiteActions.sectionAction(),
        run: (library, args) => library.getSection(args.section, args.subsection || ""),
      },
      {
        action: SiteActions.scheduleAction(),
        run: (library, args) => library.getSchedule(args.schedule, args.query || ""),
      },
      {
        action: SiteActions.changesAction(),
        run: (library, args) => library.listChanges(args.alteration || ""),
      },
      {
        action: SiteActions.infoAction(),
        run: (library) => library.info(),
      },
      {
        action: SiteActions.searchActsAction(),
        run: (library, args) => library.searchActs(args.query, args.limit || 4, args.state || ""),
      },
      {
        action: SiteActions.actSectionAction(),
        run: (library, args) => library.getActSection(args.act, args.section, args.subsection || ""),
      },
    ];
  }

  /**
   * Build the MCP tools/list payload from SiteActions definitions.
   *
   * :return: Array of MCP Tool objects.
   */
  static listTools() {
    return CivicMcpServer.toolEntries().map(({ action }) => ({
      name: action.name,
      description: action.description,
      inputSchema: action.inputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    }));
  }

  /**
   * Fetch data/constitution.json, data/changes.json and data/acts.json from the live site once per isolate
   * and construct a shared Library instance. Failed loads are cleared so the next call retries.
   *
   * :param siteOrigin: Base HTTPS origin serving data/*.json.
   * :param fetchImpl: Fetch implementation (defaults to globalThis.fetch).
   * :return: A promise resolving to the constructed Library.
   */
  static loadLibrary(siteOrigin, fetchImpl = fetch) {
    const base = String(siteOrigin || CivicMcpServer.DEFAULT_SITE_ORIGIN).replace(/\/+$/, "");
    let cached = CivicMcpServer.libraryCache.get(base);
    if (!cached) {
      cached = Promise.all([
        fetchImpl(`${base}/data/constitution.json`).then(Library.json),
        fetchImpl(`${base}/data/changes.json`).then(Library.json),
        fetchImpl(`${base}/data/acts.json`).then(Library.json),
      ]).then((files) => new Library(...files));
      cached.catch(() => {
        CivicMcpServer.libraryCache.delete(base);
      });
      CivicMcpServer.libraryCache.set(base, cached);
    }
    return cached;
  }

  /**
   * Build CORS headers allowing any origin to call the public read-only MCP endpoint.
   *
   * :return: Plain headers object for CORS.
   */
  static corsHeaders() {
    return {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
      "Access-Control-Expose-Headers": "MCP-Protocol-Version, Mcp-Session-Id",
      "Access-Control-Max-Age": "86400",
    };
  }

  /**
   * Build a JSON-RPC 2.0 success HTTP response with CORS headers.
   *
   * :param id: The JSON-RPC request id.
   * :param result: The JSON-RPC result object.
   * :param protocolVersion: Optional MCP-Protocol-Version response header value.
   * :return: HTTP 200 Fetch Response.
   */
  static jsonRpcResult(id, result, protocolVersion = "") {
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CivicMcpServer.corsHeaders(),
    };
    if (protocolVersion) {
      headers["MCP-Protocol-Version"] = protocolVersion;
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
      status: 200,
      headers,
    });
  }

  /**
   * Build a JSON-RPC 2.0 error HTTP response with CORS headers.
   *
   * :param status: HTTP status code (200 for RPC-level errors, 400/413/429 for HTTP errors).
   * :param id: The JSON-RPC request id, or null when unavailable.
   * :param code: Standard JSON-RPC 2.0 numeric error code.
   * :param message: Short plain error message.
   * :return: Fetch Response with JSON-RPC error payload.
   */
  static jsonRpcError(status, id, code, message) {
    return new Response(JSON.stringify({
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message },
    }), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...CivicMcpServer.corsHeaders(),
      },
    });
  }

  /**
   * Read the request body up to maxBytes so oversized payloads are rejected before parsing.
   *
   * :param request: The incoming Fetch Request.
   * :param maxBytes: Maximum permitted body length in bytes.
   * :return: Decoded UTF-8 text, or null when the body exceeds maxBytes.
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
   * Extract the caller's IP address for per-IP rate limiting.
   *
   * :param request: The incoming Fetch Request.
   * :return: Client IP string, or "unknown".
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
   * Check per-IP rate limit on /mcp using MCP_LIMITER (or VISITOR_LIMITER as fallback).
   *
   * :param request: The incoming Fetch Request.
   * :param env: Worker environment bindings.
   * :return: True when the caller is within the rate limit.
   */
  static async checkRateLimit(request, env) {
    const limiter = env.MCP_LIMITER || env.VISITOR_LIMITER;
    if (!limiter || typeof limiter.limit !== "function") {
      return true;
    }
    const { success } = await limiter.limit({ key: CivicMcpServer.clientIp(request) });
    return Boolean(success);
  }

  /**
   * Negotiate the MCP protocol version for initialize.
   *
   * :param requested: The protocolVersion string from params, if any.
   * :return: A supported MCP protocol version string.
   */
  static negotiateVersion(requested) {
    if (typeof requested === "string" && CivicMcpServer.SUPPORTED_VERSIONS.includes(requested)) {
      return requested;
    }
    return CivicMcpServer.DEFAULT_VERSION;
  }

  /**
   * Validate arguments with runtime/actions.js and run one tool against the shared Library.
   *
   * :param params: The JSON-RPC tools/call params ({ name, arguments }).
   * :param env: Worker environment variables.
   * :return: Either { rpcError } for unknown tools or { toolResult } for MCP CallToolResult.
   */
  static async callTool(params, env) {
    const name = typeof params?.name === "string" ? params.name : "";
    const entry = CivicMcpServer.toolEntries().find((item) => item.action.name === name);
    if (!entry) {
      return { rpcError: { code: -32602, message: `Unknown tool: ${name || "(blank)"}` } };
    }

    let args;
    try {
      args = cloneData(params?.arguments ?? {});
      validateData(entry.action.inputSchema, args);
    } catch (error) {
      return {
        toolResult: {
          content: [{ type: "text", text: String(error.message || error) }],
          isError: true,
        },
      };
    }

    let library;
    try {
      library = await CivicMcpServer.loadLibrary(env.SITE_ORIGIN);
    } catch (error) {
      return {
        toolResult: {
          content: [{ type: "text", text: `Could not load library data: ${error.message}` }],
          isError: true,
        },
      };
    }

    const result = entry.run(library, args);
    if (result && result.ok === false) {
      return {
        toolResult: {
          content: [{ type: "text", text: result.reason || "The library refused the request." }],
          isError: true,
        },
      };
    }

    return {
      toolResult: {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        isError: false,
      },
    };
  }

  /**
   * Handle an incoming HTTP request to /mcp according to MCP Streamable HTTP (2025-11-25).
   *
   * :param request: The incoming Fetch Request.
   * :param env: Worker environment bindings and variables.
   * :return: A Fetch Response with CORS headers.
   */
  static async handle(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CivicMcpServer.corsHeaders() });
    }

    // Stateless server: no standalone SSE stream (GET) and no session teardown (DELETE).
    if (request.method !== "POST") {
      return new Response("Method not allowed. Use POST for stateless MCP JSON-RPC requests.", {
        status: 405,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          Allow: "POST, OPTIONS",
          ...CivicMcpServer.corsHeaders(),
        },
      });
    }

    const allowed = await CivicMcpServer.checkRateLimit(request, env);
    if (!allowed) {
      return CivicMcpServer.jsonRpcError(429, null, -32000, "Rate limit exceeded. Please try again shortly.");
    }

    const rawBody = await CivicMcpServer.readCappedText(request, CivicMcpServer.MAX_BODY_BYTES);
    if (rawBody === null) {
      return CivicMcpServer.jsonRpcError(413, null, -32600, "Request body is too large.");
    }

    let message;
    try {
      message = JSON.parse(rawBody);
    } catch {
      return CivicMcpServer.jsonRpcError(400, null, -32700, "Parse error: request body must be valid JSON.");
    }

    if (!message || typeof message !== "object" || Array.isArray(message) || message.jsonrpc !== "2.0") {
      return CivicMcpServer.jsonRpcError(400, null, -32600, "Invalid Request: expected a single JSON-RPC 2.0 object.");
    }

    const hasId = Object.hasOwn(message, "id") && message.id !== undefined;
    const method = typeof message.method === "string" ? message.method : "";

    // Notifications (such as notifications/initialized) carry no id and receive 202 Accepted.
    if (!hasId) {
      return new Response(null, {
        status: 202,
        headers: {
          "Cache-Control": "no-store",
          ...CivicMcpServer.corsHeaders(),
        },
      });
    }

    if (!method) {
      return CivicMcpServer.jsonRpcError(400, message.id, -32600, "Invalid Request: method is required.");
    }

    if (method === "initialize") {
      const protocolVersion = CivicMcpServer.negotiateVersion(message.params?.protocolVersion);
      return CivicMcpServer.jsonRpcResult(message.id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: CivicMcpServer.SERVER_INFO,
        instructions: CivicMcpServer.INSTRUCTIONS,
      }, protocolVersion);
    }

    if (method === "ping") {
      return CivicMcpServer.jsonRpcResult(message.id, {});
    }

    if (method === "tools/list") {
      return CivicMcpServer.jsonRpcResult(message.id, {
        tools: CivicMcpServer.listTools(),
      });
    }

    if (method === "tools/call") {
      const outcome = await CivicMcpServer.callTool(message.params, env);
      if (outcome.rpcError) {
        return CivicMcpServer.jsonRpcError(200, message.id, outcome.rpcError.code, outcome.rpcError.message);
      }
      return CivicMcpServer.jsonRpcResult(message.id, outcome.toolResult);
    }

    return CivicMcpServer.jsonRpcError(200, message.id, -32601, `Method not found: ${method}`);
  }
}
