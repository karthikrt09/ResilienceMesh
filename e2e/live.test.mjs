// Phase 2 browser suite: FireScan's live mode and ResilienceMesh's real places (ADR-017,
// ADR-018). The official ArcGIS services are answered by Playwright from the saved real
// responses in tests/fixtures/live, and the National Weather Service (FireWeather, ADR-030)
// with an empty answer, so no test reaches the internet; any other request to an ArcGIS
// host fails the test. Run: npm run test:e2e
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { URLS, askAbout, askSite, choosePlace, openPage, startAll, waitIdle, fullText } from "./harness.mjs";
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
  // FireWeather, asked by ResilienceMesh on every check, reads the NWS for real places.
  Object.defineProperty(seen, "nws", { value: 0, writable: true, enumerable: false });
  await context.route(/api\.weather\.gov\//, (route) => {
    seen.nws += 1;
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "application/geo+json" }, body: JSON.stringify({ type: "FeatureCollection", updated: new Date().toISOString(), features: [] }) });
  });
  return seen;
}

/**
 * Allow the next consent card in ResilienceMesh's conversation (FireWeather's, after
 * FireScan's, ADR-030).
 *
 * :param page: The page.
 * :param count: How many cards were shown before it.
 * :param host: The partner address the card must name.
 */
async function allowNextCard(page, count, host) {
  await page.waitForFunction((n) => document.querySelectorAll(".ns-consent").length > n, count, { timeout: 20000 });
  const card = page.locator(".ns-consent").nth(count);
  assert.match(await card.innerText(), new RegExp(host.replace(".", "\\.")));
  await card.getByRole("button", { name: "Allow", exact: true }).click();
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

test("FireScan live: one ask box; 'demo' suggests the demo places, real names suggest live places, coordinates go live and show the official Advisory, stale", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "advisory-zone");
  assert.equal(await page.locator("#place-input, #location-select, #location-text, #all-places").count(), 0, "no form: the ask box is the one way in");
  assert.match(await page.textContent("#judge-note"), /demo/i);
  assert.match(await page.textContent("#place-count"), /^1,6\d\d$/);
  assert.equal(await page.isVisible("#live-note"), false);
  // "demo" suggests exactly the four demo places, each marked fictional.
  await page.fill("#ns-input", "demo");
  assert.equal(await page.getAttribute("#ns-input", "aria-expanded"), "true");
  assert.equal(await page.locator("#ask-suggest [role=option]").count(), 4);
  assert.ok((await page.locator("#ask-suggest [role=option]").allInnerTexts()).every((text) => /DEMO/.test(text) && /fictional/i.test(text)));
  // Real names, at the end of a question, suggest live places.
  await page.fill("#ns-input", "Is there an evacuation risk near Cam");
  assert.match(await page.locator("#ask-suggest [role=option] .suggest-name").first().innerText(), /^Cam/i);
  assert.match(await page.innerText("#ask-suggest"), /LIVE/);
  await page.fill("#ns-input", "Atlantis");
  assert.equal(await page.isVisible("#ask-suggest"), false, "no place matches, no suggestions");
  // Coordinates go to the assistant, which checks them live.
  const before = await page.locator("#checks-list li").count();
  await page.fill("#ns-input", `Is there an evacuation risk at ${(await scenarioInfo("advisory-zone")).query}?`);
  await page.keyboard.press("Enter");
  await page.waitForFunction((n) => document.querySelectorAll("#checks-list li").length > n && /LIVE · official/.test(document.querySelector("#ns-msgs #result")?.innerText || ""), before, { timeout: 30000 });
  await waitForStatus(page, "#result");
  const text = await fullText(page, "#result");
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  for (const words of [/LIVE · official public data/, /Advisory — zone MAD-E0431, Madera/, /\(stale\)/, /confirm with the county/, /CAL FIRE: California Evacuation Status Zones/, /Cal OES does not verify or certify/, /LIVE/]) assert.match(text, words);
  assert.ok(await page.locator('#result a[href^="https://www.arcgis.com/home/item.html"]').count() >= 2);
  assert.ok(seen.length >= 7, "Every live source was read.");
  assert.equal(await page.isVisible("#live-note"), true);
  await waitForMap(page, "#result-map");
  assert.match(await page.innerText("#result-map .risk-map-legend"), /Place checked/);
  assert.match(await page.getAttribute("#result-map .risk-map-canvas", "aria-label"), /Map of 37\.2824, -119\.6510/);
  assert.match(await page.innerText("#result-map .leaflet-control-attribution"), /USGS The National Map/);
  assert.ok(seen.tiles > 0, "USGS tiles were requested (and stubbed)");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan: the ask box's suggestions work from the keyboard", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  await page.focus("#ns-input");
  await page.keyboard.type("demo laurel");
  await page.keyboard.press("ArrowDown");
  const active = await page.getAttribute("#ns-input", "aria-activedescendant");
  assert.match(await page.locator(`#${active}`).innerText(), /Laurel Flats/);
  // Enter picks the suggestion; it does not send.
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#ns-input"), "Is there a wildfire evacuation risk near Laurel Flats? Demo place: demo-laurel-flats.");
  assert.equal(await page.locator("#ns-msgs .ns-msg.user").count(), 0);
  // The second Enter sends.
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#ns-msgs #result")?.dataset.status === "NO_IDENTIFIED_RISK", null, { timeout: 30000 });
  await waitIdle(page);
  await page.focus("#ns-input");
  await page.keyboard.type("Ojai");
  assert.equal(await page.getAttribute("#ns-input", "aria-expanded"), "true");
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("#ns-input", "aria-expanded"), "false");
  assert.equal(await page.inputValue("#ns-input"), "Ojai", "Escape closes the list and keeps the text");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan live: a source that fails makes the result UNKNOWN, and a demo check makes no live request", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone", ["calfire-zones-query"]);
  await askSite(page, "demo", "demo-cedar-hollow", { log: "#checks-list" });
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  await waitIdle(page);
  assert.deepEqual(seen, [], "A demo check must not contact any live service.");
  assert.equal(await page.isVisible("#result-map"), false, "demo places get no map");
  await choosePlace(page, "Ojai", "live-ojai");
  assert.match(await page.inputValue("#ns-input"), /Live check, real place: live-ojai/);
  await page.click("#ns-send");
  await page.waitForFunction(() => document.querySelector("#ns-msgs #result")?.dataset.status === "UNKNOWN", null, { timeout: 30000 });
  assert.match(await fullText(page, "#result"), /SOURCE_UNAVAILABLE/);
  await waitIdle(page);
  assert.equal(await page.isEnabled("#ns-send"), true);
  assert.ok(errors.every((error) => /503/.test(error)), errors.join("\n"));
  await context.close();
});

