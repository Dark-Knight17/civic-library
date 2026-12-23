// Build the public static bundle in dist/ for Cloudflare Pages.
// Checks that civic_library.network.json names the same default model as GEMINI_MODEL in
// proxy/wrangler.toml, then copies only the files visitors and other agentic sites should
// fetch, leaving out source tools, the Worker proxy, PDFs, editor folders, and git metadata.
//
// Usage:
//   node scripts/build-dist.mjs

import { cp, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Copies the allow-listed public files and folders of Civic Library into dist/.
 */
export class DistBuilder {
  /**
   * Public top-level files to copy into dist/.
   */
  static PUBLIC_FILES = [
    "index.html",
    "styles.css",
    "favicon.svg",
    "social.png",
    "404.html",
    "_headers",
    "agent-manifest.json",
    "civic_library.network.json",
    "links.json",
    "agent-mcp.json",
    "site.js",
    "site-actions.js",
  ];

  /**
   * Public top-level directories to copy recursively into dist/.
   */
  static PUBLIC_DIRS = [
    "js",
    "data",
    "runtime",
    "bridge",
    "fonts",
    ".well-known",
  ];

  /**
   * Relative path to the Worker config that holds the authoritative GEMINI_MODEL value.
   */
  static WRANGLER_CONFIG = "proxy/wrangler.toml";

  /**
   * Relative path to the built network JSON whose llm_config.model_name must match.
   */
  static NETWORK_FILE = "civic_library.network.json";

  /**
   * Resolve the repository root from this script's location.
   *
   * :return: Absolute path to the repository root.
   */
  static repoRoot() {
    return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  }

  /**
   * Read a string variable from the [vars] table of a wrangler.toml file.
   *
   * :param tomlText: Raw text of wrangler.toml.
   * :param name: Variable key to look up inside [vars].
   * :return: The trimmed string value, or null when missing or empty.
   */
  static readWranglerVar(tomlText, name) {
    let inVars = false;
    for (const rawLine of tomlText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) {
        continue;
      }
      const section = line.match(/^\[+([^\]]+)\]+/);
      if (section) {
        inVars = section[1].trim() === "vars";
        continue;
      }
      if (!inVars) {
        continue;
      }
      const assign = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.+)$/);
      if (!assign || assign[1] !== name) {
        continue;
      }
      const valuePart = assign[2].trim();
      const quoted = valuePart.match(/^"([^"]*)"(?:\s*(?:#.*)?)?$/)
        || valuePart.match(/^'([^']*)'(?:\s*(?:#.*)?)?$/);
      if (!quoted) {
        return null;
      }
      const value = quoted[1].trim();
      return value || null;
    }
    return null;
  }

  /**
   * Verify that GEMINI_MODEL in proxy/wrangler.toml matches llm_config.model_name in the
   * built civic_library.network.json before copying any files into dist/.
   *
   * :param root: Absolute path to the repository root.
   * :return: The verified model name.
   * :raises Error: When either value is missing or the two values differ.
   */
  static async checkModelSync(root) {
    const wranglerPath = path.join(root, DistBuilder.WRANGLER_CONFIG);
    const networkPath = path.join(root, DistBuilder.NETWORK_FILE);
    const wranglerText = await readFile(wranglerPath, "utf8");
    const networkJson = JSON.parse(await readFile(networkPath, "utf8"));

    const proxyModel = DistBuilder.readWranglerVar(wranglerText, "GEMINI_MODEL");
    const rawNetworkModel = networkJson?.llm_config?.model_name;
    const networkModel = typeof rawNetworkModel === "string" && rawNetworkModel.trim()
      ? rawNetworkModel.trim()
      : null;

    if (!proxyModel || !networkModel || proxyModel !== networkModel) {
      const shownProxy = proxyModel ? `"${proxyModel}"` : "(missing)";
      const shownNetwork = networkModel ? `"${networkModel}"` : "(missing)";
      throw new Error(
        `Model mismatch: ${DistBuilder.WRANGLER_CONFIG} has GEMINI_MODEL=${shownProxy}, `
        + `but ${DistBuilder.NETWORK_FILE} has llm_config.model_name=${shownNetwork}. `
        + `Update civic_library.hocon to match ${DistBuilder.WRANGLER_CONFIG} and rebuild with build_network.mjs.`,
      );
    }
    return proxyModel;
  }

  /**
   * Check model sync, clean dist/, and copy every allow-listed public file and folder into it.
   *
   * :param root: Absolute path to the repository root.
   * :return: The absolute path to the built dist/ folder and count of top-level entries copied.
   */
  static async build(root = DistBuilder.repoRoot()) {
    await DistBuilder.checkModelSync(root);

    const outDir = path.join(root, "dist");
    await rm(outDir, { recursive: true, force: true });
    await mkdir(outDir, { recursive: true });

    for (const file of DistBuilder.PUBLIC_FILES) {
      const src = path.join(root, file);
      const info = await stat(src);
      if (!info.isFile()) {
        throw new Error(`Expected public file, found non-file: ${file}`);
      }
      await cp(src, path.join(outDir, file));
    }

    for (const dir of DistBuilder.PUBLIC_DIRS) {
      const src = path.join(root, dir);
      const info = await stat(src);
      if (!info.isDirectory()) {
        throw new Error(`Expected public directory, found non-directory: ${dir}`);
      }
      await cp(src, path.join(outDir, dir), { recursive: true });
    }

    const entries = await readdir(outDir);
    return { outDir, entries };
  }

  /**
   * Run the build from the command line and report what was written.
   *
   * :return: Process exit code (0 on success, 1 on failure).
   */
  static async main() {
    try {
      const { outDir, entries } = await DistBuilder.build();
      console.log(`Built ${outDir} with ${entries.length} entries: ${entries.sort().join(", ")}`);
      return 0;
    } catch (error) {
      console.error(`dist build failed: ${error.message}`);
      return 1;
    }
  }
}

process.exitCode = await DistBuilder.main();
