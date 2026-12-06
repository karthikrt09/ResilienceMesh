// ResilienceMesh's page script. The form asks the page's own assistant, which asks
// FireScan through the runtime's peer loading after the visitor approves, and then, only
// when FireScan reports a risk signal, ShelterFind (ADR-023). A progress strip under the
// form says what is happening and when the visitor must approve. The result panel shows
// FireScan's structured result and ShelterFind's shelters from their shared read actions,
// with sources and freshness, or ResilienceMesh's own UNKNOWN when there is none.
import { App } from "./rm-app.js";
import { DEMO_PLACES, FIRESCAN, LIVE_PLACES, SHELTERFIND } from "./config.js";
import { RiskObserver, RM_UNKNOWN_REASONS } from "./risk-observer.js";
import { SHELTER_SKIP_REASONS, ShelterObserver } from "./shelter-observer.js";
import { formatShelterTime, renderShelterResult } from "./shelter-view.js";
import { needsApproval, progressSteps } from "./progress.js";
import { renderPending, renderRiskResult, renderUnknown } from "./result-view.js";
import { placeMapInResult, showRiskMap } from "./risk-map.js";
import { renderActivity } from "./activity-log.js";
import { watchMockReplies } from "./chat-tidy.js";
import { PlaceCombobox, parseQuery } from "./place-combobox.js";
import { normalizeText } from "./place-search.js";
import { HOLD_STATE_TEXT, newRequestId, proposal, recommendHold, runHold } from "./hold-review.js";
import { ActionBridgeClient, setActionWindowPrompt } from "../runtime/action-transport.js";

const question = document.querySelector("#question");
const form = document.querySelector("#ask-form");
const progressCard = document.querySelector("#progress-card");
const progressList = document.querySelector("#progress");
const actionNeeded = document.querySelector("#action-needed");
const showRequest = document.querySelector("#show-request");
const resultCard = document.querySelector("#result-card");
const output = document.querySelector("#rm-result");
const mapBox = document.querySelector("#rm-result-map");
const shelterBox = document.querySelector("#rm-shelters");
const shelterOutput = document.querySelector("#rm-shelter-result");
const actionText = document.querySelector("#action-text");
const activity = document.querySelector("#activity-list");
const activityEmpty = document.querySelector("#activity-empty");
const activityCount = document.querySelector("#activity-count");
const kpiConsents = document.querySelector("#kpi-consents");
const kpiStatus = document.querySelector("#kpi-status");
const quickActions = document.querySelector("#quick-actions");
let consentDecisions = 0;

// Links to FireScan come from config, so they follow the address ResilienceMesh calls.
for (const link of document.querySelectorAll("#firescan-link, #network-firescan")) {
  link.href = `${FIRESCAN.origin}/`;
}
for (const link of document.querySelectorAll("#shelterfind-link, #network-shelterfind")) {
  link.href = `${SHELTERFIND.origin}/`;
}

const placeMode = document.querySelector("#place-mode");
const liveNote = document.querySelector("#rm-live-note");
const kpiMode = document.querySelector("#kpi-mode");
const kpiModeLabel = document.querySelector("#kpi-mode-label");
const askButton = document.querySelector("#ask-button");
const input = document.querySelector("#place-input");
const help = document.querySelector("#place-help");

// One search box for every place (ADR-018): "demo" lists the fictional demo places, any
// other text the real California places. Demo Cedar Hollow is filled in at first, so the
// default check stays the deterministic judging path.
const realPlaces = App.page.listAllRealPlaces();
document.querySelector("#place-count").textContent = realPlaces.length.toLocaleString("en-US");
const helpText = help.innerHTML;
const combobox = new PlaceCombobox({
  input,
  list: document.querySelector("#place-options"),
  places: [
    ...DEMO_PLACES.map((place) => ({ id: place.locationId, name: place.name, county: place.county, kind: "demo" })),
    ...realPlaces.map((place) => ({ id: place.locationId, name: place.name, county: place.county, kind: place.kind })),
  ],
  featuredIds: LIVE_PLACES.map((place) => place.locationId),
  onChange: () => showMode(),
});