test("ResilienceMesh: a real place asks FireScan's live check after consent and shows the live answer", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const seen = await serveLive(context, "covered-no-zone");
  await choosePlace(page, "Ojai", "live-ojai");
  assert.match(await page.inputValue("#ns-input"), /^Is there a wildfire risk near Ojai\? If there is, find open shelters nearby\. Live check, real place: Ojai \(live-ojai\)\.$/);
  await page.click("#ns-send");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /live-ojai/);
  assert.deepEqual(seen, [], "No live service was contacted before consent.");
  await page.waitForSelector("#ns-msgs .ns-consent.consent-waiting", { timeout: 5000 });
  assert.equal(await page.innerText("#agent-state-firescan"), "Needs your OK");
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  // No evacuation signal: FireWeather is asked next (ADR-030 amendment 3), never ShelterFind.
  await allowNextCard(page, 1, "localhost:8084");
  await waitForStatus(page, "#rm-result");
  await page.waitForFunction(() => document.querySelector("#rm-weather-result")?.dataset.status === "NO_IDENTIFIED_RISK", null, { timeout: 20000 });
  // FireWeather read the (faked) National Weather Service for the same real place.
  assert.match(await fullText(page, "#rm-weather-result"), /Ojai, Ventura County \(real place, checked at its centre point\)/);
  assert.match(await fullText(page, "#rm-weather-result"), /LIVE · National Weather Service alerts read/);
  assert.ok(seen.nws >= 1, "FireWeather read the NWS");
  assert.equal(await page.locator(".ns-consent").count(), 2, "no ShelterFind card");
  assert.equal(await page.getAttribute("#risk-bar", "data-status"), "NO_IDENTIFIED_RISK");
  assert.match(await page.innerText("#risk-bar"), /No identified risk · Ojai, Ventura County[\s\S]*Not an all-clear[\s\S]*live official data/i);
  assert.equal(await page.innerText("#risk-bar-stage"), "Fire weather: no alert found");
  assert.equal(await page.getAttribute("#rm-result", "data-status"), "NO_IDENTIFIED_RISK");
  const text = await fullText(page, "#rm-result");
  assert.match(text, /LIVE · official public data/);
  assert.match(text, /Ojai, Ventura County/);
  assert.match(text, /check_live_location_risk/);
  assert.match(await page.locator("#activity-list").textContent(), /check_live_location_risk returned NO_IDENTIFIED_RISK from live official data/);
  await waitForMap(page, "#rm-result-map");
  assert.equal(await page.locator(".consent-waiting").count(), 0, "the highlight clears once answered");
  assert.equal(await page.evaluate(() => document.querySelector("#rm-result-map").nextElementSibling?.className), "result-more", "the map sits in view, above the folded details");
  assert.match(await page.getAttribute("#rm-result-map .risk-map-more", "href"), /\/\?place=live-ojai#check$/);
  assert.match(await page.innerText("#rm-result-map .risk-map-legend"), /Place checked/);
  assert.doesNotMatch(await page.innerText("#rm-result-map .risk-map-legend"), /No active evacuation zone/, "RM has no zone shapes to judge by");
  assert.ok(seen.length >= 7);
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan live: any California city typed in the ask box is checked against its official boundary", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone");
  await page.fill("#ns-input", "Is there an evacuation risk in Porterville, Tulare County?");
  await page.keyboard.press("Escape");
  await page.click("#ns-send");
  await page.waitForFunction(() => /Porterville/.test(document.querySelector("#ns-msgs #result")?.innerText || ""), null, { timeout: 30000 });
  await waitForStatus(page, "#result");
  const text = await fullText(page, "#result");
  assert.match(text, /Porterville, Tulare County \(real place, official city boundary\)/);
  assert.match(text, /only part of the place/);
  assert.ok(seen.some((url) => url.includes("California_Census_Designated_Places_2025")), "the boundary was read");
  await waitForMap(page, "#result-map");
  assert.match(await page.innerText("#result-map .risk-map-legend"), /Official place boundary/);
  assert.match(await page.innerText("#result-map .risk-map-legend"), /No active evacuation zone/);
  assert.equal(await page.evaluate(() => document.querySelector("#result-map").parentElement.id), "result");
  assert.equal(await page.evaluate(() => document.querySelector("#result-map").nextElementSibling?.className), "result-more");
  assert.equal(await page.locator("#result-map path.leaflet-interactive, #result-map svg path").count() > 0, true, "the boundary is drawn");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh: any California city picked in the ask box goes to FireScan's live check", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const seen = await serveLive(context, "covered-no-zone");
  assert.match(await page.textContent("#judge-note"), /demo/i);
  await page.fill("#ns-input", "Is there a wildfire risk near Atlantis");
  assert.equal(await page.isVisible("#ask-suggest"), false, "no place matches, no suggestions");
  await choosePlace(page, "Is there a wildfire risk near porterville", "live-porterville");
  await page.click("#ns-send");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /Porterville \(live-porterville\)/);
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await allowNextCard(page, 1, "localhost:8084");
  await waitForStatus(page, "#rm-result");
  assert.match(await fullText(page, "#rm-result"), /Porterville, Tulare County/);
  assert.match(await fullText(page, "#rm-result"), /LIVE · official public data/);
  assert.ok(seen.length >= 8);
  assert.deepEqual(errors, [], errors.join("\n"));
  await context.close();
});

