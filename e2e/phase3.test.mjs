// Phase 3 browser end-to-end suite: ShelterFind as a standalone agentic website, and
// ResilienceMesh -> FireScan -> ShelterFind, where ShelterFind is asked only when FireScan
// reports RISK_SIGNAL_PRESENT (ADR-023). Default router: browser://mock (no model, no key).
// Run: npm run test:e2e
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { ROOT, URLS, askResilienceMesh, askSite, openPage, startAll, waitIdle, fullText } from "./harness.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

/**
 * Ask ShelterFind about a demo place through its ask box, with search options.
 *
 * :param page: The ShelterFind page.
 * :param placeId: A demo place id.
 * :param needs: {pets, accessible, km}.
 * :return: {outcome, text}.
 */
async function search(page, placeId, { pets = false, accessible = false, km = "40" } = {}) {
  await page.setChecked("#need-pets", pets);
  await page.setChecked("#need-accessible", accessible);
  await page.selectOption("#max-distance", km);
  const text = await askSite(page, "demo", placeId, { log: "#searches-list" });
  return { outcome: await page.getAttribute("#result", "data-outcome"), text };
}

test("ShelterFind standalone: the ask box gives all three outcomes, marks unknowns, and reserves nothing", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.shelterfind);
  assert.match(await page.textContent("#assistant-status"), /connected/i);
  assert.match((await page.locator(".ns-llmbadge").allInnerTexts()).join(" "), /MOCK LLM/);
  assert.match(await page.innerText(".safety-banner"), /reserves nothing/i);
  assert.match(await page.innerText(".safety-banner"), /Call 911/);

  const cedar = await search(page, "demo-cedar-hollow");
  assert.equal(cedar.outcome, "RESULTS");
  assert.equal(await page.locator("#result .shelter").count(), 3, "three open shelters; the closed one is not listed");
  assert.match(cedar.text, /Oak Grove Community Center \(synthetic\)/);
  assert.match(cedar.text, /Capacity unknown — call ahead/, "missing capacity is unknown, never zero");
  assert.match(cedar.text, /Old figure: 390 of 400 published spaces in use/, "an old capacity figure is marked");
  assert.match(cedar.text, /112 of 250 published spaces in use, as of 2026-08-15 17:20 UTC/);
  assert.match(cedar.text, /Pets: unknown/);
  assert.match(cedar.text, /Nothing has been reserved/);
  assert.match(cedar.text, /Sources and freshness/);
  assert.match(cedar.text, /FIXTURE/);
  assert.doesNotMatch(cedar.text, /Pine Terrace/);

  const near = await search(page, "demo-cedar-hollow", { km: "10" });
  assert.equal(near.outcome, "NO_PUBLISHED_MATCH", "the visitor's options hold, whatever the assistant searched");
  assert.match(near.text, /does not mean there are none/);
  assert.match(await page.locator("#ns-msgs .ns-msg.user").last().innerText(), /within 10 km of Cedar Hollow/);
  await waitIdle(page);
  assert.equal(await page.getAttribute("#result", "data-outcome"), "NO_PUBLISHED_MATCH");
  assert.equal(await page.inputValue("#max-distance"), "10");
  // Changing an option after picking a place updates the question in the box.
  await page.fill("#ns-input", "demo");
  await page.click('#ask-suggest [data-place-id="demo-laurel-flats"]');
  await page.setChecked("#need-pets", true);
  assert.match(await page.inputValue("#ns-input"), /^Find open shelters within 10 km of Laurel Flats that accept pets\. Place: demo-laurel-flats\.$/);
  await page.setChecked("#need-pets", false);
  await page.selectOption("#max-distance", "40");

  assert.equal((await search(page, "demo-granite-gap")).outcome, "NO_PUBLISHED_MATCH");
  const stale = await search(page, "demo-dry-creek-bend");
  assert.equal(stale.outcome, "UNKNOWN");
  assert.match(stale.text, /SOURCE_STALE/);

  const real = await askSite(page, "Fresno", "live-fresno", { log: "#searches-list" });
  assert.match(real, /LIVE_SOURCE_NOT_ENABLED/);
  assert.match(real, /official shelter list/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("ShelterFind standalone: its own assistant searches through its local read action and contacts no other site", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.shelterfind);
  await page.fill("#ns-input", "Find open shelters near Laurel Flats.");
  await page.click("#ns-send");
  await page.waitForFunction(() => document.querySelector("#ns-msgs #result")?.dataset.outcome === "RESULTS", null, { timeout: 20000 });
  assert.match(await fullText(page, "#result"), /Laurel Flats/);
  await page.waitForSelector("#ns-msgs .mock-tidied", { timeout: 20000 });
  assert.match(await page.locator(".mock-tidied .mock-summary").last().innerText(), /ShelterFind searched near Laurel Flats .*: RESULTS .*Nothing was reserved/);
  assert.equal(await page.locator(".ns-consent").count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh risk branch: FireScan's RISK_SIGNAL_PRESENT, then a second card, then ShelterFind's shelters", async () => {
  await env.servers.shelterfind.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  assert.equal(await page.getAttribute("#mesh-shelterfind", "data-state"), "idle");
  assert.equal(await page.innerText("#agent-state-shelterfind"), "Idle");
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow", {
    onCard: async () => {
      assert.deepEqual(await env.servers.shelterfind.requests(), [], "ShelterFind was contacted before FireScan answered.");
    },
    onShelterCard: async (card) => {
      const words = await card.innerText();
      assert.match(words, /ShelterFind/);
      assert.match(words, /localhost:8083/);
      assert.match(words, /demo-cedar-hollow/);
      assert.equal(await page.getAttribute('#progress [data-step="check"]', "data-state"), "done", "FireScan answered first");
      assert.equal(await page.getAttribute('#progress [data-step="shelters"]', "data-state"), "active");
      assert.equal(await page.innerText("#agent-state-firescan"), "Answered");
      assert.equal(await page.innerText("#agent-state-shelterfind"), "Needs your OK");
      // FireScan's answer is already on the page while ShelterFind waits (ADR-025).
      await page.waitForFunction(() => document.querySelector("#rm-result")?.dataset.phase === "partial", null, { timeout: 5000 });
      assert.equal(await page.getAttribute("#rm-result", "data-status"), "RISK_SIGNAL_PRESENT");
      assert.ok(await page.isVisible("#ns-msgs #result-card"));
      assert.match(await fullText(page, "#rm-result"), /Evacuation Warning/);
      assert.equal(await page.getAttribute("#rm-shelter-result", "data-outcome"), "SEARCHING");
      // The risk stays pinned above the conversation while the visitor decides (ADR-029).
      assert.equal(await page.isVisible("#risk-bar"), true);
      assert.match(await page.innerText("#risk-bar"), /Risk signal present · Cedar Hollow/i);
      assert.match(await page.innerText("#risk-bar"), /Evacuation Warning — zone VEN-E014/);
      assert.equal(await page.innerText("#risk-bar-stage"), "Shelters: needs your OK");
      assert.equal(await page.isVisible("#rm-shelters"), false, "no placeholder card above the consent card");
      await page.waitForSelector("#ns-msgs .ns-consent.consent-waiting", { timeout: 5000 });
      assert.deepEqual(await env.servers.shelterfind.requests(), [], "ShelterFind was contacted before the visitor allowed it.");
    },
  });
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(result.shelterCard, true);
  assert.equal(result.shelterOutcome, "RESULTS");
  assert.match(result.shelterText, /Answered by ShelterFind \(localhost:8083\) through its shared read action find_open_shelters/);
  assert.match(result.shelterText, /Oak Grove Community Center \(synthetic\)/);
  assert.match(result.shelterText, /Capacity unknown — call ahead/);
  assert.match(result.shelterText, /Nothing was reserved/);
  assert.match(result.shelterText, /Fixture: Synthetic Shelter List \(Ventura County demo feed\)/);
  assert.deepEqual(await page.locator("#progress li").evaluateAll((items) => items.map((item) => item.dataset.state)), ["done", "done", "skipped", "done", "done"]);
  assert.equal(await page.innerText("#agent-state-shelterfind"), "Answered");
  // With an evacuation signal in force, FireWeather is not asked (ADR-030 amendment 3).
  assert.equal(await page.isVisible("#risk-bar-weather"), false);
  assert.match(await page.innerText("#risk-bar-title"), /Risk signal present/i);
  assert.equal(await page.getAttribute("#mesh-shelterfind", "data-state"), "answered", "the mesh shows ShelterFind answered");
  assert.equal(await page.locator(".consent-waiting").count(), 0);
  // The verified cards are in the conversation, FireScan's first.
  assert.deepEqual(await page.locator("#ns-msgs > .verified-card:not(.verified-earlier)").evaluateAll((cards) => cards.map((card) => card.id)), ["result-card", "rm-shelters"]);
  await page.waitForSelector("#ns-msgs .mock-tidied");
  assert.match(await page.locator(".mock-tidied .mock-summary").last().innerText(), /FireScan answered RISK_SIGNAL_PRESENT .* ShelterFind answered RESULTS \(3 open shelters; nothing reserved\)/);
  const activity = await page.locator("#activity-list").textContent();
  for (const step of [/permission to contact ShelterFind/, /You allowed this one request to ShelterFind/, /Loaded ShelterFind's published network “shelterfind”/, /find_open_shelters returned RESULTS \(3 open shelters\)/]) assert.match(activity, step);
  const requests = await env.servers.shelterfind.requests();
  const paths = requests.map((r) => r.path);
  for (const expected of ["/agent-manifest.json", "/shelterfind.network.json", "/bridge/action-bridge.html", "/bridge/bridge-actions.js"]) assert.ok(paths.includes(expected), `ShelterFind never served ${expected}`);
  assert.equal(requests.find((r) => r.path === "/agent-manifest.json").origin, "http://127.0.0.1:8080");
  assert.ok(requests.every((r) => r.authorization === false && r.cookies.length === 0 && r.method === "GET"));
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh no-risk and unknown branches: FireWeather is asked, ShelterFind is never contacted", async () => {
  await env.servers.shelterfind.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  // FireScan's status, FireWeather's demo status and the bar's fire-weather stage.
  const cases = [
    ["demo-laurel-flats", "NO_IDENTIFIED_RISK", "RISK_SIGNAL_PRESENT", "Fire weather alert in force"],
    ["demo-granite-gap", "UNKNOWN", "NO_IDENTIFIED_RISK", "Fire weather: no alert found"],
    ["demo-dry-creek-bend", "UNKNOWN", "UNKNOWN", "Fire weather: unknown"],
  ];
  for (const [place, status, weatherStatus, weatherStage] of cases) {
    const result = await askResilienceMesh(page, place, "Allow");
    assert.equal(result.status, status, place);
    assert.equal(result.shelterCard, false, `${place}: no ShelterFind card`);
    assert.equal(result.shelterOutcome, "NOT_SHOWN");
    // The pinned bar shows every status: calm for no identified risk, never an all-clear;
    // grey for unknown, never safe.
    assert.equal(await page.isVisible("#risk-bar"), true, `${place}: the bar stays on top`);
    assert.equal(await page.getAttribute("#risk-bar", "data-status"), status);
    const bar = await page.innerText("#risk-bar");
    assert.match(bar, status === "UNKNOWN" ? /Status unknown[\s\S]*never means safe/i : /No identified risk[\s\S]*Not an all-clear/i);
    assert.equal(await page.innerText("#risk-bar-stage"), weatherStage);
    assert.match(bar, /call 911/);
    // No evacuation signal (or unknown): FireWeather is asked, with its own card (ADR-030
    // amendment 3). Its alert is one gold line in the bar, never the evacuation status.
    assert.deepEqual(result.cards, ["firescan", "fireweather"], place);
    assert.equal(result.weatherStatus, weatherStatus, place);
    assert.equal(await page.getAttribute('#progress [data-step="weather"]', "data-state"), "done");
    if (weatherStatus === "RISK_SIGNAL_PRESENT") {
      assert.match(await page.innerText("#risk-bar-weather"), /^Fire weather: Red Flag Warning until 2026-08-16 03:00 UTC · synthetic demo alert\. Not an evacuation order\.$/);
      assert.match(result.weatherText, /not a fire or an evacuation order/);
    } else {
      assert.equal(await page.isVisible("#risk-bar-weather"), false);
    }
    if (weatherStatus === "UNKNOWN") assert.doesNotMatch(result.weatherText, /No active Red Flag Warning/);
    assert.match(result.shelterText, /only when FireScan reports a risk signal/);
    if (status === "UNKNOWN") assert.match(result.shelterText, /never means safe/);
    assert.equal(await page.getAttribute('#progress [data-step="shelters"]', "data-state"), "skipped");
    assert.match(await page.locator("#activity-list").textContent(), new RegExp(`did not ask ShelterFind: FireScan reported ${status}`));
  }
  assert.deepEqual(await env.servers.shelterfind.requests(), [], "ShelterFind was contacted without a risk signal.");
  assert.equal(await page.getAttribute("#mesh-fireweather", "data-state"), "answered");
  assert.equal(await page.getAttribute("#mesh-firescan", "data-state"), "answered");
  assert.equal(await page.getAttribute("#mesh-shelterfind", "data-state"), "idle", "the mesh never shows ShelterFind as asked");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh risk branch: declining ShelterFind sends it nothing and keeps FireScan's answer", async () => {
  await env.servers.shelterfind.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow", { shelterAnswer: "Decline" });
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(result.shelterCard, true);
  assert.match(result.shelterText, /You declined to contact ShelterFind/);
  assert.match(result.shelterText, /official shelter list or call 211/);
  assert.equal(await page.getAttribute('#progress [data-step="shelters"]', "data-state"), "failed");
  assert.deepEqual(await env.servers.shelterfind.requests(), []);
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh risk branch: ShelterFind offline gives no shelters, never a guess, and FireScan's answer stays", async () => {
  await env.servers.shelterfind.stop();
  try {
    const { page, context } = await openPage(env.browser, URLS.resiliencemesh);
    const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow");
    assert.equal(result.status, "RISK_SIGNAL_PRESENT");
    assert.equal(result.shelterOutcome, "NOT_SHOWN");
    assert.match(result.shelterText, /ShelterFind could not be reached/);
    assert.match(await page.locator("#activity-list").textContent(), /Could not load ShelterFind/);
    await context.close();
  } finally {
    await env.servers.shelterfind.start();
  }
});