/**
 * The place the form will ask about: the chosen suggestion, else the place the text names.
 *
 * :return: {locationId, live} or {error} when the text names no single place.
 */
function chosenPlace() {
  if (combobox.selected) return { locationId: combobox.selected.id, live: combobox.selected.kind !== "demo" };
  const text = input.value.trim();
  if (!text) return { error: "Type a place, or type demo for a fictional demo place." };
  const { demo, rest } = parseQuery(text);
  if (demo) {
    const wanted = normalizeText(rest);
    const place = wanted && DEMO_PLACES.find((candidate) => normalizeText(candidate.name).startsWith(wanted));
    return place ? { locationId: place.locationId, live: false } : { error: "Pick one of the demo places from the suggestions." };
  }
  const found = App.page.findRealPlace(text);
  if (found.ok) return { locationId: found.locationId, live: true };
  return { error: found.reason === "LOCATION_AMBIGUOUS" ? "Several places match. Pick one from the suggestions, with its county." : "No California city or community matches. Pick one from the suggestions." };
}

/**
 * The data the chosen place uses: "live" for a real place, else "fixture" (ADR-017).
 *
 * :return: The mode.
 */
function currentMode() {
  const chosen = chosenPlace();
  if (chosen.error) return parseQuery(input.value).demo ? "fixture" : "live";
  return chosen.live ? "live" : "fixture";
}

/**
 * Show the data mode in the KPI tile.
 *
 * :param mode: "fixture" or "live".
 */
function showKpiMode(mode) {
  kpiMode.textContent = mode === "live" ? "LIVE" : "FIXTURE";
  kpiModeLabel.textContent = mode === "live" ? "Data mode · official, live" : "Data mode · synthetic";
}

/**
 * Show which data the selected place uses.
 */
function showMode() {
  const live = currentMode() === "live";
  const unmatched = Boolean(chosenPlace().error);
  placeMode.textContent = unmatched ? (input.value.trim() ? "Pick a place from the list" : "Type a place") : live ? "Live · official data" : "Demo · synthetic";
  placeMode.className = `place-mode place-mode-${unmatched ? "none" : live ? "live" : "fixture"}`;
  help.innerHTML = helpText;
  help.classList.remove("field-error");
  askButton.textContent = live ? "Check live with FireScan" : "Check with FireScan";
  liveNote.hidden = !live;
  showKpiMode(live ? "live" : "fixture");
}

combobox.select("demo-cedar-hollow");
App.page.selectPlace("demo-cedar-hollow");

// Quick actions: one click picks a place and asks, like choosing it and pressing the button.
const QUICK = [
  [DEMO_PLACES[0], "demo"],
  [DEMO_PLACES[1], "demo"],
  [LIVE_PLACES.find((place) => place.locationId === "live-paradise"), "live"],
  [LIVE_PLACES.find((place) => place.locationId === "live-malibu"), "live"],
];
for (const [place, kind] of QUICK) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = `chip chip-${kind}`;
  chip.textContent = `${place.name} · ${kind}`;
  chip.addEventListener("click", () => {
    combobox.select(place.locationId);
    form.requestSubmit();
  });
  quickActions.append(chip);
}

const observer = new RiskObserver(FIRESCAN);
/**
 * FireScan's status this turn, from its validated result, or "" when there is none.
 *
 * :return: The status.
 */
function riskStatus() {
  const outcome = observer.outcome();
  return outcome.kind === "result" ? outcome.result.status : "";
}
const shelters = new ShelterObserver(SHELTERFIND, (state, text) => observer.step(state, text), riskStatus);
let lastFinished = false;

/**
 * Draw the progress strip.
 *
 * :param finished: True when the turn has ended.
 */
