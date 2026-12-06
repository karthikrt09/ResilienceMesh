// Phase 4 (ADR-024): ShelterFind's simulated hold and ResilienceMesh's Action Review logic.
// Happy paths, refusals, idempotency, the receipt contract, and how ResilienceMesh binds a
// receipt to the reviewed proposal. No browser, no network.
// Run: npm run test:unit
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { ROOT } from "./support/site-kit.mjs";

const sf = (rel) => import(pathToFileURL(path.join(ROOT, "apps/shelterfind", rel)).href);
const rm = (rel) => import(pathToFileURL(path.join(ROOT, "apps/resiliencemesh", rel)).href);
const rules = await sf("js/hold-rules.js");
const { HoldStore, STORAGE_KEY } = await sf("js/hold-store.js");
const { HoldWindow, RESILIENCEMESH_ORIGIN } = await sf("bridge/hold-window.js");
const { DEMO_HOLD_RECEIPT_SCHEMA } = await sf("js/contracts/demo-hold-receipt.schema.js");
const { validateData, checkSchema, ActionRegistry } = await sf("runtime/actions.js");
const review = await rm("js/hold-review.js");
const { SHELTERFIND } = await rm("js/config.js");
const engine = await sf("js/shelter-engine.js");

const AT = "2026-08-15T18:01:00Z";
const CALL = { requestId: "rm-hold-aaaaaaaaaaaa", callerOrigin: RESILIENCEMESH_ORIGIN, at: AT };

/**
 * A minimal Web Storage stand-in.
 */
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
}

test("contract: DemoHoldReceipt uses the runtime's schema subset and matches contracts/", async () => {
  assert.doesNotThrow(() => checkSchema(DEMO_HOLD_RECEIPT_SCHEMA));
  assert.deepEqual(DEMO_HOLD_RECEIPT_SCHEMA, JSON.parse(await readFile(path.join(ROOT, "contracts/demo-hold-receipt.schema.json"), "utf8")));
  const { receipt } = rules.placeHold(rules.emptyState(), { shelterId: "SF-VEN-01", spaces: 1 }, CALL);
  assert.throws(() => validateData(DEMO_HOLD_RECEIPT_SCHEMA, { ...receipt, simulated: false }, "receipt"), /Invalid receipt.simulated/);
  assert.throws(() => validateData(DEMO_HOLD_RECEIPT_SCHEMA, { ...receipt, reservationId: "X" }, "receipt"), /Unexpected/);
});

test("hold: an open shelter with known capacity is held, simulated, and counted", () => {
  const { state, receipt } = rules.placeHold(rules.emptyState(), { shelterId: "SF-VEN-01", spaces: 2 }, CALL);
  validateData(DEMO_HOLD_RECEIPT_SCHEMA, receipt, "receipt");
  assert.equal(receipt.outcome, "HELD");
  assert.equal(receipt.ok, true);
  assert.equal(receipt.simulated, true);
  assert.equal(receipt.holdId, "DEMO-HOLD-0001");
  assert.equal(receipt.requestId, CALL.requestId);
  // Oak Grove publishes 250 with 112 in use: 138 free, 136 after holding 2.
  assert.deepEqual(receipt.capacity, { published: 250, population: 112, heldInThisBrowser: 2, remainingAfter: 136, asOf: receipt.capacity.asOf });
  assert.equal(state.holds.length, 1);
  assert.equal(state.audit[0].event, "HELD");
  assert.match(receipt.disclaimer, /SIMULATED/);
});

test("hold: the same request id twice changes nothing the second time (idempotent)", () => {
  const first = rules.placeHold(rules.emptyState(), { shelterId: "SF-VEN-01", spaces: 1 }, CALL);
  const again = rules.placeHold(first.state, { shelterId: "SF-VEN-01", spaces: 1 }, CALL);
  validateData(DEMO_HOLD_RECEIPT_SCHEMA, again.receipt, "receipt");
  assert.equal(again.receipt.outcome, "ALREADY_HELD");
  assert.equal(again.receipt.holdId, first.receipt.holdId);
  assert.deepEqual(again.state.holds, first.state.holds, "No second hold, no double count.");
  assert.equal(again.state.counter, first.state.counter);
  assert.equal(again.state.audit[0].event, "DUPLICATE_IGNORED");
});

