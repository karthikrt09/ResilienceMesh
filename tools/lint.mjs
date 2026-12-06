#!/usr/bin/env node
// Repository lint, with no third-party dependencies:
//   - every JavaScript file we wrote parses (node --check);
//   - every JSON file parses;
//   - no action uses effect "write" (the patched runtime runs it without a dialog, ADR-010);
//   - no TODO or template placeholder is left in our site files;
//   - no secret-looking string is committed.
// The vendored official runtime and skill are checked by their own build, not here.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listFiles } from "./sync.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = [/^node_modules\//, /^\.git\//, /^tools\/agentify-website\//, /^apps\/[^/]+\/runtime\//, /^(shared|apps\/[^/]+)\/vendor\//, /^test-results\//];
const SECRET = [/sk-[A-Za-z0-9_-]{20,}/, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /ghp_[A-Za-z0-9]{30,}/, /xox[bp]-[A-Za-z0-9-]{10,}/];

/**
 * Find lint problems in the repository.
 *
 * :return: A list of "file: problem" strings.
 */
export async function lint() {
  const problems = [];
  const files = (await listFiles(ROOT)).filter((file) => !SKIP.some((re) => re.test(file)));
  for (const file of files) {
    const full = path.join(ROOT, file);
    const ext = path.extname(file);
    if (![".js", ".mjs", ".json", ".hocon", ".html", ".css", ".md"].includes(ext) && path.basename(file) !== "_headers") continue;
    const text = await readFile(full, "utf8");
    for (const re of SECRET) if (re.test(text)) problems.push(`${file}: looks like a secret (${re})`);
    if (ext === ".json") {
      try { JSON.parse(text); } catch (error) { problems.push(`${file}: invalid JSON (${error.message})`); }
    }
    if (ext === ".js" || ext === ".mjs") {
      const run = spawnSync(process.execPath, ["--check", full], { encoding: "utf8" });
      if (run.status !== 0) problems.push(`${file}: does not parse\n${run.stderr}`);
    }
    if (file.startsWith("apps/")) {
      if (/effect:\s*["']write["']|"effect":\s*"write"/.test(text)) problems.push(`${file}: uses effect "write" (ADR-010)`);
      if (/\bTODO\b/.test(text)) problems.push(`${file}: contains TODO`);
      if (/<(read_action|partner_network_url|partner_name|front_agent_name|specialist_name|network_name|Site name)>/.test(text)) problems.push(`${file}: contains a template placeholder`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = await lint();
  for (const problem of problems) console.error(problem);
  console.log(problems.length ? `FAILED: ${problems.length} problem(s).` : "OK: lint passed.");
  process.exit(problems.length ? 1 : 0);
}
