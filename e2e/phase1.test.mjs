// Phase 1 browser end-to-end suite (updated for Phase 3's second card on the risk branch): FireScan and ResilienceMesh as standalone agentic
// websites on separate origins, and ResilienceMesh -> FireScan through the runtime's
// peer loading with visible consent. Default router: browser://mock (no model, no key).
// Run: npm run test:e2e
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { ROOT, URLS, askResilienceMesh, askSite, choosePlace, openPage, waitIdle, startAll, fullText } from "./harness.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });


test("FireScan standalone: the ask box gives all three results as verified cards in the chat", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  assert.match(await page.textContent("#assistant-status"), /connected/i);
  assert.match((await page.locator(".ns-llmbadge").allInnerTexts()).join(" "), /MOCK LLM/);
  assert.ok(await page.getByText("AI model settings").count() > 0, "FireScan has no AI settings panel.");
  assert.equal(await page.getAttribute("#agent-app", "data-started"), "false");
  const expected = {
    "demo-cedar-hollow": ["RISK_SIGNAL_PRESENT", null],
    "demo-laurel-flats": ["NO_IDENTIFIED_RISK", null],
    "demo-granite-gap": ["UNKNOWN", "OUT_OF_COVERAGE"],
    "demo-dry-creek-bend": ["UNKNOWN", "SOURCE_STALE"],
  };
  for (const [id, [status, reason]] of Object.entries(expected)) {
    const text = await askSite(page, "demo", id, { log: "#checks-list" });
    assert.equal(await page.getAttribute("#result", "data-status"), status, id);
    assert.match(text, /Sources and freshness/);
    assert.match(text, /FIXTURE/);
    if (reason) assert.match(text, new RegExp(reason));
  }
  assert.equal(await page.getAttribute("#agent-app", "data-started"), "true");
  // Each earlier answer stays in the conversation as a frozen copy, without ids or controls.
  assert.equal(await page.locator("#ns-msgs .verified-earlier").count(), 3);
  assert.equal(await page.locator("#ns-msgs .verified-earlier [id], #ns-msgs .verified-earlier button").count(), 0);
  assert.equal(await page.locator("#checks-list li").count(), 4, "Each question is logged once in Checks this visit.");
  assert.equal(await page.innerText("#kpi-checks"), "4");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan standalone: its own assistant answers a typed question through its local read action", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  await page.fill("#ns-input", "Is there a wildfire risk near Cedar Hollow?");
  await page.click("#ns-send");
  await page.waitForFunction(() => document.querySelector("#ns-msgs #result")?.dataset.status === "RISK_SIGNAL_PRESENT", null, { timeout: 20000 });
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
  assert.equal(await page.getAttribute("#ns-input", "aria-label"), "Ask the assistant about a California place");
  assert.equal(await page.isVisible("#ns-msgs"), false, "Before the first question the page shows only the ask box.");
  await page.fill("#ns-input", "demo");
  assert.equal(await page.getAttribute("#ns-input", "aria-expanded"), "true");
  assert.equal(await page.locator("#ask-suggest [role=option]").count(), 4, "Four fictional demo places.");
  await page.fill("#ns-input", "Is there a fire risk near Para");
  assert.ok(await page.locator('#ask-suggest [data-place-id="live-paradise"]').count() === 1, "Real places for live checks.");
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible("#ask-suggest"), false);
  await page.waitForTimeout(500);
  assert.deepEqual(await env.servers.firescan.requests(), [], "ResilienceMesh contacted FireScan before any consent.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh -> FireScan: consent first, then FireScan's RISK_SIGNAL_PRESENT with source and freshness", async () => {
  await env.servers.firescan.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow", { onCard: async (card) => {
    const words = await card.innerText();
    assert.match(words, /FireScan/);
    assert.match(words, /localhost:8081/);
    assert.match(words, /demo-cedar-hollow/);
    // The page says, in Behind the scenes, that approval is needed.
    assert.equal(await page.innerText("#agent-state-firescan"), "Needs your OK");
    assert.equal(await page.getAttribute("#behind-state", "data-state"), "waiting");
    assert.equal(await page.getAttribute('#progress [data-step="approval"]', "data-state"), "active");
    // Keyboard users land on the card.
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ns-consent-title")), true);
    assert.deepEqual(await env.servers.firescan.requests(), [], "FireScan was contacted before the visitor allowed it.");
  } });
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.match(result.text, /Evacuation Warning — zone VEN-E014/);
  assert.match(result.text, /Fixture: Synthetic Evacuation Zones \(Ventura County demo feed\)/);
  assert.match(result.text, /2026-08-15 17:55 UTC/);
  assert.match(result.text, /FIXTURE/);
  assert.match(result.text, /fresh/);
  assert.match(result.text, /Answered by FireScan \(localhost:8081\)/);
  assert.deepEqual(await page.locator("#progress li").evaluateAll((items) => items.map((item) => item.dataset.state)), ["done", "done", "skipped", "done", "done"]);
  assert.equal(await page.innerText("#agent-state-firescan"), "Answered");
  // An evacuation signal is in force: shelters, not fire weather (ADR-030 amendment 3).
  assert.deepEqual(result.cards, ["firescan", "shelterfind"]);
  assert.equal(result.weatherCard, false);
  assert.equal(await page.isVisible("#rm-weather"), false);
  assert.equal(await page.getAttribute('#progress [data-step="weather"]', "data-state"), "skipped");
  assert.equal(await page.innerText("#agent-state-fireweather"), "Idle");
  // The verified result is a card in the conversation.
  assert.equal(await page.locator("#ns-msgs #result-card").isVisible(), true);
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
  const none = await askResilienceMesh(page, "demo-laurel-flats", "Always allow", { weatherAnswer: "Always allow" });
  assert.equal(none.status, "NO_IDENTIFIED_RISK");
  assert.match(none.text, /not a statement that the area is safe/);
  // No evacuation signal: FireWeather is asked (ADR-030 amendment 3), and Laurel Flats has a
  // demo Red Flag Warning.
  assert.deepEqual(none.cards, ["firescan", "fireweather"]);
  assert.equal(none.weatherStatus, "RISK_SIGNAL_PRESENT");
  assert.match(none.weatherText, /Red Flag Warning until 2026-08-16 03:00 UTC · zone DEMO-FWZ-VEN1/);
  assert.match(none.weatherText, /not a fire or an evacuation order/);
  assert.match(none.weatherText, /Answered by FireWeather \(localhost:8084\)/);
  assert.equal(await page.innerText("#agent-state-fireweather"), "Answered");
  // "Always allow" remembers FireScan and FireWeather for this visit: no new card.
  for (const [place, name, reason] of [["demo-granite-gap", "Granite Gap", "OUT_OF_COVERAGE"], ["demo-dry-creek-bend", "Dry Creek Bend", "SOURCE_STALE"]]) {
    const before = await page.locator(".ns-consent").count();
    await waitIdle(page);
    await choosePlace(page, "demo", place);
    await page.click("#ns-send");
    await page.waitForFunction((label) => document.querySelector("#rm-result")?.dataset.status === "UNKNOWN" && document.querySelector("#rm-result").innerText.includes(label), name, { timeout: 30000 });
    assert.equal(await page.locator(".ns-consent").count(), before);
    const text = await fullText(page, "#rm-result");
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
  assert.deepEqual(await page.locator("#progress li").evaluateAll((items) => items.map((item) => item.dataset.state)), ["failed", "skipped", "skipped", "skipped", "done"]);
  // Only requests from ResilienceMesh's page count: a FireScan page left by an earlier test
  // may still load its own files.
  assert.deepEqual((await env.servers.firescan.requests()).filter((r) => r.origin !== new URL(URLS.firescan).origin), []);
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
  // Behind the scenes is folded under the chat on a phone; ⚙ AI model opens the overlay at
  // the settings, and Escape closes it again (ADR-027).
  assert.equal(await page.evaluate(() => document.querySelector("#behind").open), false);
  await page.click("#open-ai-settings");
  assert.equal(await page.evaluate(() => document.querySelector("#info").open && !document.querySelector("#ai-model").hidden && document.querySelector("#ai-settings").open), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.querySelector("#info").open), false);
  await page.evaluate(() => window.scrollTo(0, 0));
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow");
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  // The view scrolls smoothly to the newest card: wait for it to settle under the pinned bar.
  await page.waitForFunction(() => {
    const bar = document.querySelector("#risk-bar").getBoundingClientRect();
    const box = document.querySelector("#rm-shelters").getBoundingClientRect();
    return bar.top >= 0 && bar.bottom < 450 && box.top >= bar.bottom - 4 && box.top < 500;
  }, null, { timeout: 5000 }).catch(() => {});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "The page scrolls sideways on a phone.");
  // The answer opens at the newest card, the shelters, and the risk bar stays in view above
  // it: pinned at the top, or in its own place when the conversation was already in view
  // (ADR-029).
  const bar = await page.locator("#risk-bar").boundingBox();
  assert.ok(bar && bar.y >= 0 && bar.y + bar.height < 450, `The whole risk bar is in the top half of the screen: ${JSON.stringify(bar)}`);
  const box = await page.locator("#rm-shelters").boundingBox();
  assert.ok(box && box.y < 844 && box.y + box.height > 0, "The shelters are not in view after the answer.");
  assert.ok(box.y >= bar.y + bar.height - 4 && box.y < 500, `The answer opens at the start of the shelters, under the risk bar: ${JSON.stringify({ bar, box })}`);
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