test("hold: a new request for a shelter already held is refused (HOLD_EXISTS)", () => {
  const first = rules.placeHold(rules.emptyState(), { shelterId: "SF-VEN-01", spaces: 1 }, CALL);
  const second = rules.placeHold(first.state, { shelterId: "SF-VEN-01", spaces: 1 }, { ...CALL, requestId: "rm-hold-bbbbbbbbbbbb" });
  assert.equal(second.receipt.outcome, "REFUSED");
  assert.equal(second.receipt.reason, "HOLD_EXISTS");
  assert.equal(second.state.holds.length, 1);
});

test("hold: unknown, stale, closed, missing and too-large requests are refused and change nothing", () => {
  const cases = [
    [{ shelterId: "SF-VEN-02", spaces: 1 }, "CAPACITY_NOT_KNOWN"], // no capacity published
    [{ shelterId: "SF-VEN-03", spaces: 1 }, "CAPACITY_NOT_KNOWN"], // capacity STALE
    [{ shelterId: "SF-VEN-04", spaces: 1 }, "NOT_OPEN"],
    [{ shelterId: "SF-BUT-01", spaces: 1 }, "SOURCE_STALE"],
    [{ shelterId: "SF-NOPE-99", spaces: 1 }, "SHELTER_NOT_FOUND"],
  ];
  for (const [request, reason] of cases) {
    const { state, receipt } = rules.placeHold(rules.emptyState(), request, CALL);
    validateData(DEMO_HOLD_RECEIPT_SCHEMA, receipt, "receipt");
    assert.equal(receipt.outcome, "REFUSED", request.shelterId);
    assert.equal(receipt.reason, reason, request.shelterId);
    assert.equal(receipt.ok, false);
    assert.equal(state.holds.length, 0);
    assert.equal(state.audit[0].event, "REFUSED");
  }
  // Not enough room: a full shelter state built from the rules' own arithmetic.
  const full = rules.checkHold(rules.emptyState(), { shelterId: "SF-VEN-01", spaces: 139 });
  assert.equal(full.reason, "NOT_ENOUGH_SPACE");
});

test("hold: a cancel in the window is DECLINED and only audited; reset releases holds", () => {
  const declined = rules.declineHold(rules.emptyState(), { shelterId: "SF-VEN-01", spaces: 1 }, CALL);
  validateData(DEMO_HOLD_RECEIPT_SCHEMA, declined.receipt, "receipt");
  assert.equal(declined.receipt.outcome, "DECLINED");
  assert.equal(declined.state.holds.length, 0);
  const held = rules.placeHold(declined.state, { shelterId: "SF-VEN-01", spaces: 1 }, CALL);
  const reset = rules.resetHolds(held.state, AT);
  assert.equal(reset.holds.length, 0);
  assert.equal(reset.audit[0].event, "RESET");
  assert.equal(reset.audit[0].released, 1);
});

