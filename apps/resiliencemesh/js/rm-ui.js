// ResilienceMesh's page script. The form asks the page's own assistant, which asks
// FireScan through the runtime's peer loading after the visitor approves. A progress strip
// under the form says what is happening and when the visitor must approve. The result
// panel shows FireScan's structured result from its shared read action, with source and
// freshness, or ResilienceMesh's own UNKNOWN when there is none.
import { App } from "./rm-app.js";
import { DEMO_PLACES, FIRESCAN, LIVE_PLACES } from "./config.js";
import { RiskObserver, RM_UNKNOWN_REASONS } from "./risk-observer.js";
import { needsApproval, progressSteps } from "./progress.js";
import { renderPending, renderRiskResult, renderUnknown } from "./result-view.js";
import { renderActivity } from "./activity-log.js";
import { watchMockReplies } from "./chat-tidy.js";

const select = document.querySelector("#place-select");
const question = document.querySelector("#question");
const form = document.querySelector("#ask-form");
const progressCard = document.querySelector("#progress-card");
const progressList = document.querySelector("#progress");
const actionNeeded = document.querySelector("#action-needed");
const showRequest = document.querySelector("#show-request");
const resultCard = document.querySelector("#result-card");
const output = document.querySelector("#rm-result");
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

const placeMode = document.querySelector("#place-mode");
const liveNote = document.querySelector("#rm-live-note");
const kpiMode = document.querySelector("#kpi-mode");
const kpiModeLabel = document.querySelector("#kpi-mode-label");
const askButton = document.querySelector("#ask-button");
const search = document.querySelector("#place-search");
const searchHelp = document.querySelector("#place-search-help");

// Search suggestions: every California Census place (the browser filters as you type).
const allPlaces = App.page.listAllRealPlaces();
document.querySelector("#rm-all-places").replaceChildren(...allPlaces.map((place) => Object.assign(document.createElement("option"), { value: place.label })));
document.querySelector("#rm-place-count").textContent = allPlaces.length.toLocaleString("en-US");
const searchHelpText = searchHelp.innerHTML;

/**
 * The place the form will ask about: a searched real place, else the list's choice.
 *
 * :return: {locationId} or {error} when search text names no single place.
 */
function chosenPlace() {
  const text = search.value.trim();
  if (!text) return { locationId: select.value };
  const found = App.page.findRealPlace(text);
  if (found.ok) return { locationId: found.locationId };
  return { error: found.reason === "LOCATION_AMBIGUOUS" ? "Several places match. Pick one from the suggestions, with its county." : "No California city or community matches. Pick one from the suggestions." };
}

/**
 * The data the selected place uses: "live" for a real place, else "fixture" (ADR-017).
 *
 * :return: The mode.
 */
function currentMode() {
  if (search.value.trim()) return "live";
  return LIVE_PLACES.some((place) => place.locationId === select.value) ? "live" : "fixture";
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
  placeMode.textContent = unmatched ? "No place matched yet" : live ? "Live · official data" : "Demo · synthetic";
  placeMode.className = `place-mode place-mode-${unmatched ? "none" : live ? "live" : "fixture"}`;
  searchHelp.innerHTML = searchHelpText;
  searchHelp.classList.remove("field-error");
  askButton.textContent = live ? "Check live with FireScan" : "Check with FireScan";
  liveNote.hidden = !live;
  showKpiMode(live ? "live" : "fixture");
}

/**
 * Build an option group.
 *
 * :param label: The group label.
 * :param places: Places with locationId and label.
 * :return: The <optgroup>.
 */
function group(label, places) {
  const element = document.createElement("optgroup");
  element.label = label;
  element.append(...places.map((place) => {
    const option = document.createElement("option");
    option.value = place.locationId;
    option.textContent = place.label;
    return option;
  }));
  return element;
}