test("ResilienceMesh: a late Allow on ShelterFind (after the runtime's 90-second limit) still brings the shelters, with no second click", async () => {
  await env.servers.shelterfind.clearLog();
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  // The runtime's per-question deadline counts the time a card waits; the page clock jumps
  // past it while ShelterFind's card waits, as a visitor who answers minutes later (ADR-031).
  await page.clock.install();
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow", { onShelterCard: async () => { await page.clock.fastForward("03:00"); } });
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.match(await page.locator("#activity-list").textContent(), /Skipped ShelterFind: the composition deadline was reached/);
  await page.waitForFunction(() => document.querySelector("#rm-shelter-result")?.dataset.outcome === "RESULTS", null, { timeout: 30000 });
  assert.match(await fullText(page, "#rm-shelter-result"), /Oak Grove Community Center \(synthetic\)/);
  assert.match(await page.locator("#activity-list").textContent(), /You allowed ShelterFind after the runtime's 90-second limit for this question had passed, so ResilienceMesh asked ShelterFind \(localhost:8083\) directly .* Only the place id was sent\./);
  assert.equal(await page.isVisible("#ask-shelterfind"), false, "no second click was needed");
  await page.waitForFunction(() => /3 open shelters found/.test(document.querySelector("#risk-bar-stage")?.textContent || ""), null, { timeout: 10000 });
  assert.equal(await page.innerText("#agent-state-shelterfind"), "Answered");
  const bridge = (await env.servers.shelterfind.requests()).filter((r) => r.path.startsWith("/bridge/"));
  assert.ok(bridge.length > 0 && bridge.every((r) => r.method === "GET" && r.authorization === false && r.cookies.length === 0));
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh: a late Allow on FireScan still brings FireScan's answer, and the next partner is one click away", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  await page.clock.install();
  await askResilienceMesh(page, "demo-laurel-flats", "Allow", { onCard: async () => { await page.clock.fastForward("03:00"); } });
  assert.match(await page.locator("#activity-list").textContent(), /Skipped FireScan: the composition deadline was reached/);
  await page.waitForFunction(() => document.querySelector("#rm-result")?.dataset.status === "NO_IDENTIFIED_RISK", null, { timeout: 30000 });
  assert.match(await fullText(page, "#rm-result"), /Laurel Flats/);
  assert.match(await page.locator("#activity-list").textContent(), /You allowed FireScan after the runtime's 90-second limit for this question had passed, so ResilienceMesh asked FireScan \(localhost:8081\) directly/);
  assert.equal(await page.getAttribute("#risk-bar", "data-status"), "NO_IDENTIFIED_RISK");
  // FireWeather: the assistant was told FireScan was skipped, so the card offers its own Ask
  // button (or a late Allow brought the answer already).
  await page.waitForFunction(() => document.querySelector("#ask-fireweather") || document.querySelector("#rm-weather-result")?.dataset.status === "RISK_SIGNAL_PRESENT", null, { timeout: 30000 });
  if (await page.locator("#ask-fireweather").count()) await page.click("#ask-fireweather");
  await page.waitForFunction(() => document.querySelector("#rm-weather-result")?.dataset.status === "RISK_SIGNAL_PRESENT", null, { timeout: 30000 });
  assert.match(await page.innerText("#risk-bar-weather"), /Fire weather: Red Flag Warning until/);
  assert.equal(await page.isVisible("#rm-shelters") && /Oak Grove/.test(await page.innerText("#rm-shelters")), false, "ShelterFind is never asked without a risk signal");
  assert.deepEqual(errors, []);
  await context.close();
});

test("linking: the official check_partner accepts ShelterFind from any origin; its artifacts are readable cross-origin", async () => {
  for (const args of [["--origin", "http://127.0.0.1:8080"], []]) {
    const run = spawnSync(process.execPath, [path.join(ROOT, "tools/agentify-website/scripts/check_partner.mjs"), "http://localhost:8083/shelterfind", ...args], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /OK: http:\/\/localhost:8083\/shelterfind can be called/);
  }
  for (const rel of ["agent-manifest.json", "shelterfind.network.json", "links.json", "agent-mcp.json", ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json"]) {
    const response = await fetch(new URL(rel, URLS.shelterfind), { headers: { Origin: "http://example.test" } });
    assert.equal(response.status, 200, rel);
    assert.equal(response.headers.get("access-control-allow-origin"), "*", rel);
    await response.json();
  }
});