test("store: persists to storage, survives malformed data, and the page result shows demoHold", async () => {
  const storage = new MemoryStorage();
  const store = new HoldStore(storage, () => AT);
  assert.equal(store.place({ shelterId: "SF-VEN-01", spaces: 1 }, CALL).outcome, "HELD");
  assert.equal(new HoldStore(storage).read().holds.length, 1, "A second store (another window) sees the hold.");
  storage.setItem(STORAGE_KEY, "{not json");
  assert.deepEqual(new HoldStore(storage).read(), rules.emptyState());
  storage.setItem(STORAGE_KEY, JSON.stringify({ holds: [{ holdId: "X", requestId: "r", shelterId: "EVIL", spaces: 1 }], audit: [], counter: 1 }));
  assert.equal(new HoldStore(storage).read().holds.length, 0, "Unknown shelters are dropped.");

  const { ShelterFindPage } = await sf("js/shelterfind-app.js");
  const page = new ShelterFindPage();
  page.holdStore = new HoldStore(new MemoryStorage(), () => AT);
  page.holdStore.place({ shelterId: "SF-VEN-01", spaces: 3 }, CALL);
  const result = page.findOpenShelters("demo-cedar-hollow");
  const { SHELTER_RESULT_SCHEMA } = await sf("js/contracts/shelter-result.schema.js");
  validateData(SHELTER_RESULT_SCHEMA, result, "result");
  assert.deepEqual(result.shelters.find((s) => s.shelterId === "SF-VEN-01").demoHold, { heldSpaces: 3, simulated: true });
  assert.equal(result.shelters.find((s) => s.shelterId === "SF-VEN-02").demoHold, undefined);
});

test("bridge: hold_demo_space is irreversible, confirmed in ShelterFind's window, and only for ResilienceMesh", () => {
  const definition = HoldWindow.definition();
  assert.equal(definition.effect, "irreversible");
  assert.equal(definition.confirmsInWindow, true);
  assert.equal(definition.availability, "bridge");
  assert.deepEqual(definition.callerOrigins, [SHELTERFIND.origin.replace("shelterfind-demo", "resiliencemesh")]);
  assert.ok(!definition.callerOrigins.includes("*"));
  assert.doesNotThrow(() => checkSchema(definition.inputSchema));
  // No personal details can be passed.
  assert.deepEqual(Object.keys(definition.inputSchema.properties).sort(), ["shelterId", "spaces"]);
  const registry = new ActionRegistry();
  registry.register({ base: "http://localhost:8083", network: "shelterfind" }, definition);
  const ref = "http://localhost:8083/shelterfind#hold_demo_space";
  assert.throws(() => registry.prepare({ kind: "action", action: ref, arguments: { shelterId: "SF-VEN-01", spaces: 7 } }), /Invalid/);
  assert.throws(() => registry.prepare({ kind: "action", action: ref, arguments: { shelterId: "SF-VEN-01", spaces: 1, name: "A" } }), /Unexpected/);
});

test("bridge: a refused or repeated request gets its receipt at once, with no form", () => {
  globalThis.localStorage = new MemoryStorage();
  try {
    const refused = HoldWindow.start({ shelterId: "SF-VEN-02", spaces: 1 }, { requestId: "r-1", callerOrigin: RESILIENCEMESH_ORIGIN });
    assert.equal(refused.outcome, "REFUSED");
    new HoldStore(globalThis.localStorage).place({ shelterId: "SF-VEN-01", spaces: 1 }, { requestId: "r-2", callerOrigin: RESILIENCEMESH_ORIGIN });
    const repeated = HoldWindow.start({ shelterId: "SF-VEN-01", spaces: 1 }, { requestId: "r-2", callerOrigin: RESILIENCEMESH_ORIGIN });
    assert.equal(repeated.outcome, "ALREADY_HELD");
    assert.equal(new HoldStore(globalThis.localStorage).read().holds.length, 1);
  } finally {
    delete globalThis.localStorage;
  }
});

test("review: only a shelter with known, current capacity and room is offered", () => {
  const cedar = engine.findOpenShelters("demo-cedar-hollow");
  assert.equal(review.recommendHold(cedar).shelterId, "SF-VEN-01");
  const noCapacity = { ...cedar, shelters: cedar.shelters.filter((s) => s.shelterId !== "SF-VEN-01") };
  assert.equal(review.recommendHold(noCapacity), null, "UNKNOWN and STALE capacity are never offered as room.");
  assert.equal(review.recommendHold(engine.findOpenShelters("demo-granite-gap")), null);
  assert.equal(review.recommendHold(null), null);
});

