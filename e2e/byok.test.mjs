// Spec section 6 interoperability checks with a visitor's own key (docs/16 F5):
// - "When a user key is active, show that the second site never receives it and cannot
//   change the caller's router."
// - "Stop ... an over-budget request ... with visible errors."
// The visitor's router is a fake OpenAI-compatible endpoint answered by Playwright, so no
// test reaches a real model provider. Run: npm run test:e2e
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URLS, startAll } from "./harness.mjs";

const ROUTER = "http://127.0.0.1:8099/v1";
const KEY = "test-visitor-key-5f2c9"; // fake; not shaped like a real provider key
const MODEL = "test/caller-model";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

/**
 * One streamed chat-completions answer, in the server-sent-events form the runtime reads.
 *
 * :param delta: The delta (content or tool_calls).
 * :param finish: The finish reason.
 * :return: The response body.
 */
function sse(delta, finish) {
  const chunk = { model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] };
  return `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
}

/**
 * Answer the visitor's router. The coordinator (it has the "firescan" tool) asks FireScan
 * `askTimes` times, one call per model turn; FireScan's own assistant answers in text.
 *
 * :param context: The browser context.
 * :param askTimes: How many times the coordinator asks FireScan in one query.
 * :return: The list of {authorization, model, tools, system} seen by the router.
 */
async function fakeRouter(context, askTimes) {
  const seen = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
  await context.route(`${new URL(ROUTER).origin}/**`, async (route) => {
    const request = route.request();
    // The runtime also looks for an agent-manifest.json at the router's origin; there is none.
    if (!request.url().startsWith(`${ROUTER}/`)) return route.fulfill({ status: 404, headers: cors, body: "" });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() !== "POST") return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ data: [{ id: MODEL }] }) });
    const body = request.postDataJSON() || {};
    const tools = (body.tools || []).map((tool) => tool.function?.name);
    const system = (body.messages || []).find((message) => message.role === "system")?.content || "";
    seen.push({ authorization: request.headers().authorization || "", model: body.model, tools, system: String(system) });
    const asked = (body.messages || []).filter((message) => message.role === "tool").length;
    let answer;
    if (tools.includes("firescan") && asked < askTimes) {
      const call = { index: 0, id: `call_${asked + 1}`, type: "function", function: { name: "firescan", arguments: JSON.stringify({ request: "Is there a wildfire risk near demo-cedar-hollow?" }) } };
      answer = sse({ role: "assistant", tool_calls: [call] }, "tool_calls");
    } else {
      answer = sse({ role: "assistant", content: tools.includes("firescan") ? "Coordinator done." : "FireScan answered from its own assistant." }, "stop");
    }
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: answer });
  });
  return seen;
}

/**
 * Open ResilienceMesh with a saved, selected key profile for the fake router.
 *
 * :return: {page, context, errors}.
 */
async function openWithKey() {
  const context = await env.browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.addInitScript(([router, key, model]) => {
    const profile = { id: "test", name: "Test router", key, model, router, runner: false, updatedAt: new Date().toISOString() };
    localStorage.setItem("nsweb-byok-profiles-v1", JSON.stringify({ version: 1, selectedId: "test", updatedAt: profile.updatedAt, profiles: [profile] }));
  }, [ROUTER, KEY, MODEL]);
  const page = await context.newPage();
  const errors = [];
  // The expected 404 for the fake router's manifest probe is not an error of the page.
  page.on("console", (message) => {
    if (message.type() === "error" && !String(message.location()?.url || "").startsWith(new URL(ROUTER).origin)) errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("requestfailed", (request) => errors.push(`request failed: ${request.url()}`));
  return { page, context, errors };
}

/**
 * Send a chat message on ResilienceMesh and allow the consent card.
 *
 * :param page: The page.
 * :param text: The message.
 * :param always: Choose "Always allow" instead of "Allow".
 */
async function askAndAllow(page, text, always = false) {
  await page.fill("#ns-input", text);
  await page.click("#ns-send");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 15000 });
  await card.getByRole("button", { name: always ? "Always allow" : "Allow", exact: true }).click();
}

test("BYOK: the visitor's key goes only to the visitor's router; FireScan never receives it and runs on the caller's router and model", async () => {
  const { page, context, errors } = await openWithKey();
  const seen = await fakeRouter(context, 1);
  await env.servers.firescan.clearLog();
  await page.goto(URLS.resiliencemesh);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  assert.doesNotMatch(await page.innerText("#agent-app"), /MOCK LLM/, "the visitor's router is in use, not the mock");
  await askAndAllow(page, "Is there a wildfire risk near Cedar Hollow?");
  await page.waitForFunction(() => /Coordinator done\./.test(document.querySelector("#ns-msgs")?.textContent || ""), null, { timeout: 30000 });

  assert.ok(seen.some((call) => call.tools.includes("firescan")), "the coordinator called the router");
  assert.ok(seen.some((call) => /FireScan website/.test(call.system)), "FireScan's network ran in this browser");
  for (const call of seen) {
    assert.equal(call.authorization, `Bearer ${KEY}`, "every model call uses the visitor's key, on the visitor's router");
    assert.equal(call.model, MODEL, "FireScan's manifest cannot change the caller's model");
  }
  const toFireScan = await env.servers.firescan.requests();
  assert.ok(toFireScan.length > 0, "FireScan's files were read");
  for (const request of toFireScan) {
    assert.equal(request.authorization, false, `${request.path}: no Authorization header reaches FireScan`);
    assert.deepEqual(request.cookies, [], `${request.path}: no cookies reach FireScan`);
    assert.ok(!request.path.includes(KEY), `${request.path}: the key is not in a URL`);
  }
  assert.deepEqual(errors, [], errors.join("\n"));
  await context.close();
});

test("budget: a second call to FireScan in one query is stopped, and the stop is shown in the activity feed", async () => {
  const { page, context } = await openWithKey();
  const seen = await fakeRouter(context, 2);
  await page.goto(URLS.resiliencemesh);
  await page.waitForSelector(".ns-input", { timeout: 15000 });
  await askAndAllow(page, "Is there a wildfire risk near Cedar Hollow? Ask twice.", true);
  await page.waitForFunction(() => /Coordinator done\./.test(document.querySelector("#ns-msgs")?.textContent || ""), null, { timeout: 30000 });
  const feed = await page.locator("#activity-list").innerText();
  assert.match(feed, /Skipped FireScan: that network was already consulted for this query/);
  const peerRuns = seen.filter((call) => /FireScan website/.test(call.system)).length;
  assert.equal(peerRuns, 1, "FireScan's network ran once; the over-budget call never started");
  await context.close();
});
