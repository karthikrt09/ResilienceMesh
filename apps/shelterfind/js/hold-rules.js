// ShelterFind's rules for SIMULATED shelter holds (ADR-024). Pure functions: no DOM, no
// storage, no clock unless given. The state they change lives in this browser's
// ShelterFind storage (hold-store.js); no shelter is told and no real space is reserved.
//
// Rules:
// - Only an open shelter on a fresh list with a known, current published capacity can be
//   held, and only when the spaces asked for fit what is left after its published
//   population and the holds already made in this browser. Unknown or stale capacity is
//   never treated as room.
// - One request id places at most one hold: asking again with the same id returns the same
//   hold as ALREADY_HELD and changes nothing (idempotent, no double count).
// - One simulated hold per shelter per browser: a new request for a held shelter is
//   REFUSED with HOLD_EXISTS.
// - Every change and every refusal is written to the audit list.
import { FEED_STALE_AFTER_MINUTES, SCENARIO_TIME, SHELTER_FEEDS } from "./fixtures.js";
import { ageOf, capacityOf } from "./shelter-engine.js";

export const HOLD_SCHEMA_ID = "shelterfind.DemoHoldReceipt/v1";
export const MAX_SPACES = 6;
export const MAX_AUDIT = 50;
export const HOLD_DISCLAIMER = "SIMULATED hold for demonstration only. No real shelter space is reserved and no shelter is told. It is kept only in this browser. Confirm with your county's official shelter list or call 211; in immediate danger, call 911.";

export const HOLD_REASON_TEXT = {
  SHELTER_NOT_FOUND: "No shelter with that id is on any list ShelterFind knows.",
  NOT_OPEN: "The shelter's published status is not Open.",
  SOURCE_STALE: "The shelter list is out of date, so ShelterFind will not hold space there.",
  CAPACITY_NOT_KNOWN: "The shelter publishes no current capacity, so ShelterFind cannot tell whether there is room. Call ahead.",
  NOT_ENOUGH_SPACE: "The published capacity has fewer spaces left than were asked for.",
  HOLD_EXISTS: "This browser already has a simulated hold at this shelter.",
  VISITOR_CANCELLED: "You cancelled in ShelterFind's window. Nothing was held.",
};

/**
 * An empty hold state.
 *
 * :return: {holds, audit, counter}.
 */
export function emptyState() {
  return { holds: [], audit: [], counter: 0 };
}

/**
 * Every shelter id ShelterFind lists, for the action's input enum.
 *
 * :return: The ids.
 */
export function allShelterIds() {
  return SHELTER_FEEDS.flatMap((feed) => feed.shelters.map((record) => record.shelterId));
}

/**
 * Find a shelter and its feed.
 *
 * :param shelterId: The id.
 * :return: {record, feed} or null.
 */
function findRecord(shelterId) {
  for (const feed of SHELTER_FEEDS) {
    const record = feed.shelters.find((candidate) => candidate.shelterId === shelterId);
    if (record) return { record, feed };
  }
  return null;
}

/**
 * Spaces this browser holds at a shelter.
 *
 * :param state: The hold state.
 * :param shelterId: The id.
 * :return: The count.
 */
export function heldAt(state, shelterId) {
  return state.holds.filter((hold) => hold.shelterId === shelterId).reduce((sum, hold) => sum + hold.spaces, 0);
}

/**
 * Check a request against the rules, without changing anything.
 *
 * :param state: The hold state.
 * :param request: {shelterId, spaces}.
 * :param now: The reference clock (default the fixture scenario time).
 * :return: {reason} when refused, else {record, capacity: {published, population, heldInThisBrowser, remainingBefore, asOf}}.
 */
export function checkHold(state, request, now = SCENARIO_TIME) {
  const found = findRecord(request.shelterId);
  if (!found) return { reason: "SHELTER_NOT_FOUND" };
  const { record, feed } = found;
  if (String(record.status).toLowerCase() !== "open") return { reason: "NOT_OPEN", record };
  if (ageOf(feed.updatedAt, now, FEED_STALE_AFTER_MINUTES) !== "fresh") return { reason: "SOURCE_STALE", record };
  const capacity = capacityOf(record, now);
  if (capacity.state !== "KNOWN" || !Number.isInteger(capacity.population)) return { reason: "CAPACITY_NOT_KNOWN", record };
  const held = heldAt(state, record.shelterId);
  if (held > 0) return { reason: "HOLD_EXISTS", record };
  const remainingBefore = Math.max(0, capacity.published - capacity.population - held);
  if (request.spaces > remainingBefore) return { reason: "NOT_ENOUGH_SPACE", record };
  return {
    record,
    capacity: { published: capacity.published, population: capacity.population, heldInThisBrowser: held, remainingBefore, asOf: capacity.asOf },
  };
}

/**
 * The receipt fields every outcome shares.
 *
 * :param request: {shelterId, spaces}.
 * :param context: {requestId, callerOrigin, at}.
 * :return: The common fields.
 */
function baseReceipt(request, context) {
  const receipt = {
    schema: HOLD_SCHEMA_ID,
    ok: false,
    outcome: "REFUSED",
    simulated: true,
    requestId: String(context.requestId || "").slice(0, 200),
    shelterId: String(request.shelterId || "").slice(0, 80),
    spaces: request.spaces,
    mode: "fixture",
    scenarioTime: SCENARIO_TIME,
    disclaimer: HOLD_DISCLAIMER,
    generatedAt: context.at,
  };
  if (context.callerOrigin) receipt.callerOrigin = String(context.callerOrigin).slice(0, 200);
  return receipt;
}

