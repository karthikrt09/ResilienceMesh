// A real model can end its turn after FireScan answers without asking the next partner:
// ShelterFind on a risk signal, FireWeather otherwise. ResilienceMesh then offers to ask that
// partner directly (ADR-026 and ADR-030 amendments):
// the visitor's click is the approval, the call goes through ShelterFind's action bridge,
// and the answer is validated as usual. The model here is a fake OpenAI-compatible router
// answered by Playwright, so no test reaches a real provider. Run: npm run test:e2e
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URLS, choosePlace, startAll, fullText } from "./harness.mjs";

const ROUTER = "http://127.0.0.1:8099/v1";
const MODEL = "test/skipping-model";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

/**
 * One streamed chat-completions answer.
 *
 * :param delta: The delta (content or tool_calls).
 * :param finish: The finish reason.
 * :return: The response body.
 */
function sse(delta, finish) {
  return `data: ${JSON.stringify({ model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`;
}

/**
 * A model that asks FireScan, whose own assistant checks the place, and then answers without
 * ever asking FireWeather or ShelterFind.
 *
 * :param context: The browser context.
 * :param finalText: The coordinator's final reply.
 * :param place: [id, name] of the place FireScan is asked about.
 * :return: The tool names of every model call.
 */
async function skippingModel(context, finalText = "Cedar Hollow has a risk signal. Done.", [placeId, placeName] = ["demo-cedar-hollow", "Cedar Hollow"]) {
  const calls = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
  await context.route(`${new URL(ROUTER).origin}/**`, async (route) => {
    const request = route.request();
    if (!request.url().startsWith(`${ROUTER}/`)) return route.fulfill({ status: 404, headers: cors, body: "" });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() !== "POST") return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ data: [{ id: MODEL }] }) });
    const body = request.postDataJSON() || {};
    const tools = (body.tools || []).map((tool) => tool.function?.name);
    calls.push(tools);
    const answered = (body.messages || []).some((message) => message.role === "tool");
    let answer;
    if (!answered && tools.includes("firescan")) {
      answer = sse({ role: "assistant", tool_calls: [{ index: 0, id: "call_fs", type: "function", function: { name: "firescan", arguments: JSON.stringify({ request: `Wildfire risk for ${placeName} (${placeId})?` }) } }] }, "tool_calls");
    } else if (!answered && tools.includes("website_check_location_risk")) {
      answer = sse({ role: "assistant", tool_calls: [{ index: 0, id: "call_check", type: "function", function: { name: "website_check_location_risk", arguments: JSON.stringify({ location: placeId }) } }] }, "tool_calls");
    } else {
      answer = sse({ role: "assistant", content: tools.includes("firescan") ? finalText : `FireScan answered for ${placeName}.` }, "stop");
    }
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: answer });
  });
  return calls;
}

