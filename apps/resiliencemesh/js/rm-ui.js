// ResilienceMesh's page script. The form asks the page's own assistant, which asks
// FireScan through the runtime's peer-loading mechanism after the visitor approves.
// The result panel shows FireScan's structured result from its shared read action, with
// source and freshness, or ResilienceMesh's own UNKNOWN when there is none.
import { App } from "./rm-app.js";
import { DEMO_PLACES, FIRESCAN } from "./config.js";
import { RiskObserver, RM_UNKNOWN_REASONS } from "./risk-observer.js";
import { renderPending, renderRiskResult, renderUnknown } from "./result-view.js";
import { renderActivity } from "./activity-log.js";

const select = document.querySelector("#place-select");
const question = document.querySelector("#question");
const form = document.querySelector("#ask-form");
const output = document.querySelector("#rm-result");
const activity = document.querySelector("#activity-list");
const activityEmpty = document.querySelector("#activity-empty");

for (const place of DEMO_PLACES) {
  const option = document.createElement("option");
  option.value = place.locationId;
  option.textContent = place.label;
  select.append(option);
}
App.page.selectPlace(select.value);
select.addEventListener("change", () => App.page.selectPlace(select.value));

const observer = new RiskObserver(FIRESCAN);

/**
 * Show the observer's current steps and, when the turn concerns FireScan, its outcome.
 *
 * :param finished: True when the turn has ended.
 */
function refresh(finished) {
  if (!observer.relevant()) return;
  activityEmpty.hidden = observer.steps.length > 0;
  renderActivity(activity, observer.steps);
  output.hidden = false;
  if (!finished) {
    renderPending(output, observer.declined
      ? "You declined to contact FireScan. Finishing…"
      : "Working… If a card asks to contact FireScan, choose Allow or Decline in the assistant below.");
    return;
  }
  const outcome = observer.outcome();
  if (outcome.kind === "result") {
    renderRiskResult(output, outcome.result, `Answered by ${FIRESCAN.label} (${FIRESCAN.origin}) through its shared read action ${FIRESCAN.actionName}, after you approved. ResilienceMesh shows FireScan's result unchanged.`);
  } else {
    renderUnknown(output, outcome.reason, RM_UNKNOWN_REASONS[outcome.reason], outcome.detail);
  }
}

/**
 * Attach the observer to the booted runtime, from page code. The runtime is not changed:
 * the page wraps two public engine hooks and listens to the trace bus.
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
    const decision = await consent(info);
    observer.onConsent(info, decision);
    refresh(false);
    return decision;
  };
  const execute = engine.actions.execute.bind(engine.actions);
  engine.actions.execute = async (plan, confirm, invocationId) => {
    const receipts = await execute(plan, confirm, invocationId);
    (receipts || []).forEach((receipt, index) => {
      if (plan[index]) observer.onReceipt(plan[index].entry, receipt);
    });
    return receipts;
  };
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
  output.hidden = false;
  if (!engine || !input || !send) {
    renderUnknown(output, "ASSISTANT_ERROR", "The assistant could not load, so FireScan cannot be asked.", "");
    output.focus();
    return;
  }
  if (send.classList.contains("ns-send-steering") || send.disabled) {
    renderPending(output, "The assistant is still working on the previous request. Try again when it finishes.");
    return;
  }
  observer.expectFormTurn(text);
  input.value = text;
  // Focus the chat first, so the consent card can take focus when it appears.
  input.focus();
  send.click();
});