// One list, two labelled groups: the place chosen decides the data. The fictional Cedar
// Hollow stays selected by default (the deterministic judging path).
select.replaceChildren(
  group("Demo places · synthetic (fictional)", DEMO_PLACES),
  group("Real places · live official data", [...LIVE_PLACES].sort((a, b) => a.label.localeCompare(b.label))),
);
App.page.selectPlace(select.value);
select.addEventListener("change", () => {
  search.value = "";
  showMode();
});
search.addEventListener("input", showMode);
showMode();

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
    select.value = place.locationId;
    search.value = "";
    showMode();
    form.requestSubmit();
  });
  quickActions.append(chip);
}
select.addEventListener("change", () => App.page.selectPlace(select.value));

const observer = new RiskObserver(FIRESCAN);
let lastFinished = false;

/**
 * Draw the progress strip.
 *
 * :param finished: True when the turn has ended.
 */
function drawProgress(finished) {
  const doc = progressList.ownerDocument;
  progressList.replaceChildren();
  progressSteps(observer, finished).forEach((step, index) => {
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
  actionNeeded.hidden = !needsApproval(observer);
}

/**
 * Show the observer's current state: progress, activity and, at the end, the result.
 *
 * :param finished: True when the turn has ended.
 */
function refresh(finished) {
  if (!observer.relevant()) return;
  lastFinished = finished;
  progressCard.hidden = false;
  drawProgress(finished);
  activityEmpty.hidden = observer.steps.length > 0;
  activityCount.textContent = observer.steps.length ? `(${observer.steps.length} steps)` : "";
  renderActivity(activity, observer.steps);
  if (!finished) return;
  resultCard.hidden = false;
  const outcome = observer.outcome();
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
  // Bring the answer into view where the visitor started, not in the chat.
  if (observer.source === "form") {
    output.focus({ preventScroll: true });
    resultCard.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

/**
 * The plain sentence that replaces the mock's raw reply in the chat.
 *
 * :return: The sentence.
 */
function chatSummary() {
  if (!lastFinished || !observer.relevant()) {
    return "I consulted this page's tools. The raw output is under Technical details. Add an AI key in AI model settings for written answers.";
  }
  const outcome = observer.outcome();
  if (outcome.kind === "result") {
    const where = outcome.result.location?.label || "the place you asked about";
    const mode = outcome.result.mode === "live" ? " from live official data" : "";
    return `FireScan answered ${outcome.result.status} for ${where}${mode}. The full result, with sources and freshness, is under Result on this page.`;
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
    const finished = observer.onTrace(event.detail) === "finished";
    refresh(finished);
  });
  const consent = engine.onConsent;
  engine.onConsent = async (info) => {
    observer.onConsentRequested(info);
    refresh(false);
    const decision = await consent(info);
    observer.onConsent(info, decision);
    consentDecisions += 1;
    kpiConsents.textContent = String(consentDecisions);
    refresh(false);
    return decision;
  };
  const execute = engine.actions.execute.bind(engine.actions);
  engine.actions.execute = async (plan, confirm, invocationId) => {
    const receipts = await execute(plan, confirm, invocationId);
    (receipts || []).forEach((receipt, index) => {
      if (plan[index]) observer.onReceipt(plan[index].entry, receipt);
    });
    refresh(false);
    return receipts;
  };
  const messages = document.querySelector("#ns-msgs");
  if (engine.mockLLM && messages) watchMockReplies(messages, chatSummary);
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
    searchHelp.textContent = chosen.error;
    searchHelp.classList.add("field-error");
    search.focus();
    return;
  }
  App.page.selectPlace(chosen.locationId);
  const text = App.page.composeRequest(question.value);
  const input = document.querySelector("#ns-input");
  const send = document.querySelector("#ns-send");
  if (!engine || !input || !send) {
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
  observer.expectFormTurn(text, currentMode() === "live" ? FIRESCAN.liveActionName : FIRESCAN.actionName);
  input.value = text;
  // Focus the chat first, so the consent card can take focus when it appears.
  input.focus({ preventScroll: true });
  send.click();
});
