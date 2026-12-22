// Deploy the site to Cloudflare Pages, then the Worker (the Gemini proxy and the MCP server).
// The site goes first, because the Worker reads the Constitution's text from the live site.
//
// Usage, from any folder, with Wrangler installed and logged in:
//   node scripts/deploy.mjs          test, build and deploy
//   node scripts/deploy.mjs --push   push main to GitHub first
//
// It stops at the first step that fails. The output also goes to deploy.log, which git ignores.

import { spawnSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOG = path.join(ROOT, "deploy.log");

/**
 * Print a line and add it to the log.
 *
 * :param text: The line.
 */
function say(text) {
  console.log(text);
  appendFileSync(LOG, `${text}\n`);
}

/**
 * Run one step, and stop the deploy if it fails.
 *
 * :param name: What the step does.
 * :param command: The fixed command line. It runs in a shell, because npm installs Wrangler on
 *   Windows as a .cmd file, which only a shell can start.
 * :param folder: The folder to run it in, from the repository root.
 */
function step(name, command, folder = ".") {
  say(`\n=== ${name}: ${command}`);
  const run = spawnSync(command, { cwd: path.join(ROOT, folder), shell: true, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  say(`${run.stdout || ""}${run.stderr || ""}`.trim());
  if (run.status !== 0) {
    say(`\nSTOPPED: "${name}" failed (exit ${run.status}). Nothing after it ran.`);
    process.exit(1);
  }
}

writeFileSync(LOG, `Deploy started ${new Date().toISOString()}\n`);
step("Test", 'node --test "tests/*.test.mjs"');
if (process.argv.includes("--push")) {
  step("Push", "git push origin main");
}
step("Build", "node scripts/build-dist.mjs");
step("Site", "wrangler pages deploy dist --project-name civic-library --branch main");
step("Worker", "wrangler deploy", "proxy");
say("\nDEPLOYED: the site and the Worker are live.");
