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
export const LOCAL_SHELTERFIND_ORIGIN = "http://localhost:8083";
export const LOCAL_FIREWEATHER_ORIGIN = "http://localhost:8084";
export const LOCAL_RESILIENCEMESH_ORIGIN = "http://127.0.0.1:8080";

export const URLS = {
  resiliencemesh: "http://127.0.0.1:8080/",
  firescan: "http://localhost:8081/",
  caller: "http://127.0.0.1:8082/",
  shelterfind: "http://localhost:8083/",
  fireweather: "http://localhost:8084/",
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
 * Copy ResilienceMesh into a temporary folder and point it at the local FireScan and
 * ShelterFind.
 *
 * The committed site calls the partners' hosted https URLs. The browser tests need
 * partners they control (request logs, an offline case), so this copy swaps FireScan's
 * hosted origin for http://localhost:8081, FireWeather's for http://localhost:8084 and
 * ShelterFind's for http://localhost:8083 in
 * the config, the network source, the manifest and the page's Content-Security-Policy,
 * then rebuilds the copy with the official build script.
 *
 * :param tmp: The temporary folder.
 * :return: The site folder.
 */
export async function localResilienceMesh(tmp) {
  const dir = path.join(tmp, "resiliencemesh");
  await cp(path.join(ROOT, "apps/resiliencemesh"), dir, { recursive: true });
  const { FIRESCAN, FIREWEATHER, SHELTERFIND } = await import(pathToFileURL(path.join(ROOT, "apps/resiliencemesh/js/config.js")).href);
  for (const rel of ["js/config.js", "resiliencemesh.hocon", "agent-manifest.json", "index.html"]) {
    const file = path.join(dir, rel);
    let text = await readFile(file, "utf8");
    for (const [peer, local] of [[FIRESCAN, LOCAL_FIRESCAN_ORIGIN], [FIREWEATHER, LOCAL_FIREWEATHER_ORIGIN], [SHELTERFIND, LOCAL_SHELTERFIND_ORIGIN]]) {
      if (!text.includes(peer.origin)) throw new Error(`${rel} does not name ${peer.label}'s origin ${peer.origin}`);
      text = text.split(peer.origin).join(local);
    }
    await writeFile(file, text);
  }
  const run = spawnSync(process.execPath, [BUILD, path.join(dir, "resiliencemesh.hocon"), "--manifest", path.join(dir, "agent-manifest.json")], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`local ResilienceMesh build failed:\n${run.stdout}${run.stderr}`);
  return dir;
}

/**
 * Copy ShelterFind into a temporary folder and let the local ResilienceMesh ask for the
 * simulated hold.
 *
 * The committed hold accepts only ResilienceMesh's hosted origin (ADR-024). The browser
 * tests serve ResilienceMesh at http://127.0.0.1:8080, so this copy names that origin in
 * the hold window instead. Every read is unchanged.
 *
 * :param tmp: The temporary folder.
 * :return: The site folder.
 */
export async function localShelterFind(tmp) {
  const dir = path.join(tmp, "shelterfind");
  await cp(path.join(ROOT, "apps/shelterfind"), dir, { recursive: true });
  const file = path.join(dir, "bridge/hold-window.js");
  const text = await readFile(file, "utf8");
  const { RESILIENCEMESH_ORIGIN } = await import(pathToFileURL(path.join(ROOT, "apps/shelterfind/bridge/hold-window.js")).href);
  if (!text.includes(`"${RESILIENCEMESH_ORIGIN}"`)) throw new Error("hold-window.js does not name ResilienceMesh's origin");
  await writeFile(file, text.split(`"${RESILIENCEMESH_ORIGIN}"`).join(`"${LOCAL_RESILIENCEMESH_ORIGIN}"`));
  return dir;
}

/**
 * Start all five sites (four demo sites and the test caller) and a browser.
 *
 * :return: {servers, browser, tmp, close()}.
 */
export async function startAll() {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "rm-e2e-"));
  const servers = {
    firescan: new SiteServer(path.join(ROOT, "apps/firescan"), 8081, "localhost", path.join(tmp, "firescan.jsonl")),
    resiliencemesh: new SiteServer(await localResilienceMesh(tmp), 8080, "127.0.0.1", path.join(tmp, "resiliencemesh.jsonl")),
    caller: new SiteServer(await buildCaller(tmp), 8082, "127.0.0.1", path.join(tmp, "caller.jsonl")),
    shelterfind: new SiteServer(await localShelterFind(tmp), 8083, "localhost", path.join(tmp, "shelterfind.jsonl")),
    fireweather: new SiteServer(path.join(ROOT, "apps/fireweather"), 8084, "localhost", path.join(tmp, "fireweather.jsonl")),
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
 * A verified card's full text, with its folded "Details, sources and freshness" open while
 * it is read (ADR-029), as a visitor who opens Details sees it.
 *
 * :param page: The page.
 * :param selector: The card's selector.
 * :return: The text.
 */
export async function fullText(page, selector) {
  return page.locator(selector).first().evaluate((node) => {
    const closed = [...node.querySelectorAll("details.result-more:not([open])")];
    closed.forEach((details) => { details.open = true; });
    const text = node.innerText;
    closed.forEach((details) => { details.open = false; });
    return text;
  });
}

/**
 * Wait until the assistant has finished its turn, so the next question starts a new one
 * (while a turn runs, the runtime's Send adds guidance to it instead).
 *
 * :param page: The page.
 */
export async function waitIdle(page) {
  await page.waitForFunction(() => document.querySelector(".ns-inputbar")?.dataset.turnActive !== "true" && !document.querySelector("#ns-send")?.disabled, null, { timeout: 30000 });
}

/**
 * Ask a specialist site (FireScan or ShelterFind) about a place and wait for its verified
 * card to show a new result in the conversation.
 *
 * :param page: The page.
 * :param query: What to type.
 * :param placeId: The suggestion to click.
 * :param options: {log}: the "this visit" list that gains an entry for each new result.
 * :return: The verified result element's text.
 */
export async function askSite(page, query, placeId, { log }) {
  const before = await page.locator(`${log} li`).count();
  await askAbout(page, query, placeId);
  await page.waitForFunction(([selector, n]) => document.querySelectorAll(`${selector} li`).length > n && document.querySelector("#ns-msgs #result-card:not([hidden])") && document.querySelector("#result")?.dataset.status !== "PENDING", [log, before], { timeout: 30000 });
  return fullText(page, "#result");
}

/**
 * Choose a place in a site's ask box, as a visitor does: type, then click the suggestion
 * (ADR-026). The box then holds the site's question about that place.
 *
 * :param page: The page.
 * :param query: What to type ("demo" lists the demo places).
 * :param placeId: The suggestion to click.
 */
export async function choosePlace(page, query, placeId) {
  await page.fill("#ns-input", query);
  await page.click(`#ask-suggest [data-place-id="${placeId}"]`);
}

/**
 * Choose a place in the ask box and send the question.
 *
 * :param page: The page.
 * :param query: What to type.
 * :param placeId: The suggestion to click.
 */
export async function askAbout(page, query, placeId) {
  await waitIdle(page);
  await choosePlace(page, query, placeId);
  await page.click("#ns-send");
}

/**
 * Ask ResilienceMesh about a demo place through its ask box and answer the consent cards
 * as they come: FireScan's, FireWeather's (every check, ADR-030) and, when FireScan reports
 * a risk signal, ShelterFind's. Each card is recognised by the partner address it names.
 *
 * :param page: The ResilienceMesh page.
 * :param placeId: A demo place id.
 * :param answer: FireScan card: "Allow", "Always allow" or "Decline".
 * :param options: {onCard, weatherAnswer, onWeatherCard, shelterAnswer, onShelterCard}.
 *   weatherAnswer and shelterAnswer answer those cards if they appear (default "Allow").
 * :return: {status, reason, text, cards, weatherCard, weatherStatus, weatherText,
 *   shelterCard, shelterOutcome, shelterText}.
 */
export async function askResilienceMesh(page, placeId, answer, { onCard, weatherAnswer = "Allow", onWeatherCard, shelterAnswer = "Allow", onShelterCard } = {}) {
  const statuses = ["RISK_SIGNAL_PRESENT", "NO_IDENTIFIED_RISK", "UNKNOWN"];
  await waitIdle(page);
  await choosePlace(page, "demo", placeId);
  let seen = await page.locator(".ns-consent").count();
  await page.click("#ns-send");
  const cards = [];
  const final = () => page.evaluate((list) => list.includes(document.querySelector("#rm-result")?.dataset.status) && document.querySelector("#rm-result")?.dataset.phase === "final", statuses);
  for (;;) {
    // Wait for the turn's final answer or the next card (FireScan's answer shows early,
    // data-phase "partial", while the other partners are asked).
    await page.waitForFunction(([list, n]) => (list.includes(document.querySelector("#rm-result")?.dataset.status) && document.querySelector("#rm-result")?.dataset.phase === "final") || document.querySelectorAll(".ns-consent").length > n, [statuses, seen], { timeout: 30000 });
    if (await page.locator(".ns-consent").count() <= seen) break;
    seen += 1;
    const card = page.locator(".ns-consent").nth(seen - 1);
    const text = await card.innerText();
    const peer = text.includes(new URL(LOCAL_FIREWEATHER_ORIGIN).host) ? "fireweather" : text.includes(new URL(LOCAL_SHELTERFIND_ORIGIN).host) ? "shelterfind" : "firescan";
    cards.push(peer);
    const [hook, choice] = { firescan: [onCard, answer], fireweather: [onWeatherCard, weatherAnswer], shelterfind: [onShelterCard, shelterAnswer] }[peer];
    if (hook) await hook(card);
    await card.getByRole("button", { name: choice, exact: true }).click();
    if (await final()) break;
  }
  await page.waitForFunction((list) => list.includes(document.querySelector("#rm-result")?.dataset.status) && document.querySelector("#rm-result")?.dataset.phase === "final", statuses, { timeout: 30000 });
  return {
    status: await page.getAttribute("#rm-result", "data-status"),
    reason: await page.getAttribute("#rm-result", "data-reason"),
    text: await fullText(page, "#rm-result"),
    cards,
    weatherCard: cards.includes("fireweather"),
    // No fire-weather card is placed without a risk signal (ADR-030 amendment).
    weatherStatus: await page.evaluate(() => document.querySelector("#rm-weather-result")?.dataset.status ?? null),
    weatherText: await page.locator("#rm-weather-result").count() ? await fullText(page, "#rm-weather-result") : "",
    shelterCard: cards.includes("shelterfind"),
    shelterOutcome: await page.getAttribute("#rm-shelter-result", "data-outcome"),
    shelterText: await fullText(page, "#rm-shelter-result"),
  };
}