function drawProgress(finished) {
  const doc = progressList.ownerDocument;
  progressList.replaceChildren();
  const steps = progressSteps(observer, finished, shelters);
  progressList.style.setProperty("--steps", String(steps.length));
  steps.forEach((step, index) => {
    const item = doc.createElement("li");
    item.className = `step step-${step.state}`;
    item.dataset.step = step.key;
    item.dataset.state = step.state;
    if (step.state === "active") item.setAttribute("aria-current", "step");
    const number = doc.createElement("span");
    number.className = "step-mark";
    number.setAttribute("aria-hidden", "true");
    number.textContent = { done: "✓", failed: "✕", skipped: "–" }[step.state] || String(index + 1);
    const label = doc.createElement("span");
    label.className = "step-label";
    label.textContent = step.label;
    const detail = doc.createElement("span");
    detail.className = "step-detail";
    detail.textContent = step.detail;
    item.append(number, label, detail);
    progressList.append(item);
  });
  const waiting = needsApproval(observer, shelters);
  actionText.textContent = shelters.consentPending
    ? "FireScan reported a risk signal, so the assistant wants to ask ShelterFind for open shelters near this place."
    : "The assistant wants to send your question to FireScan.";
  actionNeeded.hidden = !waiting;
  markWaitingCard(waiting);
}

/**
 * Highlight the consent card that is waiting for the visitor, so the Allow button is easy
 * to find in the assistant panel; clear the highlight once it is answered.
 *
 * :param waiting: True while an approval is pending.
 */
let approvalWaiting = false;
function markWaitingCard(waiting) {
  approvalWaiting = waiting;
  const cards = [...document.querySelectorAll("#ns-msgs .ns-consent")];
  cards.forEach((card) => card.classList.remove("consent-waiting"));
  document.querySelector("#assistant")?.classList.toggle("assistant-waiting", waiting);
  if (waiting && cards.length) cards[cards.length - 1].classList.add("consent-waiting");
}


/**
 * Show the observer's current state: progress, activity and, at the end, the result.
 *
 * :param finished: True when the turn has ended.
 */
