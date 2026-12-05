// ResilienceMesh's page script. The form asks the page's own assistant, which asks
// FireScan through the runtime's peer loading after the visitor approves. A progress strip
// under the form says what is happening and when the visitor must approve. The result
// panel shows FireScan's structured result from its shared read action, with source and
// freshness, or ResilienceMesh's own UNKNOWN when there is none.
import { App } from "./rm-app.js";
import { DEMO_PLACES, FIRESCAN } from "./config.js";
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

for (const place of DEMO_PLACES) {
  const option = document.createElement("option");
  option.value = place.locationId;
  option.textContent = place.label;
  select.append(option);
}
App.page.selectPlace(select.value);
select.addEventListener("change", () => App.page.selectPlace(select.value));

// Quick actions: one click picks a place and asks, like choosing it and pressing the button.
for (const place of DEMO_PLACES.slice(0, 3)) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip";
  chip.textContent = `Check ${place.name}`;
  chip.addEventListener("click", () => {
    select.value = place.locationId;
    form.requestSubmit();
  });
  quickActions.append(chip);
}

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
    renderRiskResult(output, outcome.result, `Answered by ${FIRESCAN.label} (${new URL(FIRESCAN.origin).host}) through its shared read action ${FIRESCAN.actionName}, after you approved. Shown unchanged.`);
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
    return `FireScan answered ${outcome.result.status} for ${where}. The full result, with sources and freshness, is under Result on this page.`;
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
  App.page.selectPlace(select.value);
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
  observer.expectFormTurn(text);
  input.value = text;
  // Focus the chat first, so the consent card can take focus when it appears.
  input.focus({ preventScroll: true });
  send.click();
});