test("ResilienceMesh: when the model skips ShelterFind after a risk signal, the visitor can ask ShelterFind directly", async () => {
  const context = await env.browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.addInitScript(([router, model]) => {
    const profile = { id: "test", name: "Test router", key: "test-key-not-real", model, router, runner: false, updatedAt: new Date().toISOString() };
    localStorage.setItem("nsweb-byok-profiles-v1", JSON.stringify({ version: 1, selectedId: "test", updatedAt: profile.updatedAt, profiles: [profile] }));
  }, [ROUTER, MODEL]);
  const calls = await skippingModel(context);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error" && !String(message.location()?.url || "").startsWith(new URL(ROUTER).origin)) errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(URLS.resiliencemesh);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  await env.servers.shelterfind.clearLog();
  await env.servers.fireweather.clearLog();

  await choosePlace(page, "demo", "demo-cedar-hollow");
  assert.match(await page.inputValue("#ns-input"), /If there is, find open shelters nearby\./, "the question asks for shelters on a risk signal");
  await page.click("#ns-send");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 15000 });
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#rm-result")?.dataset.phase === "final", null, { timeout: 30000 });
  assert.equal(await page.getAttribute("#rm-result", "data-status"), "RISK_SIGNAL_PRESENT");
  assert.equal(await page.locator(".ns-consent").count(), 1, "the model never asked ShelterFind");
  assert.ok(!calls.some((tools) => tools.includes("website_find_open_shelters")), "ShelterFind's network never ran");
  assert.equal((await env.servers.shelterfind.requests()).filter((r) => r.path.startsWith("/bridge/")).length, 0, "nothing was sent to ShelterFind before the click");

  // With an evacuation signal in force, FireWeather is not part of the answer.
  assert.equal(await page.isVisible("#rm-weather"), false);

  // The shelter card says so and offers to ask ShelterFind directly.
  assert.match(await fullText(page, "#rm-shelter-result"), /The assistant finished without asking ShelterFind/);
  assert.match(await fullText(page, "#rm-shelter-result"), /sent only the place id demo-cedar-hollow/);
  assert.equal(await page.getAttribute('#progress [data-step="shelters"]', "data-state"), "failed");
  await page.click("#ask-shelterfind");
  await page.waitForFunction(() => document.querySelector("#rm-shelter-result")?.dataset.outcome === "RESULTS", null, { timeout: 30000 });
  const text = await fullText(page, "#rm-shelter-result");
  assert.match(text, /Oak Grove Community Center \(synthetic\)/);
  assert.match(text, /Nothing was reserved/);
  assert.equal(await page.getAttribute('#progress [data-step="shelters"]', "data-state"), "done");
  assert.equal(await page.innerText("#agent-state-shelterfind"), "Answered");
  assert.match(await page.innerText("#activity-list"), /You asked ResilienceMesh to ask ShelterFind .* directly/);
  assert.match(await page.innerText("#activity-list"), /find_open_shelters returned RESULTS \(3 open shelters\)/);
  // The hold offer follows the shelters, as usual.
  await page.waitForSelector("#rm-hold:not([hidden]) #hold-review-button:not([hidden])");
  const bridge = (await env.servers.shelterfind.requests()).filter((r) => r.path.startsWith("/bridge/"));
  assert.ok(bridge.length > 0 && bridge.every((r) => r.method === "GET" && r.authorization === false && r.cookies.length === 0));
  assert.deepEqual(errors, [], errors.join("\n"));
  await context.close();
});

test("ResilienceMesh: when the model skips FireWeather with no evacuation signal, the visitor can ask FireWeather directly", async () => {
  const context = await env.browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.addInitScript(([router, model]) => {
    const profile = { id: "test", name: "Test router", key: "test-key-not-real", model, router, runner: false, updatedAt: new Date().toISOString() };
    localStorage.setItem("nsweb-byok-profiles-v1", JSON.stringify({ version: 1, selectedId: "test", updatedAt: profile.updatedAt, profiles: [profile] }));
  }, [ROUTER, MODEL]);
  const calls = await skippingModel(context, "Laurel Flats has no identified risk. Done.", ["demo-laurel-flats", "Laurel Flats"]);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error" && !String(message.location()?.url || "").startsWith(new URL(ROUTER).origin)) errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(URLS.resiliencemesh);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  await env.servers.fireweather.clearLog();
  await env.servers.shelterfind.clearLog();

  await choosePlace(page, "demo", "demo-laurel-flats");
  await page.click("#ns-send");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 15000 });
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#rm-result")?.dataset.phase === "final", null, { timeout: 30000 });
  assert.equal(await page.getAttribute("#rm-result", "data-status"), "NO_IDENTIFIED_RISK");
  assert.equal(await page.locator(".ns-consent").count(), 1, "the model never asked FireWeather");
  assert.ok(!calls.some((tools) => tools.includes("website_check_fire_weather")), "FireWeather's network never ran");
  assert.equal((await env.servers.fireweather.requests()).filter((r) => r.path.startsWith("/bridge/")).length, 0, "nothing was sent to FireWeather before the click");

  // The fire-weather card says so and offers to ask FireWeather directly.
  assert.match(await fullText(page, "#rm-weather-result"), /The assistant finished without asking FireWeather/);
  assert.match(await fullText(page, "#rm-weather-result"), /sent only the place id demo-laurel-flats/);
  assert.equal(await page.getAttribute('#progress [data-step="weather"]', "data-state"), "failed");
  await page.click("#ask-fireweather");
  await page.waitForFunction(() => document.querySelector("#rm-weather-result")?.dataset.status === "RISK_SIGNAL_PRESENT", null, { timeout: 30000 });
  assert.match(await fullText(page, "#rm-weather-result"), /Red Flag Warning/);
  assert.match(await fullText(page, "#rm-weather-result"), /not a fire or an evacuation order/);
  assert.equal(await page.getAttribute('#progress [data-step="weather"]', "data-state"), "done");
  assert.equal(await page.innerText("#agent-state-fireweather"), "Answered");
  assert.match(await page.innerText("#activity-list"), /You asked ResilienceMesh to ask FireWeather .* directly/);
  // The calm bar gains the fire-weather line; the evacuation status is unchanged.
  assert.equal(await page.getAttribute("#risk-bar", "data-status"), "NO_IDENTIFIED_RISK");
  assert.match(await page.innerText("#risk-bar-weather"), /Fire weather: Red Flag Warning until/);
  assert.equal(await page.innerText("#risk-bar-stage"), "Fire weather alert in force");
  // ShelterFind is never contacted without a risk signal.
  assert.equal((await env.servers.shelterfind.requests()).filter((r) => r.path.startsWith("/bridge/")).length, 0);
  assert.deepEqual(errors, [], errors.join("\n"));
  await context.close();
});