/**
 * Add an audit entry, keeping the newest MAX_AUDIT.
 *
 * :param state: The hold state (copied, not changed).
 * :param entry: {at, event, ...}.
 * :return: The new state.
 */
export function withAudit(state, entry) {
  return { ...state, audit: [entry, ...state.audit].slice(0, MAX_AUDIT) };
}

/**
 * The receipt for a request id that was already placed, if any.
 *
 * :param state: The hold state.
 * :param request: {shelterId, spaces}.
 * :param context: {requestId, callerOrigin, at}.
 * :return: An ALREADY_HELD receipt, or null.
 */
export function existingReceipt(state, request, context) {
  const hold = state.holds.find((candidate) => candidate.requestId === context.requestId);
  if (!hold) return null;
  return {
    ...baseReceipt({ shelterId: hold.shelterId, spaces: hold.spaces }, context),
    ok: true,
    outcome: "ALREADY_HELD",
    holdId: hold.holdId,
    shelterName: hold.shelterName,
    heldAt: hold.heldAt,
    note: "This request was already placed. The same simulated hold is returned; nothing changed again.",
  };
}

/**
 * Place a simulated hold, or say why not. Returns the new state; never changes the old.
 *
 * :param state: The hold state.
 * :param request: {shelterId, spaces}.
 * :param context: {requestId, callerOrigin, at, now}.
 * :return: {state, receipt}.
 */
export function placeHold(state, request, context) {
  const duplicate = existingReceipt(state, request, context);
  if (duplicate) {
    return { state: withAudit(state, { at: context.at, event: "DUPLICATE_IGNORED", holdId: duplicate.holdId, shelterId: duplicate.shelterId, requestId: duplicate.requestId, callerOrigin: duplicate.callerOrigin || "" }), receipt: duplicate };
  }
  const check = checkHold(state, request, context.now);
  const receipt = baseReceipt(request, context);
  if (check.record) receipt.shelterName = check.record.name;
  if (check.reason) {
    receipt.reason = check.reason;
    receipt.note = HOLD_REASON_TEXT[check.reason];
    return { state: withAudit(state, { at: context.at, event: "REFUSED", reason: check.reason, shelterId: receipt.shelterId, requestId: receipt.requestId, callerOrigin: receipt.callerOrigin || "" }), receipt };
  }
  const counter = state.counter + 1;
  const hold = {
    holdId: `DEMO-HOLD-${String(counter).padStart(4, "0")}`,
    requestId: receipt.requestId,
    shelterId: check.record.shelterId,
    shelterName: check.record.name,
    spaces: request.spaces,
    callerOrigin: receipt.callerOrigin || "",
    heldAt: context.at,
  };
  const next = withAudit({ ...state, counter, holds: [...state.holds, hold] }, { at: context.at, event: "HELD", holdId: hold.holdId, shelterId: hold.shelterId, spaces: hold.spaces, requestId: hold.requestId, callerOrigin: hold.callerOrigin });
  Object.assign(receipt, {
    ok: true,
    outcome: "HELD",
    holdId: hold.holdId,
    heldAt: hold.heldAt,
    capacity: {
      published: check.capacity.published,
      population: check.capacity.population,
      heldInThisBrowser: check.capacity.heldInThisBrowser + hold.spaces,
      remainingAfter: check.capacity.remainingBefore - hold.spaces,
      asOf: check.capacity.asOf,
    },
    note: "Simulated hold placed in this browser only. No real space is reserved and the shelter is not told.",
  });
  return { state: next, receipt };
}

/**
 * Record that the visitor cancelled in ShelterFind's window.
 *
 * :param state: The hold state.
 * :param request: {shelterId, spaces}.
 * :param context: {requestId, callerOrigin, at}.
 * :return: {state, receipt}.
 */
export function declineHold(state, request, context) {
  const receipt = { ...baseReceipt(request, context), outcome: "DECLINED", reason: "VISITOR_CANCELLED", note: HOLD_REASON_TEXT.VISITOR_CANCELLED };
  const found = findRecord(request.shelterId);
  if (found) receipt.shelterName = found.record.name;
  return { state: withAudit(state, { at: context.at, event: "DECLINED", shelterId: receipt.shelterId, requestId: receipt.requestId, callerOrigin: receipt.callerOrigin || "" }), receipt };
}

/**
 * Release every simulated hold (the page's Reset button). The audit keeps a reset entry.
 *
 * :param state: The hold state.
 * :param at: The time.
 * :return: The new state.
 */
export function resetHolds(state, at) {
  return withAudit({ ...state, holds: [] }, { at, event: "RESET", released: state.holds.length });
}

/**
 * Read a stored state defensively: anything malformed becomes an empty state.
 *
 * :param value: The parsed stored value.
 * :return: A valid state.
 */
export function sanitizeState(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.holds) || !Array.isArray(value.audit) || !Number.isInteger(value.counter)) return emptyState();
  const ids = new Set(allShelterIds());
  const holds = value.holds.filter((hold) => hold && typeof hold.holdId === "string" && typeof hold.requestId === "string" && ids.has(hold.shelterId)
    && Number.isInteger(hold.spaces) && hold.spaces >= 1 && hold.spaces <= MAX_SPACES);
  const audit = value.audit.filter((entry) => entry && typeof entry.event === "string" && typeof entry.at === "string").slice(0, MAX_AUDIT);
  return { holds, audit, counter: Math.max(value.counter, 0) };
}
