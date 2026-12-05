// Phase 1 browser end-to-end suite: FireScan and ResilienceMesh as standalone agentic
// websites on separate origins, and ResilienceMesh -> FireScan through the runtime's
// peer loading with visible consent. Default router: browser://mock (no model, no key).
// Run: npm run test:e2e
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { ROOT, URLS, openPage, startAll, choosePlace } from "./harness.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

const STATUSES = ["RISK_SIGNAL_PRESENT", "NO_IDENTIFIED_RISK", "UNKNOWN"];

/**
 * Ask ResilienceMesh about a place through its form and answer the consent card.
 *
 * :param page: The ResilienceMesh page.
 * :param placeId: A demo place id.
 * :param answer: "Allow", "Always allow" or "Decline".
 * :param onCard: Optional async callback run while the card waits.
 * :return: The result panel's status and reason.
 */
async function askResilienceMesh(page, placeId, answer, onCard) {
  await choosePlace(page, "demo", placeId);
  await page.click("#ask-button");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  if (onCard) await onCard(card);
  await card.getByRole("button", { name: answer, exact: true }).click();
  await page.waitForFunction((statuses) => statuses.includes(document.querySelector("#rm-result")?.dataset.status), STATUSES, { timeout: 30000 });
  return {
    status: await page.getAttribute("#rm-result", "data-status"),
    reason: await page.getAttribute("#rm-result", "data-reason"),
    text: await page.locator("#rm-result").innerText(),
  };
}