test("FireScan: ResilienceMesh's map link (?place=) asks about the place's live check and full map; a bad id does nothing", async () => {
  // Open the plain page first so the saved answers are in place before the link checks.
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone");
  await page.goto(`${URLS.firescan}?place=live-ojai#check`);
  await page.waitForFunction(() => /LIVE · official/.test(document.querySelector("#ns-msgs #result")?.innerText || ""), null, { timeout: 30000 });
  await waitForStatus(page, "#result");
  assert.match(await page.locator("#ns-msgs .ns-msg.user").first().innerText(), /near Ojai\? Live check, real place: live-ojai/);
  assert.equal(await page.getAttribute("#result", "data-status"), "NO_IDENTIFIED_RISK");
  await waitForMap(page, "#result-map");
  assert.match(await page.innerText("#result-map .risk-map-legend"), /Official place boundary/);
  assert.ok(seen.length >= 8);
  await page.goto(`${URLS.firescan}?place=demo-cedar-hollow`);
  await page.waitForSelector("#ns-input");
  await page.waitForTimeout(500);
  assert.equal(await page.locator("#ns-msgs .ns-msg.user").count(), 0, "only real place ids start a check");
  assert.equal(await page.isVisible("#result"), false);
  assert.deepEqual(errors, []);
  await context.close();
});
