// Phase 4 browser end-to-end suite (ADR-024): ResilienceMesh's Action Review and
// ShelterFind's simulated hold, confirmed in ShelterFind's own window through the
// runtime's action bridge. Approve places one hold; Reject sends nothing; a repeat of the
// same request changes nothing; a cancel in the window holds nothing; a closed window is
// an unknown outcome that is not repeated on its own. Default router: browser://mock.
// Run: npm run test:e2e
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URLS, askResilienceMesh, openPage, startAll } from "./harness.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

/**
 * Ask about Cedar Hollow (risk signal, shelters listed) and open the Action Review.
 *
 * :param page: The ResilienceMesh page.
 * :return: The request id shown in the review.
 */
async function reviewHold(page) {
  const asked = await askResilienceMesh(page, "demo-cedar-hollow", "Allow");
  assert.equal(asked.status, "RISK_SIGNAL_PRESENT");
  assert.equal(asked.shelterOutcome, "RESULTS");
  await page.waitForSelector("#rm-hold:not([hidden]) #hold-review-button:not([hidden])");
  assert.match(await page.innerText("#hold-review-button"), /Oak Grove/);
  await page.click("#hold-review-button");
  await page.waitForSelector("#action-review:not([hidden])");
  return (await page.innerText('#review-facts [data-fact="request-id"]')).trim();
}

/**
 * The ShelterFind requests for its bridge page.
 *
 * :return: The logged requests whose path is the bridge page.
 */
async function bridgeOpens() {
  return (await env.servers.shelterfind.requests()).filter((r) => r.path.startsWith("/bridge/action-bridge.html"));
}

/**
 * Approve the review and answer in ShelterFind's window.
 *
 * :param page: The ResilienceMesh page.
 * :param button: "#hold-confirm", "#hold-cancel" or "close".
 * :param trigger: The selector to click on ResilienceMesh (Approve or Retry).
 * :return: {state, text, windowText}.
 */
async function approve(page, button, trigger = "#review-approve") {
  const [popup] = await Promise.all([page.context().waitForEvent("page"), page.click(trigger)]);
  let windowText = "";
  if (button === "close") {
    await popup.waitForSelector("#hold-window", { timeout: 15000 });
    windowText = await popup.innerText("#hold-window");
    await popup.close();
  } else if (button) {
    await popup.waitForSelector("#hold-window", { timeout: 15000 });
    windowText = await popup.innerText("#hold-window");
    await popup.click(button);
  }
  await page.waitForFunction(() => !["RUNNING", "REVIEWING", "NONE"].includes(document.querySelector("#hold-status")?.dataset.state), null, { timeout: 20000 });
  return { state: await page.getAttribute("#hold-status", "data-state"), text: await page.innerText("#hold-status"), windowText };
}