test("FireScan standalone: the human page gives all three results, with its own chat and AI settings", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  assert.match(await page.textContent("#assistant-status"), /connected/i);
  assert.match((await page.locator(".ns-llmbadge").allInnerTexts()).join(" "), /MOCK LLM/);
  assert.ok(await page.getByText("AI model settings").count() > 0, "FireScan has no AI settings panel.");
  const expected = {
    "demo-cedar-hollow": ["RISK_SIGNAL_PRESENT", null],
    "demo-laurel-flats": ["NO_IDENTIFIED_RISK", null],
    "demo-granite-gap": ["UNKNOWN", "OUT_OF_COVERAGE"],
    "demo-dry-creek-bend": ["UNKNOWN", "SOURCE_STALE"],
  };
  for (const [id, [status, reason]] of Object.entries(expected)) {
    await choosePlace(page, "demo", id);
    await page.click("#check-button");
    assert.equal(await page.getAttribute("#result", "data-status"), status, id);
    const text = await page.locator("#result").innerText();
    assert.match(text, /Sources and freshness/);
    assert.match(text, /FIXTURE/);
    if (reason) assert.match(text, new RegExp(reason));
  }
  await page.fill("#place-input", "Springfield");
  await page.keyboard.press("Escape");
  await page.click("#check-button");
  assert.match(await page.locator("#result").innerText(), /LOCATION_UNRESOLVED/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan standalone: its own assistant answers through its local read action", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  await page.fill("#ns-input", "Is there a wildfire risk near Cedar Hollow?");
  await page.click("#ns-send");
  await page.waitForFunction(() => document.querySelector("#result")?.dataset.status === "RISK_SIGNAL_PRESENT", null, { timeout: 20000 });
  assert.equal(await page.inputValue("#place-input"), "Demo · Cedar Hollow (fictional), Ventura County");
  await page.waitForSelector("#ns-msgs .mock-tidied", { timeout: 20000 });
  assert.match(await page.locator(".mock-tidied .mock-summary").last().innerText(), /FireScan checked Cedar Hollow .*: RISK_SIGNAL_PRESENT/);
  assert.match(await page.locator(".mock-tidied .mock-raw pre").last().textContent(), /^\(mock summary\)/, "The raw mock output must stay available.");
  assert.equal(await page.locator(".ns-consent").count(), 0, "FireScan's own assistant contacted another site.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh standalone: loads with its own chat and settings, and contacts no other site", async () => {
  await env.servers.firescan.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  assert.match(await page.textContent("#assistant-status"), /connected/i);
  assert.match((await page.locator(".ns-llmbadge").allInnerTexts()).join(" "), /MOCK LLM/);
  assert.ok(await page.getByText("AI model settings").count() > 0);
  assert.equal(await page.inputValue("#place-input"), "Demo · Cedar Hollow (fictional), Ventura County", "The demo place is the default.");
  await page.fill("#place-input", "demo");
  assert.equal(await page.locator("#place-options [role=option]").count(), 4, "Four fictional demo places.");
  await page.fill("#place-input", "Para");
  assert.ok(await page.locator('#place-options [data-place-id="live-paradise"]').count() === 1, "Real places for live checks.");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  assert.deepEqual(await env.servers.firescan.requests(), [], "ResilienceMesh contacted FireScan before any consent.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh -> FireScan: consent first, then FireScan's RISK_SIGNAL_PRESENT with source and freshness", async () => {
  await env.servers.firescan.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow", async (card) => {
    const words = await card.innerText();
    assert.match(words, /FireScan/);
    assert.match(words, /localhost:8081/);
    assert.match(words, /demo-cedar-hollow/);
    // The page says, next to the button, that approval is needed.
    assert.equal(await page.isVisible("#action-needed"), true);
    assert.equal(await page.getAttribute('#progress [data-step="approval"]', "data-state"), "active");
    // Keyboard users land on the card.
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ns-consent-title")), true);
    assert.deepEqual(await env.servers.firescan.requests(), [], "FireScan was contacted before the visitor allowed it.");
  });
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.match(result.text, /Evacuation Warning — zone VEN-E014/);
  assert.match(result.text, /Fixture: Synthetic Evacuation Zones \(Ventura County demo feed\)/);
  assert.match(result.text, /2026-08-15 17:55 UTC/);
  assert.match(result.text, /FIXTURE/);
  assert.match(result.text, /fresh/);
  assert.match(result.text, /Answered by FireScan \(localhost:8081\)/);
  assert.deepEqual(await page.locator("#progress li").evaluateAll((items) => items.map((item) => item.dataset.state)), ["done", "done", "done"]);
  assert.equal(await page.isVisible("#action-needed"), false);
  // The chat shows one plain sentence, not the mock's raw JSON.
  await page.waitForSelector("#ns-msgs .mock-tidied");
  assert.match(await page.locator(".mock-tidied .mock-summary").last().innerText(), /FireScan answered RISK_SIGNAL_PRESENT/);
  const activity = await page.locator("#activity-list").textContent();
  for (const step of [/Asked your permission to contact FireScan/, /You allowed/, /Loaded FireScan's published network “firescan”/, /check_location_risk returned RISK_SIGNAL_PRESENT/]) assert.match(activity, step);
  // FireScan saw only cross-origin reads of its public files, with no credentials.
  const requests = await env.servers.firescan.requests();
  const paths = requests.map((r) => r.path);
  for (const expected of ["/agent-manifest.json", "/firescan.network.json", "/links.json", "/bridge/action-bridge.html", "/bridge/bridge-actions.js"]) assert.ok(paths.includes(expected), `FireScan never served ${expected}`);
  assert.equal(requests.find((r) => r.path === "/agent-manifest.json").origin, "http://127.0.0.1:8080");
  assert.ok(requests.every((r) => r.authorization === false && r.cookies.length === 0 && r.method === "GET"));
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh -> FireScan: NO_IDENTIFIED_RISK and FireScan's own UNKNOWN reasons pass through", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const none = await askResilienceMesh(page, "demo-laurel-flats", "Always allow");
  assert.equal(none.status, "NO_IDENTIFIED_RISK");
  assert.match(none.text, /not a statement that the area is safe/);
  // "Always allow" remembers FireScan for this visit: no new card.
  for (const [place, name, reason] of [["demo-granite-gap", "Granite Gap", "OUT_OF_COVERAGE"], ["demo-dry-creek-bend", "Dry Creek Bend", "SOURCE_STALE"]]) {
    const before = await page.locator(".ns-consent").count();
    await choosePlace(page, "demo", place);
    await page.click("#ask-button");
    await page.waitForFunction((label) => document.querySelector("#rm-result")?.dataset.status === "UNKNOWN" && document.querySelector("#rm-result").innerText.includes(label), name, { timeout: 30000 });
    assert.equal(await page.locator(".ns-consent").count(), before);
    const text = await page.locator("#rm-result").innerText();
    assert.match(text, new RegExp(reason));
    assert.match(text, /Do not assume it is safe/);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh -> FireScan: Decline sends nothing to FireScan and shows UNKNOWN", async () => {
  await env.servers.firescan.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Decline");
  assert.equal(result.status, "UNKNOWN");
  assert.equal(result.reason, "CONSENT_DECLINED");
  assert.match(result.text, /Do not assume it is safe/);
  assert.match(await page.locator("#activity-list").textContent(), /You declined\. Nothing was sent to FireScan\./);
  assert.deepEqual(await page.locator("#progress li").evaluateAll((items) => items.map((item) => item.dataset.state)), ["failed", "skipped", "done"]);
  assert.deepEqual(await env.servers.firescan.requests(), []);
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh -> FireScan offline: UNKNOWN / SOURCE_UNAVAILABLE, never a guess", async () => {
  await env.servers.firescan.stop();
  try {
    const { page, context } = await openPage(env.browser, URLS.resiliencemesh);
    const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow");
    assert.equal(result.status, "UNKNOWN");
    assert.equal(result.reason, "SOURCE_UNAVAILABLE");
    assert.match(await page.locator("#activity-list").textContent(), /Could not load FireScan/);
    await context.close();
  } finally {
    await env.servers.firescan.start();
  }
});

test("ResilienceMesh on a phone: no sideways scrolling, and the result comes into view", async () => {
  const context = await env.browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(URLS.resiliencemesh);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow");
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "The page scrolls sideways on a phone.");
  const box = await page.locator("#result-card").boundingBox();
  assert.ok(box && box.y < 844 && box.y + box.height > 0, "The result is not in view after the answer.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("reuse: an unrelated third-party site calls FireScan's shared capability too", async () => {
  await env.servers.firescan.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.caller);
  await page.fill("#ns-input", "Is there a wildfire risk near Cedar Hollow?");
  await page.click("#ns-send");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /FireScan/);
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await page.waitForFunction(() => /mock summary/.test(document.querySelector("#ns-msgs")?.innerText || ""), null, { timeout: 30000 });
  const chat = await page.locator("#ns-msgs").innerText();
  assert.match(chat, /check_location_risk/);
  assert.match(chat, /RISK_SIGNAL_PRESENT/);
  const requests = await env.servers.firescan.requests();
  assert.equal(requests.find((r) => r.path === "/agent-manifest.json")?.origin, "http://127.0.0.1:8082");
  assert.ok(requests.some((r) => r.path === "/bridge/bridge-actions.js"));
  assert.deepEqual(errors, []);
  await context.close();
});

test("linking: the official check_partner accepts FireScan from ResilienceMesh's origin and from any origin", () => {
  for (const args of [["--origin", "http://127.0.0.1:8080"], ["--origin", "http://127.0.0.1:8082"], []]) {
    const run = spawnSync(process.execPath, [path.join(ROOT, "tools/agentify-website/scripts/check_partner.mjs"), "http://localhost:8081/firescan", ...args], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /OK: http:\/\/localhost:8081\/firescan can be called/);
  }
});

test("linking: check_partner refuses a network name FireScan does not publish", () => {
  const run = spawnSync(process.execPath, [path.join(ROOT, "tools/agentify-website/scripts/check_partner.mjs"), "http://localhost:8081/not_firescan"], { encoding: "utf8" });
  assert.notEqual(run.status, 0);
});

test("public artifacts are readable cross-origin over HTTP", async () => {
  for (const [base, network] of [[URLS.firescan, "firescan"], [URLS.resiliencemesh, "resiliencemesh"]]) {
    for (const rel of ["agent-manifest.json", `${network}.network.json`, "links.json", "agent-mcp.json", ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json"]) {
      const response = await fetch(new URL(rel, base), { headers: { Origin: "http://example.test" } });
      assert.equal(response.status, 200, `${base}${rel}`);
      assert.equal(response.headers.get("access-control-allow-origin"), "*", `${base}${rel}`);
      await response.json();
    }
  }
});
