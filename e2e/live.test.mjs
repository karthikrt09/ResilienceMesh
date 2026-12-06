// Phase 2 browser suite: FireScan's live mode and ResilienceMesh's real places (ADR-017,
// ADR-018). The official ArcGIS services are answered by Playwright from the saved real
// responses in tests/fixtures/live, so no test reaches the internet; any other request to
// an ArcGIS host fails the test. Run: npm run test:e2e
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { URLS, choosePlace, openPage, startAll } from "./harness.mjs";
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
  // USGS basemap tiles: a stub image, so the map works with no network (ADR-020).
  Object.defineProperty(seen, "tiles", { value: 0, writable: true, enumerable: false });
  await context.route(/basemap\.nationalmap\.gov\//, (route) => {
    seen.tiles += 1;
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/png" }, body: TILE });
  });
  return seen;
}

// A 1x1 dark PNG.
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/**
 * Wait for a map to finish drawing in a container.
 *
 * :param page: The page.
 * :param selector: The map container.
 */
async function waitForMap(page, selector) {
  await page.waitForSelector(`${selector} .leaflet-container .leaflet-tile-loaded`, { timeout: 15000 });
}

/**
 * Wait for a result panel to show one of the three statuses.
 *
 * :param page: The page.
 * :param selector: The result panel.
 */
async function waitForStatus(page, selector) {
  // ResilienceMesh shows FireScan's answer early (data-phase "partial"); wait for the final one.
  await page.waitForFunction(([sel, statuses]) => statuses.includes(document.querySelector(sel)?.dataset.status) && document.querySelector(sel)?.dataset.phase !== "partial", [selector, STATUSES], { timeout: 30000 });
}