test("Action Review: Reject sends nothing, then Approve and confirm places one simulated hold that ShelterFind's page shows", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const requestId = await reviewHold(page);
  // Accessibility polish: each source table is a focusable, distinctly named scroll region,
  // the safety banner is a landmark, and the nav links to both partners.
  const regions = await page.locator("#result-card .table-scroll, #rm-shelters .table-scroll").evaluateAll((all) => all.map((e) => [e.tabIndex, e.getAttribute("role"), e.getAttribute("aria-label")]));
  assert.equal(regions.length, 2);
  assert.ok(regions.every(([tab, role]) => tab === 0 && role === "region"));
  assert.notEqual(regions[0][2], regions[1][2]);
  assert.equal(await page.getAttribute(".safety-banner", "role"), null);
  assert.equal(await page.getAttribute("#shelterfind-link", "href"), "http://localhost:8083/");
  assert.match(requestId, /^rm-hold-[0-9a-f]{12}$/);
  const reviewText = await page.innerText("#action-review");
  assert.match(reviewText, /SIMULATED/);
  assert.match(reviewText, /hold_demo_space · irreversible/);
  assert.match(reviewText, /ShelterFind · http:\/\/localhost:8083/);
  assert.match(reviewText, /"shelterId":"SF-VEN-01","spaces":1/);
  assert.match(reviewText, /No name, contact details or location/);

  // Reject: no window, no request to ShelterFind's bridge, no change.
  await env.servers.shelterfind.clearLog();
  await page.click("#review-reject");
  assert.equal(await page.getAttribute("#hold-status", "data-state"), "REJECTED");
  assert.match(await page.innerText("#hold-status"), /Nothing was sent/);
  assert.equal(context.pages().length, 1);
  assert.equal((await bridgeOpens()).length, 0);
  assert.match(await page.innerText("#activity-list"), /You rejected the hold .*Nothing was sent to ShelterFind/);

  // Approve with 2 spaces: ShelterFind's window shows exactly the reviewed request.
  await page.click("#hold-review-button");
  await page.selectOption("#review-spaces", "2");
  const approvedId = (await page.innerText('#review-facts [data-fact="request-id"]')).trim();
  assert.notEqual(approvedId, requestId, "A new review gets a new request id.");
  const held = await approve(page, "#hold-confirm");
  assert.match(held.windowText, /Review a simulated shelter hold/);
  assert.match(held.windowText, /SIMULATED/);
  assert.match(held.windowText, /Oak Grove Community Center \(synthetic\) \(SF-VEN-01\)/);
  assert.match(held.windowText, /2 \(simulated\)/);
  assert.match(held.windowText, /136 of 250/);
  assert.ok(held.windowText.includes(approvedId), "ShelterFind's window shows the reviewed request id.");
  assert.match(held.windowText, /127\.0\.0\.1:8080/);
  assert.equal(held.state, "HELD");
  assert.match(held.text, /Simulated hold DEMO-HOLD-0001/);
  assert.match(held.text, /2 spaces at Oak Grove/);
  assert.match(held.text, /136 of 250 published spaces left after this hold/);
  assert.ok(held.text.includes(approvedId));
  assert.match(await page.innerText("#activity-list"), /hold request rm-hold-[0-9a-f]+: HELD DEMO-HOLD-0001/);
  assert.ok(await page.isDisabled("#hold-review-button"), "One hold per review; the offer is closed after it.");
  assert.equal((await bridgeOpens()).length, 1, "Exactly one bridge window.");

  // ShelterFind's own page (same browser) shows the hold, the audit entry and the mark.
  const sf = await context.newPage();
  await sf.goto(`${URLS.shelterfind}?place=demo-cedar-hollow`);
  await sf.waitForSelector('#holds-list [data-hold-id="DEMO-HOLD-0001"]');
  assert.match(await sf.innerText("#holds-list"), /2 spaces at Oak Grove .*127\.0\.0\.1:8080/);
  assert.match(await sf.innerText("#hold-audit"), /Simulated hold DEMO-HOLD-0001 placed/);
  // The short row says so; the full facts under Details say it in full (ADR-029).
  await sf.waitForFunction(() => /simulated hold: 2/.test(document.querySelector("#result .shelter-rows")?.innerText || ""));
  assert.match(await sf.textContent("#result .result-more"), /Simulated hold in this browser: 2 spaces/);
  // Reset releases it and is audited.
  await sf.click("#holds-reset");
  assert.match(await sf.innerText("#holds-empty"), /No simulated holds/);
  assert.match(await sf.innerText("#hold-audit"), /All simulated holds released \(1\)/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("Action Review: Cancel in ShelterFind's window holds nothing; a closed window is UNKNOWN and is retried only by the visitor, with the same id", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  await reviewHold(page);
  const cancelled = await approve(page, "#hold-cancel");
  assert.equal(cancelled.state, "DECLINED");
  assert.match(cancelled.text, /Nothing was held/);

  // Close the window without answering: the request was sent, so the outcome is unknown.
  await page.click("#hold-review-button");
  const requestId = (await page.innerText('#review-facts [data-fact="request-id"]')).trim();
  const closed = await approve(page, "close");
  assert.equal(closed.state, "UNKNOWN");
  assert.match(closed.text, /will not repeat it on its own/);
  assert.ok(await page.isVisible("#hold-retry"));

  // Retry with the same id: a fresh window, the visitor confirms, one hold.
  const retried = await approve(page, "#hold-confirm", "#hold-retry");
  assert.equal(retried.state, "HELD");
  assert.ok(retried.windowText.includes(requestId));

  // ShelterFind holds exactly one: the cancel and the closed window changed nothing.
  const sf = await context.newPage();
  await sf.goto(URLS.shelterfind);
  await sf.waitForSelector("#holds-list [data-hold-id]");
  assert.equal(await sf.locator("#holds-list [data-hold-id]").count(), 1);
  assert.match(await sf.innerText("#hold-audit"), /cancelled in ShelterFind's window; nothing changed/);
  assert.ok(await page.isHidden("#hold-retry").catch(() => true), "No retry is offered once the hold is known.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("Action Review: no hold is offered without known capacity, and no other site can ask ShelterFind for one", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const laurel = await askResilienceMesh(page, "demo-laurel-flats", "Allow");
  assert.equal(laurel.status, "NO_IDENTIFIED_RISK");
  assert.ok(await page.isHidden("#rm-hold"), "No shelters, no hold offer.");
  await context.close();

  // The third-party test caller loads ShelterFind's bridge: the hold is not in its catalog.
  const caller = await env.browser.newContext();
  const callerPage = await caller.newPage();
  await callerPage.goto(URLS.caller);
  const catalog = await callerPage.evaluate(async (bridge) => {
    const { ActionBridgeClient } = await import("./runtime/action-transport.js");
    const client = new ActionBridgeClient(bridge, "ShelterFind");
    try {
      await client.connect();
      return (await client.request("catalog")).map((entry) => entry.name);
    } finally {
      client.dispose();
    }
  }, `${URLS.shelterfind}bridge/action-bridge.html`);
  assert.ok(catalog.includes("find_open_shelters"));
  assert.ok(!catalog.includes("hold_demo_space"), "The hold is shared only with ResilienceMesh's exact origin.");
  await caller.close();
  assert.deepEqual(errors, []);
});
