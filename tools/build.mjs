#!/usr/bin/env node
// Builds every app's network with the official build script, after syncing copies.
//
//   node tools/build.mjs          sync, then write each <network>.network.json and its files
//   node tools/build.mjs --check  exit 1 if a copy or a built file is out of date
//
// The official script (tools/agentify-website/scripts/build_network.mjs) does the work
// and all validation; this only runs it for each app.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APPS, sync } from "./sync.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = path.join(ROOT, "tools/agentify-website/scripts/build_network.mjs");

const check = process.argv.includes("--check");
const problems = await sync(check);
if (problems.length) {
  for (const problem of problems) console.error(`OUT OF DATE: ${problem}`);
  console.error("Run: node tools/sync.mjs");
  process.exit(1);
}
let failed = 0;
for (const app of APPS) {
  const dir = path.join("apps", app);
  const args = [BUILD, path.join(dir, `${app}.hocon`), "--manifest", path.join(dir, "agent-manifest.json")];
  if (check) args.push("--check");
  console.log(`\n== ${app} ==`);
  const run = spawnSync(process.execPath, args, { cwd: ROOT, stdio: "inherit" });
  if (run.status !== 0) failed += 1;
}
process.exit(failed ? 1 : 0);
