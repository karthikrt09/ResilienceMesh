// FireWeather browser suite (ADR-030): the site on its own origin, its three results as
// verified cards, its own assistant, live checks against a faked National Weather Service
// (tests never call the real API), and another site calling its shared capability.
// Run: npm run test:e2e
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { ROOT, URLS, askSite, openPage, startAll } from "./harness.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

/**
 * Answer every NWS request in a browser context with a fixed body, and count them.
 *
 * :param context: The Playwright context.
 * :param answer: {status, body} or "abort".
 * :return: {count()} of intercepted requests.
 */
async function fakeNws(context, answer) {
  let calls = 0;
  await context.route("https://api.weather.gov/**", (route) => {
    calls += 1;
    if (answer === "abort") return route.abort();
    return route.fulfill({ status: answer.status ?? 200, contentType: "application/geo+json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(answer.body) });
  });
  return { count: () => calls };
}

test("FireWeather standalone: demo places give all three results, gold for an alert, never 'safe'", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.fireweather);
  const nws = await fakeNws(context, "abort");
  assert.match(await page.title(), /California/);
  assert.match(await page.innerText(".safety-banner"), /Call 911/);
  const expected = {
    "demo-cedar-hollow": ["RISK_SIGNAL_PRESENT", /Red Flag Warning until 2026-08-16 03:00 UTC/],
    "demo-granite-gap": ["NO_IDENTIFIED_RISK", /does not mean there is no fire or no evacuation/],
    "demo-dry-creek-bend": ["UNKNOWN", /SOURCE_UNAVAILABLE/],
  };
  for (const [id, [status, words]] of Object.entries(expected)) {
    const text = await askSite(page, "demo", id, { log: "#checks-list" });
    assert.equal(await page.getAttribute("#result", "data-status"), status, id);
    assert.match(text, words, id);
    assert.match(text, /Sources and freshness/);
    assert.match(text, /FIXTURE/);
    if (status === "RISK_SIGNAL_PRESENT") assert.equal((await page.innerText("#kpi-status")).toUpperCase(), "FIRE WEATHER ALERT");
    assert.doesNotMatch(text.replace(/does not mean[^.]*\./g, "").replace(/Do not assume it is safe/g, ""), /\bsafe\b/i, id);
  }
  assert.equal(nws.count(), 0, "Demo places must not contact the NWS.");
  assert.equal((await page.innerText("#kpi-status")).toUpperCase(), "UNKNOWN");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireWeather live: a real place is read from the NWS; an alert is shown, and an error is UNKNOWN", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.fireweather);
  const updated = new Date().toISOString();
  const expires = new Date(Date.now() + 6 * 3600000).toISOString();
  const alert = {
    id: "https://api.weather.gov/alerts/urn:oid:test.1",
    properties: {
      id: "urn:oid:test.1", event: "Red Flag Warning", status: "Actual", messageType: "Alert",
      headline: "Red Flag Warning issued by NWS Sacramento CA (test)", areaDesc: "Northern Sierra (test)",
      geocode: { UGC: ["CAZ277"] }, senderName: "NWS Sacramento CA", sent: updated, effective: updated,
      expires, ends: expires, severity: "Severe", certainty: "Likely", urgency: "Expected",
      parameters: { NWSheadline: ["RED FLAG WARNING IN EFFECT (TEST)"] },
    },
  };
  let answer = { body: { type: "FeatureCollection", updated, features: [alert] } };
  let calls = 0;
  await context.route("https://api.weather.gov/**", (route) => {
    calls += 1;
    return route.fulfill({ status: answer.status ?? 200, contentType: "application/geo+json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(answer.body) });
  });
  let text = await askSite(page, "Paradise", "live-paradise", { log: "#checks-list" });
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  assert.match(text, /Red Flag Warning until .* · zone CAZ277/);
  assert.match(text, /LIVE · National Weather Service alerts read/);
  assert.match(text, /National Weather Service \(api\.weather\.gov\)/);
  assert.match(text, /not a fire or an evacuation order/);
  // The page's own check, and the keyless mock assistant, which runs the page's read on the
  // same question: at most two reads, both answered by the faked service.
  assert.ok(calls >= 1 && calls <= 2, `NWS read ${calls} times`);
  answer = { status: 503, body: {} };
  text = await askSite(page, "Malibu", "live-malibu", { log: "#checks-list" });
  assert.equal(await page.getAttribute("#result", "data-status"), "UNKNOWN");
  assert.match(text, /SOURCE_UNAVAILABLE/);
  assert.match(text, /Do not assume it is safe/);
  assert.deepEqual(errors.filter((e) => !/503/.test(e)), []);
  await context.close();
});

test("FireWeather standalone: its own assistant answers a typed question through its local read", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.fireweather);
  await fakeNws(context, "abort");
  await page.fill("#ns-input", "Is there a Red Flag Warning near Cedar Hollow?");
  await page.click("#ns-send");
  await page.waitForFunction(() => document.querySelector("#ns-msgs #result")?.dataset.status === "RISK_SIGNAL_PRESENT", null, { timeout: 20000 });
  await page.waitForSelector("#ns-msgs .mock-tidied", { timeout: 20000 });
  assert.match(await page.locator(".mock-tidied .mock-summary").last().innerText(), /FireWeather checked Cedar Hollow .*RISK_SIGNAL_PRESENT \(Red Flag Warning\)\. Fire weather is not an evacuation order/);
  assert.equal(await page.locator(".ns-consent").count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("linking: the official check_partner accepts FireWeather from any origin", () => {
  for (const args of [["--origin", "http://127.0.0.1:8080"], ["--origin", "http://127.0.0.1:8082"], []]) {
    const run = spawnSync(process.execPath, [path.join(ROOT, "tools/agentify-website/scripts/check_partner.mjs"), "http://localhost:8084/fireweather", ...args], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /OK: http:\/\/localhost:8084\/fireweather can be called/);
  }
});