test("review: the proposal names destination, action, arguments and request id, frozen", () => {
  const shelter = engine.findOpenShelters("demo-cedar-hollow").shelters.find((s) => s.shelterId === "SF-VEN-01");
  const id = review.newRequestId((bytes) => bytes.fill(171));
  assert.equal(id, "rm-hold-abababababab");
  const p = review.proposal(SHELTERFIND, shelter, "9", id);
  assert.equal(p.destination, SHELTERFIND.origin);
  assert.equal(p.bridgeUrl, `${SHELTERFIND.origin}/bridge/action-bridge.html`);
  assert.equal(p.action, "hold_demo_space");
  assert.equal(p.effect, "irreversible");
  assert.equal(p.simulated, true);
  assert.deepEqual({ ...p.args }, { shelterId: "SF-VEN-01", spaces: 6 }, "Spaces are clamped to 1–6.");
  assert.ok(Object.isFrozen(p) && Object.isFrozen(p.args));
});

test("review: a receipt counts only when it validates and matches the reviewed proposal", () => {
  const shelter = engine.findOpenShelters("demo-cedar-hollow").shelters[0];
  const p = review.proposal(SHELTERFIND, shelter, 1, CALL.requestId);
  const { receipt } = rules.placeHold(rules.emptyState(), { ...p.args }, CALL);
  assert.equal(review.interpretReceipt(receipt, p).state, "HELD");
  assert.equal(review.interpretReceipt({ ...receipt, requestId: "other" }, p).state, "MALFORMED");
  assert.equal(review.interpretReceipt({ ...receipt, spaces: 2 }, p).state, "MALFORMED");
  assert.equal(review.interpretReceipt({ ...receipt, simulated: false }, p).state, "MALFORMED");
  assert.equal(review.interpretReceipt({ ok: true }, p).state, "MALFORMED");
  const declined = rules.declineHold(rules.emptyState(), { ...p.args }, CALL).receipt;
  assert.equal(review.interpretReceipt(declined, p).state, "DECLINED");
});

test("review: a closed window or timeout after sending is UNKNOWN; a failure to connect is NOT_STARTED", async () => {
  assert.equal(review.classifyError(new Error("Action bridge closed; outcome unknown.")), "UNKNOWN");
  assert.equal(review.classifyError(new Error("Action response timed out; outcome unknown. Check the site before retrying.")), "UNKNOWN");
  assert.equal(review.classifyError(new Error("Action is not exposed to this caller.")), "NOT_STARTED");
  const p = review.proposal(SHELTERFIND, engine.findOpenShelters("demo-cedar-hollow").shelters[0], 1, CALL.requestId);
  const calls = [];
  class Blocked {
    constructor(url) { calls.push(url); }
    async connect() { throw new Error("Your browser blocked ShelterFind's window."); }
    dispose() { calls.push("disposed"); }
  }
  assert.equal((await review.runHold(p, Blocked)).state, "NOT_STARTED");
  class Closed {
    async connect() {}
    async request() { throw new Error("Action bridge closed; outcome unknown."); }
    dispose() {}
  }
  assert.equal((await review.runHold(p, Closed)).state, "UNKNOWN");
  const sent = [];
  class Works {
    async connect(popup) { sent.push(["connect", popup]); }
    async request(type, payload) {
      sent.push([type, payload]);
      return rules.placeHold(rules.emptyState(), payload.args, { ...CALL, requestId: payload.requestId }).receipt;
    }
    dispose() {}
  }
  const ended = await review.runHold(p, Works);
  assert.equal(ended.state, "HELD");
  assert.deepEqual(sent[0], ["connect", true], "The write opens ShelterFind's window.");
  assert.deepEqual(sent[1], ["execute", { name: "hold_demo_space", args: { shelterId: "SF-VEN-01", spaces: 1 }, requestId: CALL.requestId }]);
  assert.deepEqual(calls, [`${SHELTERFIND.origin}/bridge/action-bridge.html`, "disposed"]);
});