test("ShelterFind with an AI model: the verified card sits under the visitor's question, not above it", async () => {
  const context = await env.browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.addInitScript(([router, model]) => {
    const profile = { id: "test", name: "Test router", key: "test-key-not-real", model, router, runner: false, updatedAt: new Date().toISOString() };
    localStorage.setItem("nsweb-byok-profiles-v1", JSON.stringify({ version: 1, selectedId: "test", updatedAt: profile.updatedAt, profiles: [profile] }));
  }, [ROUTER, MODEL]);
  await skippingModel(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(URLS.shelterfind);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  await page.click('#quick-actions [data-place-id="demo-cedar-hollow"]');
  await page.waitForFunction(() => document.querySelector("#ns-msgs #result")?.dataset.outcome === "RESULTS", null, { timeout: 30000 });
  const order = await page.evaluate(() => {
    const question = [...document.querySelectorAll("#ns-msgs .ns-msg.user")].pop();
    const card = document.querySelector("#result-card");
    return Boolean(question && question.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  assert.equal(order, true, "the card follows the question");
  assert.deepEqual(errors, []);
  await context.close();
});

test("ResilienceMesh with an AI model: CRUSE is off, and a reply in UI markup is shown as a plain note, raw text kept", async () => {
  const context = await env.browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.addInitScript(([router, model]) => {
    const profile = { id: "test", name: "Test router", key: "test-key-not-real", model, router, runner: false, updatedAt: new Date().toISOString() };
    localStorage.setItem("nsweb-byok-profiles-v1", JSON.stringify({ version: 1, selectedId: "test", updatedAt: profile.updatedAt, profiles: [profile] }));
  }, [ROUTER, MODEL]);
  // The markup an owner's real model sent (ADR-028), shortened.
  const markup = `Cedar Hollow has a risk signal.\n\n<cruse-ui version="1" components="[{'id': 'risk-status', 'type': 'info', 'fields': {'Status': 'RISK_SIGNAL_PRESENT'}}]">`;
  const calls = await skippingModel(context, markup);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(URLS.resiliencemesh);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  await choosePlace(page, "demo", "demo-cedar-hollow");
  await page.click("#ns-send");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 15000 });
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  const reply = page.locator("#ns-msgs .ns-msg.bot.markup-tidied");
  await reply.waitFor({ timeout: 30000 });
  assert.ok(calls.length > 0 && calls.every((tools) => !tools.includes("render_cruse")), "no agent is offered render_cruse");
  const shown = await reply.evaluate((bubble) => [...bubble.children].filter((child) => child.tagName === "P").map((child) => child.textContent));
  assert.deepEqual(shown, ["Cedar Hollow has a risk signal.", "The assistant also sent a layout this page does not draw. The verified results are in the cards above."]);
  assert.equal(await reply.locator("details.mock-raw").getAttribute("open"), null, "the raw reply is folded away");
  assert.match(await reply.locator("details.mock-raw pre").textContent(), /<cruse-ui version="1"/);
  assert.equal(await page.getAttribute("#rm-result", "data-status"), "RISK_SIGNAL_PRESENT");
  assert.deepEqual(errors, [], errors.join("\n"));
  await context.close();
});
