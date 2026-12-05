// Phase 2 browser suite: FireScan's live mode and ResilienceMesh's real places (ADR-017,
// ADR-018). The official ArcGIS services are answered by Playwright from the saved real
// responses in tests/fixtures/live, so no test reaches the internet; any other request to
// an ArcGIS host fails the test. Run: npm run test:e2e
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { URLS, openPage, startAll } from "./harness.mjs";
import { LIVE_FIXTURES, fixtureKey, scenarioInfo } from "../tests/support/live-fixtures.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

const STATUSES = ["RISK_SIGNAL_PRESENT", "NO_IDENTIFIED_RISK", "UNKNOWN"];

/**
 * Answer every ArcGIS request in a browser context from a saved scenario.
 *
 * :param context: The Playwright browser context.
 * :param scenario: The scenario folder.
 * :param failing: Fixture keys to answer with HTTP 503 instead.
 * :return: The list of requested URLs.
 */
async function serveLive(context, scenario, failing = []) {
  const seen = [];
  await context.route(/arcgis\.com\//, async (route) => {
    const url = route.request().url();
    seen.push(url);
    const key = fixtureKey(url);
    const headers = { "access-control-allow-origin": "*", "content-type": "application/json" };
    if (!key) return route.fulfill({ status: 404, headers, body: "{}" });
    if (failing.includes(key)) return route.fulfill({ status: 503, headers, body: "{}" });
    return route.fulfill({ status: 200, headers, body: await readFile(path.join(LIVE_FIXTURES, scenario, `${key}.json`), "utf8") });
  });
  return seen;
}

/**
 * Wait for a result panel to show one of the three statuses.
 *
 * :param page: The page.
 * :param selector: The result panel.
 */
async function waitForStatus(page, selector) {
  await page.waitForFunction(([sel, statuses]) => statuses.includes(document.querySelector(sel)?.dataset.status), [selector, STATUSES], { timeout: 30000 });
}

test("FireScan live: one list with demo and real places; typed coordinates go live and show the official Advisory, stale, with attribution", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "advisory-zone");
  assert.equal(await page.inputValue("#location-select"), "demo-cedar-hollow");
  assert.deepEqual(await page.locator("#location-select optgroup").evaluateAll((groups) => groups.map((g) => g.label)), ["Demo places · synthetic (fictional)", "Featured real places · live official data"]);
  assert.ok(await page.locator("#all-places option").count() > 1600, "every California place is suggested");
  assert.match(await page.innerText("#place-count"), /^1,6\d\d$/);
  assert.ok(await page.locator('#location-select optgroup:nth-of-type(2) option').count() >= 30);
  assert.match(await page.innerText("#place-mode"), /Demo/i);
  assert.equal(await page.isVisible("#live-note"), false);
  await page.fill("#location-text", "Atlantis");
  assert.match(await page.innerText("#place-mode"), /No place matched/i);
  await page.fill("#location-text", (await scenarioInfo("advisory-zone")).query);
  assert.match(await page.innerText("#place-mode"), /Live/i);
  assert.equal(await page.isVisible("#live-note"), true);
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  const text = await page.locator("#result").innerText();
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  for (const words of [/LIVE · official public data/, /Advisory — zone MAD-E0431, Madera/, /\(stale\)/, /confirm with the county/, /CAL FIRE: California Evacuation Status Zones/, /Cal OES does not verify or certify/, /LIVE/]) assert.match(text, words);
  assert.ok(await page.locator('#result a[href^="https://www.arcgis.com/home/item.html"]').count() >= 2);
  assert.ok(seen.length >= 7, "Every live source was read.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan live: a source that fails makes the result UNKNOWN, and a demo check makes no live request", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone", ["calfire-zones-query"]);
  await page.selectOption("#location-select", "demo-cedar-hollow");
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  assert.deepEqual(seen, [], "A demo check must not contact any live service.");
  await page.selectOption("#location-select", "live-ojai");
  assert.match(await page.innerText("#check-button"), /live/i);
  await page.click("#check-button");
  await page.waitForFunction(() => document.querySelector("#result")?.dataset.status === "UNKNOWN", null, { timeout: 30000 });
  assert.match(await page.locator("#result").innerText(), /SOURCE_UNAVAILABLE/);
  assert.equal(await page.isEnabled("#check-button"), true);
  assert.ok(errors.every((error) => /503/.test(error)), errors.join("\n"));
  await context.close();
});

test("ResilienceMesh: a demo place is the default; a real place asks FireScan's live check after consent and shows the live answer", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const seen = await serveLive(context, "covered-no-zone");
  assert.equal(await page.inputValue("#place-select"), "demo-cedar-hollow");
  assert.equal(await page.innerText("#kpi-mode"), "FIXTURE");
  await page.selectOption("#place-select", "live-ojai");
  assert.equal(await page.innerText("#kpi-mode"), "LIVE");
  assert.match(await page.innerText("#place-mode"), /Live/i);
  await page.click("#ask-button");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /live-ojai/);
  assert.deepEqual(seen, [], "No live service was contacted before consent.");
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await waitForStatus(page, "#rm-result");
  assert.equal(await page.getAttribute("#rm-result", "data-status"), "NO_IDENTIFIED_RISK");
  const text = await page.locator("#rm-result").innerText();
  assert.match(text, /LIVE · official public data/);
  assert.match(text, /Ojai, Ventura County/);
  assert.match(text, /check_live_location_risk/);
  assert.match(await page.locator("#activity-list").textContent(), /check_live_location_risk returned NO_IDENTIFIED_RISK from live official data/);
  assert.ok(seen.length >= 7);
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan live: any California city typed in the search is checked against its official boundary", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone");
  await page.fill("#location-text", "Porterville, Tulare County");
  assert.match(await page.innerText("#place-mode"), /Live/i);
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  const text = await page.locator("#result").innerText();
  assert.match(text, /Porterville, Tulare County \(real place, official city boundary\)/);
  assert.match(text, /only part of the place/);
  assert.ok(seen.some((url) => url.includes("California_Census_Designated_Places_2025")), "the boundary was read");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh: the place search sends any California city to FireScan's live check; an unknown name is stopped first", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const seen = await serveLive(context, "covered-no-zone");
  assert.ok(await page.locator("#rm-all-places option").count() > 1600);
  assert.match(await page.innerText("#rm-place-count"), /^1,6\d\d$/);
  await page.fill("#place-search", "Atlantis");
  await page.click("#ask-button");
  assert.match(await page.innerText("#place-search-help"), /No California city or community matches/);
  assert.equal(await page.locator(".ns-consent").count(), 0, "nothing was sent");
  await page.fill("#place-search", "porterville");
  assert.match(await page.innerText("#rm-place-count"), /^1,6\d\d$/, "the count survives the help text reset");
  assert.equal(await page.innerText("#kpi-mode"), "LIVE");
  await page.click("#ask-button");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /Porterville \(live-porterville\)/);
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await waitForStatus(page, "#rm-result");
  assert.match(await page.locator("#rm-result").innerText(), /Porterville, Tulare County/);
  assert.ok(seen.length >= 8);
  assert.deepEqual(errors, []);
  await context.close();
});
