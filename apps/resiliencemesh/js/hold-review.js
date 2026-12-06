// The simulated shelter hold, as ResilienceMesh proposes and runs it (ADR-024). Pure logic
// plus one runner; no DOM, so Node tests drive it.
//
// Order: the page shows an Action Review built from proposal() (destination, action,
// arguments, request ID, SIMULATED). Only the visitor's Approve runs it. The request goes
// through the official runtime's action bridge (ActionBridgeClient, protocol
// nsdeploy-actions-v1) to ShelterFind's own window, where the visitor confirms or cancels.
// The receipt is accepted only when it validates against the DemoHoldReceipt contract and
// echoes the reviewed request ID, shelter and spaces. An outcome the page cannot know is
// UNKNOWN, and it is never repeated automatically.
import { validateData } from "../runtime/actions.js";
import { DEMO_HOLD_RECEIPT_SCHEMA } from "./contracts/demo-hold-receipt.schema.js";

export const MAX_SPACES = 6;

/**
 * What the page says for each way the hold can end.
 */
export const HOLD_STATE_TEXT = {
  HELD: "ShelterFind placed a simulated hold. Nothing real is reserved.",
  ALREADY_HELD: "ShelterFind already had this request; it returned the same simulated hold and changed nothing.",
  DECLINED: "You cancelled in ShelterFind's window. Nothing was held.",
  REFUSED: "ShelterFind refused the hold under its rules. Nothing was held.",
  REJECTED: "You rejected the hold. Nothing was sent to ShelterFind.",
  NOT_STARTED: "The hold did not start, so nothing was held.",
  UNKNOWN: "The outcome is unknown: ShelterFind's window closed or stopped answering after the request was sent. ResilienceMesh will not repeat it on its own. Check ShelterFind's Simulated holds before trying again.",
  MALFORMED: "ShelterFind's answer did not match the DemoHoldReceipt contract, so the outcome is unknown.",
};

/**
 * Choose the shelter to offer a simulated hold at: the nearest open shelter whose
 * published capacity is known, current and has room. Unknown or stale capacity is never
 * offered as room.
 *
 * :param result: A validated ShelterResult.
 * :return: The shelter entry, or null.
 */
export function recommendHold(result) {
  if (!result || result.outcome !== "RESULTS") return null;
  return result.shelters.find((shelter) => /^open$/i.test(shelter.publishedStatus)
    && shelter.capacity?.state === "KNOWN"
    && Number.isInteger(shelter.capacity.published)
    && Number.isInteger(shelter.capacity.population)
    && shelter.capacity.published - shelter.capacity.population > 0) || null;
}

/**
 * A new request id for one reviewed proposal.
 *
 * :param random: A function filling a Uint8Array (crypto.getRandomValues).
 * :return: The id, such as rm-hold-3f9a0c1d2e4b.
 */
export function newRequestId(random = (bytes) => globalThis.crypto.getRandomValues(bytes)) {
  const bytes = random(new Uint8Array(6));
  return `rm-hold-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The proposal the Action Review shows and the Approve button runs, unchanged.
 *
 * :param peer: ShelterFind's identity from config.
 * :param shelter: The shelter entry.
 * :param spaces: 1 to 6.
 * :param requestId: The request id.
 * :return: The frozen proposal.
 */
export function proposal(peer, shelter, spaces, requestId) {
  const count = Math.min(MAX_SPACES, Math.max(1, Math.trunc(Number(spaces)) || 1));
  return Object.freeze({
    requestId,
    destination: peer.origin,
    destinationLabel: peer.label,
    bridgeUrl: `${peer.origin}${peer.bridgePath}`,
    action: peer.holdActionName,
    effect: "irreversible",
    simulated: true,
    shelterName: shelter.name,
    args: Object.freeze({ shelterId: shelter.shelterId, spaces: count }),
  });
}

/**
 * Turn a bridge error into how the hold ended.
 *
 * :param error: The error.
 * :return: "UNKNOWN" when the request may have reached ShelterFind, else "NOT_STARTED".
 */
export function classifyError(error) {
  const message = String(error?.message || error || "");
  return /outcome unknown|^Invalid result/i.test(message) ? "UNKNOWN" : "NOT_STARTED";
}

/**
 * Check ShelterFind's answer against the contract and against the reviewed proposal.
 *
 * :param value: The bridge's returned value.
 * :param reviewed: The proposal.
 * :return: {state, receipt} with state HELD, ALREADY_HELD, DECLINED, REFUSED or MALFORMED.
 */
export function interpretReceipt(value, reviewed) {
  try {
    validateData(DEMO_HOLD_RECEIPT_SCHEMA, value, "receipt");
  } catch {
    return { state: "MALFORMED", receipt: null };
  }
  const bound = value.requestId === reviewed.requestId && value.shelterId === reviewed.args.shelterId && value.simulated === true
    && (value.outcome === "ALREADY_HELD" || value.spaces === reviewed.args.spaces);
  if (!bound) return { state: "MALFORMED", receipt: null };
  if ((value.outcome === "HELD" || value.outcome === "ALREADY_HELD") && (!value.ok || !value.holdId)) return { state: "MALFORMED", receipt: null };
  return { state: value.outcome, receipt: value };
}

/**
 * Run an approved proposal through the runtime's action bridge, in ShelterFind's window.
 *
 * :param reviewed: The proposal the visitor approved.
 * :param Client: The runtime's ActionBridgeClient class.
 * :return: A promise of {state, receipt, error}.
 */
export async function runHold(reviewed, Client) {
  const client = new Client(reviewed.bridgeUrl, reviewed.destinationLabel);
  let sent = false;
  try {
    // connect(true) opens ShelterFind's window through the page's window prompt, still
    // inside the Approve click, so the browser does not block it.
    await client.connect(true);
    sent = true;
    const value = await client.request("execute", { name: reviewed.action, args: { ...reviewed.args }, requestId: reviewed.requestId });
    return interpretReceipt(value, reviewed);
  } catch (error) {
    return { state: sent ? classifyError(error) : "NOT_STARTED", receipt: null, error: String(error?.message || error) };
  } finally {
    client.dispose();
  }
}
