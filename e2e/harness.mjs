// Browser end-to-end harness: serves the sites with the official serve_site.mjs (each on
// its own origin, as in production), builds the test-only third-party caller, and
// launches the preinstalled Playwright Chromium. No network beyond localhost.
import { spawn } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVE = path.join(ROOT, "tools/agentify-website/scripts/serve_site.mjs");
const BUILD = path.join(ROOT, "tools/agentify-website/scripts/build_network.mjs");

export const LOCAL_FIRESCAN_ORIGIN = "http://localhost:8081";

export const URLS = {
  resiliencemesh: "http://127.0.0.1:8080/",
  firescan: "http://localhost:8081/",
  caller: "http://127.0.0.1:8082/",
};

/**
 * Load Playwright (preinstalled globally; ESM cannot import it by bare name there).
 *
 * :return: The playwright module.
 */
export function playwright() {
  return createRequire(import.meta.url)("playwright");
}

/**
 * A static site served by the official serve_site.mjs, with a request log.
 */
export class SiteServer {
  /**
   * :param dir: The site folder.
   * :param port: The port.
   * :param openAs: The host name for its origin (127.0.0.1 or localhost).
   * :param logFile: The JSONL request log path.
   */
  constructor(dir, port, openAs, logFile) {
    Object.assign(this, { dir, port, openAs, logFile, child: null });
  }

  /**
   * Start serving and wait until it prints its URL.
   */
  async start() {
    await writeFile(this.logFile, "");
    this.child = spawn(process.execPath, [SERVE, this.dir, "--port", String(this.port), "--open-as", this.openAs, "--log", this.logFile], { stdio: ["ignore", "pipe", "pipe"] });
    await new Promise((resolve, reject) => {
      let out = "";
      const timer = setTimeout(() => reject(new Error(`serve_site on ${this.port} did not start: ${out}`)), 10000);
      this.child.stdout.on("data", (chunk) => {
        out += chunk;
        if (out.includes("Open ")) { clearTimeout(timer); resolve(); }
      });
      this.child.stderr.on("data", (chunk) => { out += chunk; });
      this.child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`serve_site exited ${code}: ${out}`)); });
    });
  }

  /**
   * Stop serving.
   */
  async stop() {
    if (!this.child) return;
    const child = this.child;
    this.child = null;
    child.removeAllListeners("exit");
    await new Promise((resolve) => { child.once("exit", resolve); child.kill(); });
  }

  /**
   * Forget the requests logged so far.
   */
  async clearLog() {
    await writeFile(this.logFile, "");
  }

  /**
   * The requests logged since the last clear.
   *
   * :return: [{method, path, status, origin, authorization, cookies}].
   */
  async requests() {
    const text = await readFile(this.logFile, "utf8");
    return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  }
}

/**
 * Assemble and build the test-only third-party caller site in a temporary folder.
 *
 * :param tmp: The temporary folder.
 * :return: The site folder.
 */
export async function buildCaller(tmp) {
  const dir = path.join(tmp, "caller");
  await cp(path.join(ROOT, "e2e/fixtures/third-party-caller"), dir, { recursive: true });
  await cp(path.join(ROOT, "tools/agentify-website/runtime"), path.join(dir, "runtime"), { recursive: true });
  // The caller mounts the assistant exactly as FireScan's page does.
  await cp(path.join(ROOT, "apps/firescan/site.js"), path.join(dir, "site.js"));
  const run = spawnSync(process.execPath, [BUILD, path.join(dir, "caller.hocon"), "--manifest", path.join(dir, "agent-manifest.json")], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`caller build failed:\n${run.stdout}${run.stderr}`);
  return dir;
}

/**
 * Copy ResilienceMesh into a temporary folder and point it at the local FireScan.
 *
 * The committed site calls FireScan's hosted https URL. The browser tests need a FireScan
 * they control (request logs, an offline case), so this copy swaps FireScan's hosted
 * origin for http://localhost:8081 in the config, the network source, the manifest and
 * the page's Content-Security-Policy,
 * then rebuilds the copy with the official build script.
 *
 * :param tmp: The temporary folder.
 * :return: The site folder.
 */
export async function localResilienceMesh(tmp) {
  const dir = path.join(tmp, "resiliencemesh");
  await cp(path.join(ROOT, "apps/resiliencemesh"), dir, { recursive: true });
  const { FIRESCAN } = await import(pathToFileURL(path.join(ROOT, "apps/resiliencemesh/js/config.js")).href);
  for (const rel of ["js/config.js", "resiliencemesh.hocon", "agent-manifest.json", "index.html"]) {
    const file = path.join(dir, rel);
    const text = await readFile(file, "utf8");
    if (!text.includes(FIRESCAN.origin)) throw new Error(`${rel} does not name FireScan's origin ${FIRESCAN.origin}`);
    await writeFile(file, text.split(FIRESCAN.origin).join(LOCAL_FIRESCAN_ORIGIN));
  }
  const run = spawnSync(process.execPath, [BUILD, path.join(dir, "resiliencemesh.hocon"), "--manifest", path.join(dir, "agent-manifest.json")], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`local ResilienceMesh build failed:\n${run.stdout}${run.stderr}`);
  return dir;
}

/**
 * Start all three sites and a browser.
 *
 * :return: {servers, browser, tmp, close()}.
 */
export async function startAll() {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "rm-e2e-"));
  const servers = {
    firescan: new SiteServer(path.join(ROOT, "apps/firescan"), 8081, "localhost", path.join(tmp, "firescan.jsonl")),
    resiliencemesh: new SiteServer(await localResilienceMesh(tmp), 8080, "127.0.0.1", path.join(tmp, "resiliencemesh.jsonl")),
    caller: new SiteServer(await buildCaller(tmp), 8082, "127.0.0.1", path.join(tmp, "caller.jsonl")),
  };
  for (const server of Object.values(servers)) await server.start();
  const browser = await playwright().chromium.launch();
  return {
    servers,
    browser,
    tmp,
    async close() {
      await browser.close();
      for (const server of Object.values(servers)) await server.stop();
      await rm(tmp, { recursive: true, force: true });
    },
  };
}

/**
 * Open a page in a fresh context (no remembered consent) and collect console errors.
 *
 * :param browser: The browser.
 * :param url: The URL.
 * :return: {page, context, errors}.
 */
export async function openPage(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(url);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  return { page, context, errors };
}

/**
 * Choose a place in a site's place search box, as a visitor does: type, then click the
 * suggestion.
 *
 * :param page: The page.
 * :param query: What to type ("demo" lists the demo places).
 * :param placeId: The suggestion to click.
 */
export async function choosePlace(page, query, placeId) {
  await page.fill("#place-input", query);
  await page.click(`#place-options [data-place-id="${placeId}"]`);
}