function refresh(finished) {
  if (!observer.relevant() && !shelters.involved) return;
  lastFinished = finished;
  progressCard.hidden = false;
  drawProgress(finished);
  activityEmpty.hidden = observer.steps.length > 0;
  activityCount.textContent = observer.steps.length ? `(${observer.steps.length} steps)` : "";
  renderActivity(activity, observer.steps);
  const outcome = observer.outcome();
  if (!finished) {
    // Show FireScan's answer as soon as its validated result arrives, while the
    // coordinator goes on to ShelterFind (ADR-025). UNKNOWN reasons wait for the end of
    // the turn, because a later answer may still come.
    if (outcome.kind !== "result") return;
    resultCard.hidden = false;
    output.dataset.phase = "partial";
    showRisk(outcome);
    showShelterProgress(outcome.result.status);
    return;
  }
  resultCard.hidden = false;
  showRisk(outcome);
  output.dataset.phase = "final";
  showShelters(outcome.kind === "result" ? outcome.result.status : "");
  // Bring the answer into view where the visitor started, not in the chat.
  if (observer.source === "form") {
    output.focus({ preventScroll: true });
    resultCard.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

/**
 * Render FireScan's part of the answer and its map, once per distinct answer, so the
 * partial and final views do not redraw the same result (and its map) again.
 *
 * :param outcome: observer.outcome().
 */
let shownRiskKey = "";
function showRisk(outcome) {
  const key = outcome.kind === "result"
    ? `result|${outcome.result.status}|${outcome.result.generatedAt}|${outcome.result.location?.locationId || ""}`
    : `unknown|${outcome.reason}|${outcome.detail || ""}`;
  if (key === shownRiskKey) return;
  shownRiskKey = key;
  const status = outcome.kind === "result" ? outcome.result.status : "UNKNOWN";
  kpiStatus.textContent = status.replaceAll("_", " ");
  kpiStatus.dataset.status = status;
  if (outcome.kind === "result") {
    const action = outcome.result.mode === "live" ? FIRESCAN.liveActionName : FIRESCAN.actionName;
    showKpiMode(outcome.result.mode === "live" ? "live" : "fixture");
    renderRiskResult(output, outcome.result, `Answered by ${FIRESCAN.label} (${new URL(FIRESCAN.origin).host}) through its shared read action ${action}, after you approved. Shown unchanged.`);
  } else {
    renderUnknown(output, outcome.reason, RM_UNKNOWN_REASONS[outcome.reason], outcome.detail);
  }
  // A compact map from the result's own coordinates (ADR-020); the zone shapes stay on
  // FireScan, so link to its full map. Demo places and UNKNOWN reasons get no map.
  const mapped = outcome.kind === "result" ? outcome.result : null;
  if (mapped) placeMapInResult(mapBox, output);
  const placeId = mapped?.location?.locationId || "";
  const moreLink = /^live-[a-z0-9-]+$/.test(placeId) ? { href: `${FIRESCAN.origin}/?place=${encodeURIComponent(placeId)}#check`, text: "Open FireScan's full map with zones →" } : null;
  showRiskMap(mapBox, { result: mapped, compact: true, moreLink }).catch((error) => console.error("Map failed", error));
}

/**
 * While the turn runs: say what is happening with ShelterFind under FireScan's answer, or
 * show its answer as soon as it arrives.
 *
 * :param status: FireScan's status.
 */
function showShelterProgress(status) {
  if (status !== "RISK_SIGNAL_PRESENT") return;
  const found = shelters.outcome(status);
  if (found.kind === "result") {
    showShelters(status);
    return;
  }
  shelterBox.hidden = false;
  const text = shelters.consentPending
    ? "FireScan reported a risk signal. Waiting for your approval to ask ShelterFind for open shelters: see the card in the Coordinator assistant panel."
    : shelters.declined || shelters.failure
      ? "ShelterFind gave no answer. The details follow when the assistant finishes."
      : shelters.allowed || shelters.peerStarted
        ? "ShelterFind is searching for open shelters near this place…"
        : "FireScan reported a risk signal. The assistant will ask ShelterFind for open shelters next.";
  if (shelterOutput.dataset.outcome === "SEARCHING" && shelterOutput.textContent === text) return;
  const line = shelterOutput.ownerDocument.createElement("p");
  line.className = "hint shelter-progress";
  line.textContent = text;
  shelterOutput.replaceChildren(line);
  shelterOutput.dataset.outcome = "SEARCHING";
  shelterOutput.setAttribute("aria-busy", "true");
}

/**
 * Show ShelterFind's part of the answer under FireScan's (ADR-023).
 *
 * :param status: FireScan's status this turn ("" when none).
 */
function showShelters(status) {
  const outcome = shelters.outcome(status);
  shelterBox.hidden = false;
  shelterOutput.removeAttribute("aria-busy");
  const doc = shelterOutput.ownerDocument;
  const provenance = doc.createElement("p");
  provenance.className = "provenance";
  if (outcome.kind === "result") {
    offerHold(outcome.result);
    provenance.textContent = `Answered by ${SHELTERFIND.label} (${new URL(SHELTERFIND.origin).host}) through its shared read action ${SHELTERFIND.actionName}, after you approved. Shown unchanged. Nothing was reserved.`;
    renderShelterResult(shelterOutput, outcome.result);
    shelterOutput.prepend(provenance);
    return;
  }
  offerHold(null);
  shelterOutput.replaceChildren();
  shelterOutput.dataset.outcome = "NOT_SHOWN";
  const reason = doc.createElement("p");
  reason.className = outcome.reason === "NOT_NEEDED" ? "hint" : "status-detail";
  reason.textContent = SHELTER_SKIP_REASONS[outcome.reason];
  shelterOutput.append(reason);
  if (outcome.reason === "NOT_NEEDED" && status !== "NO_IDENTIFIED_RISK") {
    const unknown = doc.createElement("p");
    unknown.className = "status-detail";
    unknown.textContent = "FireScan's status is not known, which never means safe. If you may need a shelter, check your county's official shelter list or call 211; in immediate danger, call 911.";
    shelterOutput.append(unknown);
  } else if (outcome.reason !== "NOT_NEEDED") {
    const next = doc.createElement("p");
    next.className = "status-detail";
    next.textContent = `${outcome.detail ? `${outcome.detail} ` : ""}Check your county's official shelter list or call 211; in immediate danger, call 911.`;
    shelterOutput.append(next);
  }
}

// --- Simulated hold with Action Review (ADR-024) -------------------------------------
// The page, not the model, proposes the hold and owns its approval: the visitor reviews
// the exact destination, action, arguments and request ID here, and only Approve sends it,
// through the runtime's action bridge, to ShelterFind's own window, where the visitor
// confirms again. Reject sends nothing.
const holdBox = document.querySelector("#rm-hold");
const holdOfferText = document.querySelector("#hold-offer-text");
const holdReviewButton = document.querySelector("#hold-review-button");
const review = document.querySelector("#action-review");
const reviewFacts = document.querySelector("#review-facts");
const reviewSpaces = document.querySelector("#review-spaces");
const reviewApprove = document.querySelector("#review-approve");
const reviewReject = document.querySelector("#review-reject");
const holdStatus = document.querySelector("#hold-status");
const hold = { shelter: null, proposal: null, running: false, placed: false, offerKey: "" };

/**
 * Add a line to the activity feed and redraw it.
 *
 * :param state: "info", "ok", "warn" or "error".
 * :param text: The line.
 */
function logHold(state, text) {
  observer.step(state, text);
  activityEmpty.hidden = true;
  activityCount.textContent = `(${observer.steps.length} steps)`;
  renderActivity(activity, observer.steps);
}

/**
 * Offer a simulated hold for the nearest shelter that can take one, or hide the offer.
 *
 * :param result: ShelterFind's validated ShelterResult, or null.
 */
function offerHold(result) {
  // A hold waiting in ShelterFind's window keeps its proposal until it ends.
  if (hold.running) return;
  // The partial and final views show the same answer: keep a review the visitor opened.
  const offerKey = result ? `${result.generatedAt}|${result.location?.locationId || ""}` : "";
  if (offerKey && offerKey === hold.offerKey) return;
  hold.offerKey = offerKey;
  hold.shelter = recommendHold(result);
  hold.proposal = null;
  hold.placed = false;
  review.hidden = true;
  holdStatus.replaceChildren();
  holdStatus.dataset.state = "NONE";
  holdBox.hidden = !result || result.outcome !== "RESULTS";
  if (holdBox.hidden) return;
  if (!hold.shelter) {
    holdOfferText.textContent = "No shelter here publishes a current capacity with room, so ResilienceMesh offers no simulated hold. Call ahead or check your county's official shelter list.";
    holdReviewButton.hidden = true;
    return;
  }
  const left = hold.shelter.capacity.published - hold.shelter.capacity.population;
  holdOfferText.textContent = `Optional: ask ShelterFind to place a simulated hold at ${hold.shelter.name}, the nearest open shelter with a known, current capacity (${left} of ${hold.shelter.capacity.published} published spaces free). It is a demonstration: no real space is reserved and no shelter is told.`;
  holdReviewButton.hidden = false;
  holdReviewButton.disabled = false;
  holdReviewButton.textContent = `Review a simulated hold at ${hold.shelter.name}`;
}

/**
 * Show the Action Review facts for the current proposal.
 */
function drawReview() {
  const p = hold.proposal;
  const facts = [
    ["Destination", `${p.destinationLabel} · ${p.destination}`],
    ["Action", `${p.action} · ${p.effect} · SIMULATED`],
    ["Shelter", `${p.shelterName} (${p.args.shelterId})`],
    ["Arguments", JSON.stringify(p.args)],
    ["Data sent", "Only the shelter id, the number of spaces and the request ID. No name, contact details or location."],
    ["Request ID", p.requestId],
    ["Next", "ShelterFind's own window opens; you confirm or cancel there. Nothing real is reserved."],
  ];
  reviewFacts.replaceChildren(...facts.flatMap(([term, value]) => {
    const dt = document.createElement("dt");
    dt.textContent = term;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dd.dataset.fact = term.toLowerCase().replace(/\s+/g, "-");
    return [dt, dd];
  }));
}

holdReviewButton.addEventListener("click", () => {
  if (!hold.shelter || hold.running) return;
  hold.proposal = proposal(SHELTERFIND, hold.shelter, reviewSpaces.value, newRequestId());
  reviewSpaces.disabled = false;
  reviewApprove.disabled = false;
  reviewReject.disabled = false;
  drawReview();
  review.hidden = false;
  holdStatus.replaceChildren();
  holdStatus.dataset.state = "REVIEWING";
  logHold("info", `Action Review shown: ${hold.proposal.action} at ${SHELTERFIND.label} for ${hold.proposal.args.spaces} space(s), request ${hold.proposal.requestId}. Nothing sent yet.`);
  document.querySelector("#review-heading").focus();
});

reviewSpaces.addEventListener("change", () => {
  // Nothing has been sent yet, so the reviewed proposal may still change; it keeps its id.
  if (!hold.proposal || hold.running) return;
  hold.proposal = proposal(SHELTERFIND, hold.shelter, reviewSpaces.value, hold.proposal.requestId);
  drawReview();
});

reviewReject.addEventListener("click", () => {
  if (!hold.proposal || hold.running) return;
  review.hidden = true;
  logHold("warn", `You rejected the hold (request ${hold.proposal.requestId}). Nothing was sent to ${SHELTERFIND.label}.`);
  showHoldState("REJECTED", null);
  hold.proposal = null;
  holdReviewButton.focus();
});

reviewApprove.addEventListener("click", () => approveHold());

/**
 * Run the reviewed proposal, unchanged. Called from a click, so ShelterFind's window may
 * open.
 */
async function approveHold() {
  const reviewed = hold.proposal;
  if (!reviewed || hold.running) return;
  hold.running = true;
  reviewApprove.disabled = true;
  reviewReject.disabled = true;
  reviewSpaces.disabled = true;
  holdReviewButton.disabled = true;
  showHoldState("RUNNING", null);
  logHold("info", `You approved. Opening ${SHELTERFIND.label}'s window (${new URL(SHELTERFIND.origin).host}) for request ${reviewed.requestId}.`);
  // Open ShelterFind's window directly in this click, in place of the chat's Open button.
  setActionWindowPrompt(({ url }) => {
    const popup = window.open(url, "_blank", "popup,width=760,height=820");
    return popup ? Promise.resolve(popup) : Promise.reject(new Error("Your browser blocked ShelterFind's window. Allow pop-ups for this page, then approve again."));
  });
  const ended = await runHold(reviewed, ActionBridgeClient);
  hold.running = false;
  showHoldState(ended.state, ended.receipt, ended.error);
  const ref = ended.receipt?.holdId ? ` ${ended.receipt.holdId}` : "";
  const level = { HELD: "ok", ALREADY_HELD: "ok", UNKNOWN: "error", MALFORMED: "error" }[ended.state] || "warn";
  logHold(level, `${SHELTERFIND.label} hold request ${reviewed.requestId}: ${ended.state}${ref}.${ended.error ? ` ${ended.error}` : ""}`);
}

/**
 * Show how the hold ended, or that it is running.
 *
 * :param state: RUNNING, HELD, ALREADY_HELD, DECLINED, REFUSED, REJECTED, NOT_STARTED, UNKNOWN or MALFORMED.
 * :param receipt: The validated receipt, or null.
 * :param error: The bridge's error text, if any.
 */
function showHoldState(state, receipt, error = "") {
  holdStatus.dataset.state = state;
  holdStatus.replaceChildren();
  const add = (tag, text, className = "") => {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    holdStatus.append(node);
    return node;
  };
  if (state === "RUNNING") {
    add("p", `Waiting for you in ${SHELTERFIND.label}'s window. Confirm or cancel there.`);
    return;
  }
  const placed = state === "HELD" || state === "ALREADY_HELD";
  add("h5", placed ? `Simulated hold ${receipt.holdId}` : { DECLINED: "Not held: cancelled", REFUSED: "Not held: refused", REJECTED: "Rejected: nothing sent", NOT_STARTED: "Not started", UNKNOWN: "Outcome unknown", MALFORMED: "Outcome unknown" }[state]);
  add("p", HOLD_STATE_TEXT[state]);
  if (placed) {
    hold.placed = true;
    review.hidden = true;
    holdReviewButton.hidden = true;
    const c = receipt.capacity;
    const where = `${receipt.spaces} space${receipt.spaces === 1 ? "" : "s"} at ${receipt.shelterName || receipt.shelterId}`;
    add("p", c ? `${where}. ${c.remainingAfter} of ${c.published} published spaces left after this hold (simulated, kept by ShelterFind in this browser only).` : `${where}.`);
    add("p", `Request ${receipt.requestId}${receipt.heldAt ? ` · placed ${formatShelterTime(receipt.heldAt)}` : ""} · by ${SHELTERFIND.label} (${new URL(SHELTERFIND.origin).host}) in its own window, after you approved here and confirmed there.`, "hint small");
    add("p", receipt.disclaimer, "hint small");
    const link = add("a", `See it in ${SHELTERFIND.label}'s Simulated holds →`);
    link.href = `${SHELTERFIND.origin}/#holds`;
    link.target = "_blank";
    link.rel = "noopener";
  } else if (receipt?.note) {
    add("p", receipt.note, "hint small");
  } else if (error) {
    add("p", error, "hint small");
  }
  if (state === "UNKNOWN" || state === "MALFORMED") {
    const retry = add("button", "Try again with the same request ID", "btn btn-ghost");
    retry.type = "button";
    retry.id = "hold-retry";
    retry.addEventListener("click", () => {
      logHold("info", `You asked to try request ${hold.proposal.requestId} again. ShelterFind returns the same hold if it already placed it.`);
      approveHold();
    });
  } else if (!placed) {
    holdReviewButton.disabled = !hold.shelter;
  }
  holdStatus.focus({ preventScroll: true });
}

/**
 * The plain sentence that replaces the mock's raw reply in the chat.
 *
 * :return: The sentence.
 */
function chatSummary() {
  if (!lastFinished || (!observer.relevant() && !shelters.involved)) {
    return "I consulted this page's tools. The raw output is under Technical details. Add an AI key in AI model settings for written answers.";
  }
  const outcome = observer.outcome();
  if (outcome.kind === "result") {
    const where = outcome.result.location?.label || "the place you asked about";
    const mode = outcome.result.mode === "live" ? " from live official data" : "";
    const found = shelters.outcome(outcome.result.status);
    const shelterText = found.kind === "result"
      ? ` ShelterFind answered ${found.result.outcome} (${found.result.shelters.length} open shelter${found.result.shelters.length === 1 ? "" : "s"}; nothing reserved).`
      : outcome.result.status === "RISK_SIGNAL_PRESENT" ? ` ShelterFind gave no result (${found.reason}).` : "";
    return `FireScan answered ${outcome.result.status} for ${where}${mode}.${shelterText} The full result, with sources and freshness, is under Result on this page.`;
  }
  return `The status is UNKNOWN (${outcome.reason}): ${RM_UNKNOWN_REASONS[outcome.reason]} The details are under Result on this page.`;
}

/**
 * Focus the waiting consent card, so the visitor can answer it.
 */
function focusConsentCard() {
  const cards = document.querySelectorAll("#ns-msgs .ns-consent");
  const card = cards[cards.length - 1];
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  const title = card.querySelector(".ns-consent-title");
  if (title) {
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }
}
showRequest.addEventListener("click", focusConsentCard);

/**
 * Attach the observer to the booted runtime, from page code. The runtime is not changed:
 * the page wraps two public engine hooks and listens to the trace bus (ADR-013).
 *
 * :param engine: The runtime engine.
 */
function observe(engine) {
  engine.trace.addEventListener("event", (event) => {
    const ev = event.detail;
    const finished = observer.onTrace(ev) === "finished";
    if (ev?.kind === "run" && ev.phase === "start" && observer.runSpan === ev.id) shelters.reset();
    else shelters.onTrace(ev);
    refresh(finished);
  });
  const consent = engine.onConsent;
  engine.onConsent = async (info) => {
    // ShelterFind only on FireScan's risk branch: the page declines any other request
    // itself, without a card, so nothing is sent (ADR-023).
    const automatic = shelters.gate(info);
    if (automatic) {
      refresh(false);
      return automatic;
    }
    observer.onConsentRequested(info);
    refresh(false);
    const decision = await consent(info);
    observer.onConsent(info, decision);
    shelters.onConsent(info, decision);
    consentDecisions += 1;
    kpiConsents.textContent = String(consentDecisions);
    refresh(false);
    return decision;
  };
  const execute = engine.actions.execute.bind(engine.actions);
  engine.actions.execute = async (plan, confirm, invocationId) => {
    const receipts = await execute(plan, confirm, invocationId);
    (receipts || []).forEach((receipt, index) => {
      if (plan[index]) {
        observer.onReceipt(plan[index].entry, receipt);
        shelters.onReceipt(plan[index].entry, receipt);
      }
    });
    refresh(false);
    return receipts;
  };
  const messages = document.querySelector("#ns-msgs");
  if (engine.mockLLM && messages) watchMockReplies(messages, chatSummary);
  // The runtime draws the consent card just after the page hears of the request; mark it then.
  if (messages) {
    new MutationObserver(() => {
      const last = [...messages.querySelectorAll(".ns-consent")].pop();
      if (approvalWaiting && last && !last.classList.contains("consent-waiting")) markWaitingCard(true);
    }).observe(messages, { childList: true, subtree: true });
  }
}

let engine = null;
try {
  const { AssistantMount } = await import("../site.js");
  engine = AssistantMount.engine || null;
} catch (error) {
  console.error("ResilienceMesh could not load its assistant", error);
}
if (engine) observe(engine);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const chosen = chosenPlace();
  if (chosen.error) {
    help.textContent = chosen.error;
    help.classList.add("field-error");
    input.focus();
    return;
  }
  App.page.selectPlace(chosen.locationId);
  const text = App.page.composeRequest(question.value);
  const chatInput = document.querySelector("#ns-input");
  const send = document.querySelector("#ns-send");
  if (!engine || !chatInput || !send) {
    resultCard.hidden = false;
    renderUnknown(output, "ASSISTANT_ERROR", "The assistant could not load, so FireScan cannot be asked.", "");
    output.focus();
    return;
  }
  if (send.classList.contains("ns-send-steering") || send.disabled) {
    resultCard.hidden = false;
    renderPending(output, "The assistant is still working on the previous request. Try again when it finishes.");
    return;
  }
  resultCard.hidden = true;
  // Forget the previous answer, so nothing reads it as this turn's.
  output.dataset.status = "PENDING";
  output.dataset.phase = "pending";
  shownRiskKey = "";
  shelterOutput.dataset.outcome = "PENDING";
  shelterBox.hidden = true;
  offerHold(null);
  observer.expectFormTurn(text, currentMode() === "live" ? FIRESCAN.liveActionName : FIRESCAN.actionName);
  chatInput.value = text;
  // Focus the chat first, so the consent card can take focus when it appears.
  chatInput.focus({ preventScroll: true });
  send.click();
});