test("FireScan live: one search box; demo is the default, 'demo' lists the demo places, coordinates go live and show the official Advisory, stale", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "advisory-zone");
  assert.equal(await page.inputValue("#place-input"), "Demo · Cedar Hollow (fictional), Ventura County");
  assert.equal(await page.locator("#location-select, #location-text, #all-places").count(), 0, "no dropdown or native suggestion list");
  assert.match(await page.innerText("#place-mode"), /Demo/i);
  assert.match(await page.innerText("#judge-note"), /type demo/i);
  assert.match(await page.innerText("#place-count"), /^1,6\d\d$/);
  assert.equal(await page.isVisible("#live-note"), false);
  // Focus shows featured real places; "demo" shows exactly the four demo places.
  await page.click("#place-input");
  assert.equal(await page.getAttribute("#place-input", "aria-expanded"), "true");
  assert.match(await page.innerText("#place-options"), /Featured real places/i);
  await page.fill("#place-input", "demo");
  assert.equal(await page.locator("#place-options [role=option]").count(), 4);
  assert.ok((await page.locator("#place-options [role=option]").allInnerTexts()).every((text) => /demo/i.test(text) && /synthetic/i.test(text)));
  // Real names are ranked, highlighted and labelled live.
  await page.fill("#place-input", "Cam");
  assert.match(await page.locator("#place-options [role=option] mark").first().innerText(), /^Cam$/i);
  assert.match(await page.innerText("#place-options"), /Live data/);
  assert.match(await page.innerText("#place-options"), /more · keep typing/);
  await page.fill("#place-input", "Atlantis");
  assert.match(await page.innerText("#place-mode"), /Pick a place from the list/i);
  assert.match(await page.innerText("#place-options"), /No California city or community matches/);
  // Coordinates: offered as their own option, checked live.
  await page.fill("#place-input", (await scenarioInfo("advisory-zone")).query);
  assert.match(await page.innerText("#place-options"), /Check 37.2824, -119.6510/);
  await page.keyboard.press("Enter");
  assert.equal(await page.getAttribute("#place-input", "aria-expanded"), "false");
  assert.match(await page.innerText("#place-mode"), /Live/i);
  assert.equal(await page.isVisible("#live-note"), true);
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  const text = await page.locator("#result").innerText();
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  for (const words of [/LIVE · official public data/, /Advisory — zone MAD-E0431, Madera/, /\(stale\)/, /confirm with the county/, /CAL FIRE: California Evacuation Status Zones/, /Cal OES does not verify or certify/, /LIVE/]) assert.match(text, words);
  assert.ok(await page.locator('#result a[href^="https://www.arcgis.com/home/item.html"]').count() >= 2);
  assert.ok(seen.length >= 7, "Every live source was read.");
  await waitForMap(page, "#result-map");
  assert.match(await page.innerText("#result-map .risk-map-legend"), /Place checked/);
  assert.match(await page.getAttribute("#result-map .risk-map-canvas", "aria-label"), /Map of 37\.2824, -119\.6510/);
  assert.match(await page.innerText("#result-map .leaflet-control-attribution"), /USGS The National Map/);
  assert.ok(seen.tiles > 0, "USGS tiles were requested (and stubbed)");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan: the place box works from the keyboard", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  await page.focus("#place-input");
  await page.keyboard.type("demo");
  await page.keyboard.press("ArrowDown");
  const active = await page.getAttribute("#place-input", "aria-activedescendant");
  assert.match(await page.locator(`#${active}`).innerText(), /Laurel Flats/);
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#place-input"), "Demo · Laurel Flats (fictional), Ventura County");
  await page.keyboard.press("Enter");
  await waitForStatus(page, "#result");
  assert.equal(await page.getAttribute("#result", "data-status"), "NO_IDENTIFIED_RISK");
  await page.focus("#place-input");
  await page.keyboard.type("Ojai");
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("#place-input", "aria-expanded"), "false");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan live: a source that fails makes the result UNKNOWN, and a demo check makes no live request", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone", ["calfire-zones-query"]);
  await choosePlace(page, "demo", "demo-cedar-hollow");
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  assert.deepEqual(seen, [], "A demo check must not contact any live service.");
  assert.equal(await page.isVisible("#result-map"), false, "demo places get no map");
  await choosePlace(page, "Ojai", "live-ojai");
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
  assert.equal(await page.inputValue("#place-input"), "Demo · Cedar Hollow (fictional), Ventura County");
  assert.equal(await page.innerText("#kpi-mode"), "FIXTURE");
  await choosePlace(page, "Ojai", "live-ojai");
  assert.equal(await page.innerText("#kpi-mode"), "LIVE");
  assert.match(await page.innerText("#place-mode"), /Live/i);
  await page.click("#ask-button");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /live-ojai/);
  assert.deepEqual(seen, [], "No live service was contacted before consent.");
  assert.match(await page.innerText("#consent-tip"), /press Allow there/i);
  await page.waitForSelector("#assistant.assistant-waiting .ns-consent.consent-waiting", { timeout: 5000 });
  assert.match(await page.innerText("#action-needed"), /Press Allow on the highlighted card/i);
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await waitForStatus(page, "#rm-result");
  assert.equal(await page.getAttribute("#rm-result", "data-status"), "NO_IDENTIFIED_RISK");
  const text = await page.locator("#rm-result").innerText();
  assert.match(text, /LIVE · official public data/);
  assert.match(text, /Ojai, Ventura County/);
  assert.match(text, /check_live_location_risk/);
  assert.match(await page.locator("#activity-list").textContent(), /check_live_location_risk returned NO_IDENTIFIED_RISK from live official data/);
  await waitForMap(page, "#rm-result-map");
  assert.equal(await page.locator(".consent-waiting, #assistant.assistant-waiting").count(), 0, "the highlight clears once answered");
  assert.equal(await page.evaluate(() => document.querySelector("#rm-result-map").nextElementSibling?.className), "incidents-heading", "the map sits above the incident context");
  assert.match(await page.getAttribute("#rm-result-map .risk-map-more", "href"), /\/\?place=live-ojai#check$/);
  assert.match(await page.innerText("#rm-result-map .risk-map-legend"), /Place checked/);
  assert.doesNotMatch(await page.innerText("#rm-result-map .risk-map-legend"), /No active evacuation zone/, "RM has no zone shapes to judge by");
  assert.ok(seen.length >= 7);
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan live: any California city typed in the search is checked against its official boundary", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone");
  await page.fill("#place-input", "Porterville, Tulare County");
  assert.match(await page.innerText("#place-mode"), /Live/i);
  await page.keyboard.press("Escape");
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  const text = await page.locator("#result").innerText();
  assert.match(text, /Porterville, Tulare County \(real place, official city boundary\)/);
  assert.match(text, /only part of the place/);
  assert.ok(seen.some((url) => url.includes("California_Census_Designated_Places_2025")), "the boundary was read");
  await waitForMap(page, "#result-map");
  assert.match(await page.innerText("#result-map .risk-map-legend"), /Official place boundary/);
  assert.match(await page.innerText("#result-map .risk-map-legend"), /No active evacuation zone/);
  assert.equal(await page.evaluate(() => document.querySelector("#result-map").parentElement.id), "result");
  assert.equal(await page.evaluate(() => document.querySelector("#result-map").nextElementSibling?.className), "incidents-heading");
  assert.equal(await page.locator("#result-map path.leaflet-interactive, #result-map svg path").count() > 0, true, "the boundary is drawn");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh: the place search sends any California city to FireScan's live check; an unknown name is stopped first", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const seen = await serveLive(context, "covered-no-zone");
  assert.match(await page.innerText("#place-count"), /^1,6\d\d$/);
  assert.match(await page.innerText("#judge-note"), /type demo/i);
  await page.fill("#place-input", "Atlantis");
  await page.keyboard.press("Escape");
  await page.click("#ask-button");
  assert.match(await page.innerText("#place-help"), /No California city or community matches/);
  assert.equal(await page.locator(".ns-consent").count(), 0, "nothing was sent");
  await page.fill("#place-input", "porterville");
  assert.match(await page.innerText("#place-count"), /^1,6\d\d$/, "the count survives the help text reset");
  await page.keyboard.press("Escape");
  assert.equal(await page.innerText("#kpi-mode"), "LIVE");
  await page.click("#ask-button");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /Porterville \(live-porterville\)/);
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await waitForStatus(page, "#rm-result");
  assert.match(await page.locator("#rm-result").innerText(), /Porterville, Tulare County/);
  assert.ok(seen.length >= 8);
  assert.deepEqual(errors, [], errors.join("\n"));
  await context.close();
});

test("FireScan: ResilienceMesh's map link (?place=) opens the place's live check and full map; a bad id does nothing", async () => {
  // Open the plain page first so the saved answers are in place before the link checks.
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone");
  await page.goto(`${URLS.firescan}?place=live-ojai#check`);
  await waitForStatus(page, "#result");
  assert.match(await page.inputValue("#place-input"), /^Ojai, Ventura County/);
  assert.equal(await page.getAttribute("#result", "data-status"), "NO_IDENTIFIED_RISK");
  await waitForMap(page, "#result-map");
  assert.match(await page.innerText("#result-map .risk-map-legend"), /Official place boundary/);
  assert.ok(seen.length >= 8);
  await page.goto(`${URLS.firescan}?place=demo-cedar-hollow`);
  await page.waitForSelector("#place-input");
  assert.equal(await page.isVisible("#result"), false, "only real place ids start a check");
  assert.deepEqual(errors, []);
  await context.close();
});
