// ResilienceMesh's page script (ADR-026: chat first). The visitor asks in the assistant's
// own chat box; place suggestions there compose an exact question. The assistant asks
// FireScan through the runtime's peer loading after the visitor approves. With an evacuation
// risk signal it then asks ShelterFind (ADR-023); with no identified risk or an unknown
// status, FireWeather for fire-weather alerts (ADR-030 amendment 3). FireScan's structured result
// and ShelterFind's shelters, from their shared read actions, appear as verified cards in
// the conversation, with sources and freshness, or ResilienceMesh's own UNKNOWN when there
// is none. The "Behind the scenes" panel shows each agent website's state, the steps of the
// question, the activity feed and the AI model settings.
import { App } from "./rm-app.js";
import { DEMO_PLACES, FIRESCAN, FIREWEATHER, LIVE_PLACES, SHELTERFIND } from "./config.js";
import { RiskObserver, RM_UNKNOWN_REASONS } from "./risk-observer.js";
import { SHELTER_SKIP_REASONS, ShelterObserver } from "./shelter-observer.js";
import { WEATHER_SKIP_REASONS, WEATHER_WHEN, WeatherObserver } from "./weather-observer.js";
import { renderWeatherResult, weatherBarLine } from "./weather-view.js";
import { formatShelterTime, renderShelterResult } from "./shelter-view.js";
import { needsApproval, progressSteps } from "./progress.js";
import { REASON_TEXT, formatTime, renderRiskResult, renderUnknown } from "./result-view.js";
import { placeMapInResult, showRiskMap } from "./risk-map.js";
import { renderActivity } from "./activity-log.js";
import { setupNavMenu } from "./nav-menu.js";
import { watchMarkupReplies, watchMockReplies } from "./chat-tidy.js";
import { AskSuggest } from "./ask-suggest.js";
import { ChatLayout } from "./chat-layout.js";
import { InfoOverlay } from "./info-overlay.js";
import { HOLD_STATE_TEXT, newRequestId, proposal, recommendHold, runHold } from "./hold-review.js";
import { ActionBridgeClient, setActionWindowPrompt } from "../runtime/action-transport.js";

const progressCard = document.querySelector("#progress-card");
const progressList = document.querySelector("#progress");
const resultCard = document.querySelector("#result-card");
const output = document.querySelector("#rm-result");
const mapBox = document.querySelector("#rm-result-map");
const weatherBox = document.querySelector("#rm-weather");
const weatherOutput = document.querySelector("#rm-weather-result");
const shelterBox = document.querySelector("#rm-shelters");
const shelterOutput = document.querySelector("#rm-shelter-result");
const activity = document.querySelector("#activity-list");
const activityEmpty = document.querySelector("#activity-empty");
const activityCount = document.querySelector("#activity-count");
const quickActions = document.querySelector("#quick-actions");
const riskBar = document.querySelector("#risk-bar");
// "Details" in the risk bar opens FireScan's full verified card.
document.querySelector("#risk-bar-details")?.addEventListener("click", () => {
  const more = resultCard.querySelector(".result-more");
  if (more) more.open = true;
  layout?.reveal(resultCard);
});

// About, How it works, AI model and the activity log open in one overlay (ADR-027), which
// works even when the assistant could not load.
const aiSettings = document.querySelector("#ai-settings");
new InfoOverlay({
  dialog: document.querySelector("#info"),
  openers: [...document.querySelectorAll("[data-open-tab]")],
  onOpen: (tab) => { if (tab === "ai" && aiSettings) aiSettings.open = true; },
});

setupNavMenu(document.getElementById("agent-sites-toggle"), document.getElementById("agent-sites-menu"));

// Links to the partners come from config, so they follow the addresses ResilienceMesh calls.
for (const link of document.querySelectorAll("#firescan-link, #network-firescan")) {
  link.href = `${FIRESCAN.origin}/`;
}
for (const link of document.querySelectorAll("#fireweather-link, #network-fireweather")) {
  link.href = `${FIREWEATHER.origin}/`;
}
for (const link of document.querySelectorAll("#shelterfind-link, #network-shelterfind")) {
  link.href = `${SHELTERFIND.origin}/`;
}

// Every place the suggestions offer (ADR-018): the fictional demo places and every real
// California Census place.
const realPlaces = App.page.listAllRealPlaces();
const PLACES = [
  ...DEMO_PLACES.map((place) => ({ id: place.locationId, name: place.name, county: place.county, kind: "demo" })),
  ...realPlaces.map((place) => ({ id: place.locationId, name: place.name, county: place.county, kind: place.kind })),
];
const placeKind = new Map(PLACES.map((place) => [place.id, place.kind]));

/**
 * The exact question for a place, with its id, as the old form composed it.
 *
 * :param place: {id, name}.
 * :return: The question.
 */
function composeFor(place) {
  App.page.selectPlace(place.id);
  return App.page.composeRequest(`Is there a wildfire risk near ${place.name}? If there is, find open shelters nearby.`);
}

// Quick actions: one click asks about a place, as picking its suggestion and pressing Send.
const QUICK = [
  [DEMO_PLACES[0], "demo"],
  [DEMO_PLACES[1], "demo"],
  [LIVE_PLACES.find((place) => place.locationId === "live-paradise"), "live"],
  [LIVE_PLACES.find((place) => place.locationId === "live-malibu"), "live"],
];
let suggest = null;
let layout = null;
for (const [place, kind] of QUICK) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = `chip chip-${kind}`;
  chip.dataset.placeId = place.locationId;
  chip.textContent = `${place.name} · ${kind}`;
  chip.addEventListener("click", () => {
    if (!suggest || !layout) return;
    suggest.choose(place.locationId);
    layout.send();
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
/**
 * Whether a partner call was stopped by the runtime's own per-question limits (spec §3.1:
 * 90 seconds, which includes time spent on the approval cards, or the call counts), not by
 * the partner. The page can then still ask that partner's shared read directly.
 *
 * :param outcome: A shelter or weather outcome.
 * :return: True when the runtime's budget stopped it.
 */
function stoppedByBudget(outcome) {
  return outcome?.reason === "SOURCE_UNAVAILABLE" && /deadline was reached|per-query limit/.test(String(outcome.detail || ""));
}

const BUDGET_NOTE = "The runtime's limit for one question (90 seconds, including time on the approval cards) ran out before this partner answered.";

const shelters = new ShelterObserver(SHELTERFIND, (state, text) => observer.step(state, text), riskStatus);
// FireWeather only when FireScan reports no identified risk or an unknown status (ADR-030
// amendment 3): fire weather only, never an evacuation status.
const weather = new WeatherObserver(FIREWEATHER, (state, text) => observer.step(state, text), riskStatus);
let lastFinished = false;

/**
 * Draw the progress strip.
 *
 * :param finished: True when the turn has ended.
 */
function drawProgress(finished) {
  const doc = progressList.ownerDocument;
  progressList.replaceChildren();
  const steps = progressSteps(observer, finished, shelters, weather);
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
  markWaitingCard(needsApproval(observer, shelters, weather));
  drawAgents(finished);
}

/**
 * Show each partner's state in "Behind the scenes": idle, waiting for the visitor,
 * asked, answered, declined or no answer.
 *
 * :param finished: True when the turn has ended.
 */
function drawAgents(finished) {
  const states = {
    firescan: agentState(observer, Boolean(observer.receipt || Object.keys(observer.receipts).length), finished),
    fireweather: agentState(weather, Boolean(weather.receipt), finished),
    shelterfind: agentState(shelters, Boolean(shelters.receipt), finished),
  };
  const text = { idle: "Idle", waiting: "Needs your OK", asking: "Asking…", answered: "Answered", declined: "Declined", failed: "No answer" };
  for (const [name, state] of Object.entries(states)) {
    const pill = document.querySelector(`#agent-state-${name}`);
    pill.dataset.state = state;
    pill.textContent = text[state];
    // The mesh diagram shows the same state on that agent website's node.
    const node = document.querySelector(`#mesh-${name}`);
    if (node) node.dataset.state = state;
  }
  drawRiskBar(states, finished);
  const used = Object.values(states).filter((state) => state !== "idle").length;
  const waiting = Object.values(states).includes("waiting");
  const behindState = document.querySelector("#behind-state");
  behindState.dataset.state = waiting ? "waiting" : finished ? "done" : "running";
  behindState.textContent = waiting ? "needs your OK" : `${used} agent${used === 1 ? "" : "s"} used${finished ? "" : " · working"}`;
}

/**
 * The pinned status bar (ADR-029, extended): as soon as FireScan's answer arrives, the place,
 * its status, the source and time stay in view above the conversation while the rest of the
 * question runs. Red for RISK_SIGNAL_PRESENT (with the shelter stage), calm for
 * NO_IDENTIFIED_RISK (never worded as an all-clear) and grey for UNKNOWN (never safe); those
 * two carry FireWeather's alert line and stage.
 *
 * :param states: Each partner's state (idle, waiting, asking, answered, declined, failed).
 * :param finished: True when the turn has ended.
 */
function drawRiskBar(states, finished) {
  if (!riskBar) return;
  const outcome = observer.outcome();
  // FireScan's own UNKNOWN reasons (declined, no answer) are final only at the end of the turn.
  const show = outcome.kind === "result" || (finished && observer.relevant());
  riskBar.hidden = !show;
  if (!show) return;
  const result = outcome.kind === "result" ? outcome.result : null;
  const status = result ? result.status : "UNKNOWN";
  riskBar.dataset.status = status;
  const place = result ? (result.location?.resolved ? result.location.label : result.query) : "";
  const at = place ? ` · ${place}` : "";
  const icon = riskBar.querySelector(".risk-bar-icon");
  if (icon) icon.textContent = { RISK_SIGNAL_PRESENT: "!", NO_IDENTIFIED_RISK: "i", UNKNOWN: "?" }[status];
  const weatherNode = riskBar.querySelector("#risk-bar-weather");
  const stageNode = riskBar.querySelector("#risk-bar-stage");
  const mode = result ? (result.mode === "live" ? "live official data" : "synthetic demo data") : "";
  if (status !== "RISK_SIGNAL_PRESENT") {
    const source = result?.sources?.[0];
    const sourceText = source ? `Source: ${source.name}${source.updatedAt ? ` · updated ${formatTime(source.updatedAt)}` : ""} · ${mode} · ` : mode ? `${mode} · ` : "";
    if (status === "NO_IDENTIFIED_RISK") {
      riskBar.querySelector("#risk-bar-title").textContent = `No identified risk${at}`;
      riskBar.querySelector("#risk-bar-signal").textContent = "No official evacuation order or warning found here. Not an all-clear: conditions change fast.";
    } else {
      riskBar.querySelector("#risk-bar-title").textContent = `Status unknown${at}`;
      // The first sentence of the first reason keeps the bar short; the card has the rest.
      const reason = result ? (result.unknownReasons || []).map((code) => REASON_TEXT[code]).filter(Boolean)[0] : RM_UNKNOWN_REASONS[outcome.reason];
      const why = reason ? reason.split(/(?<=\.)\s/)[0] : "";
      riskBar.querySelector("#risk-bar-signal").textContent = `${why ? `${why} ` : ""}Unknown never means safe: check official alerts.`;
    }
    riskBar.querySelector("#risk-bar-source").textContent = `${sourceText}In immediate danger, call 911.`;
    // FireWeather's alert, if any, as one more line: fire weather, never the evacuation status.
    const weatherResult = weather.outcome();
    const weatherLine = weatherResult.kind === "result" ? weatherBarLine(weatherResult.result) : "";
    if (weatherNode) {
      weatherNode.textContent = weatherLine;
      weatherNode.hidden = !weatherLine;
    }
    // Without a FireScan result there is no place to check: no partner is asked.
    const stage = !result ? ["off", finished ? "Fire weather and shelters: not asked" : ""] : {
      waiting: ["waiting", "Fire weather: needs your OK"],
      asking: ["asking", "Fire weather: checking…"],
      declined: ["off", "Fire weather: you declined"],
      failed: ["off", "Fire weather: no answer"],
      // FireWeather's own UNKNOWN is never "no alert".
      answered: weatherResult.kind !== "result" ? ["off", "Fire weather: no answer"] : {
        RISK_SIGNAL_PRESENT: ["waiting", "Fire weather alert in force"],
        NO_IDENTIFIED_RISK: ["done", "Fire weather: no alert found"],
      }[weatherResult.result.status] || ["off", "Fire weather: unknown"],
      idle: finished ? ["off", "Fire weather: not asked"] : ["asking", "Fire weather: next"],
    }[states.fireweather] || ["off", ""];
    stageNode.dataset.state = stage[0];
    stageNode.textContent = stage[1];
    return;
  }
  const [signal, ...others] = result.signals;
  riskBar.querySelector("#risk-bar-title").textContent = `Risk signal present${at}`;
  riskBar.querySelector("#risk-bar-signal").textContent = signal
    ? `${signal.officialLabel} — zone ${signal.zoneId}${others.length ? ` (+${others.length} more)` : ""}. Follow official instructions.`
    : "Follow official instructions for your area.";
  const source = signal ? `Source: ${signal.sourceName}${signal.updatedAt ? ` · updated ${formatTime(signal.updatedAt)}` : ""} · ` : "";
  riskBar.querySelector("#risk-bar-source").textContent = `${source}${mode} · In immediate danger, call 911.`;
  // FireWeather is not asked when an evacuation signal is in force (ADR-030 amendment 3).
  if (weatherNode) weatherNode.hidden = true;
  const found = shelters.receipt ? shelters.outcome(result.status) : null;
  const count = found?.kind === "result" ? found.result.shelters.length : 0;
  // Skipped by the model or stopped by the runtime's limit: the shelter card offers to ask
  // ShelterFind directly.
  const askBelow = finished && !shelters.receipt && !shelters.declined && (stoppedByBudget(shelters.outcome(result.status)) || shelters.outcome(result.status).reason === "NOT_CONSULTED");
  const stage = askBelow ? ["waiting", "Shelters: press Ask below"] : {
    waiting: ["waiting", "Shelters: needs your OK"],
    asking: ["asking", "Shelters: searching…"],
    declined: ["off", "Shelters: you declined"],
    failed: ["off", "Shelters: no answer"],
    answered: count ? ["done", `${count} open shelter${count === 1 ? "" : "s"} found`] : ["off", "No open shelter found"],
    idle: finished ? ["off", "Shelters: not asked yet"] : ["asking", "Shelters: next"],
  }[states.shelterfind] || ["off", ""];
  stageNode.dataset.state = stage[0];
  stageNode.textContent = stage[1];
}

/**
 * One partner's state from its observer.
 *
 * :param watch: The RiskObserver or ShelterObserver.
 * :param answered: True when a receipt arrived.
 * :param finished: True when the turn has ended.
 * :return: idle, waiting, asking, answered, declined or failed.
 */
function agentState(watch, answered, finished) {
  if (watch.consentPending) return "waiting";
  if (watch.declined) return "declined";
  // A later direct answer (the visitor's Ask button) outranks an earlier failure.
  if (watch.receipt?.status === "succeeded") return "answered";
  if (watch.failure || watch.runError) return "failed";
  if (answered) return "answered";
  if (watch.allowed || watch.peerStarted) return finished ? "failed" : "asking";
  return "idle";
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
  if (waiting && cards.length) {
    const card = cards[cards.length - 1];
    card.classList.add("consent-waiting");
    // The "Press Allow" label makes the card taller after the runtime scrolled to it: keep
    // its buttons in view inside the conversation.
    requestAnimationFrame(() => {
      const box = card.parentElement;
      const below = card.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + 12;
      if (below > 0) box.scrollTop += below;
    });
  }
}


/**
 * Show the observer's current state: progress, activity and, at the end, the result.
 *
 * :param finished: True when the turn has ended.
 */
function refresh(finished) {
  if (!observer.relevant() && !shelters.involved && !weather.involved) return;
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
    layout?.place(resultCard);
    output.dataset.phase = "partial";
    showRisk(outcome);
    if (weather.outcome().kind === "result") showWeather();
    showShelterProgress(outcome.result.status);
    return;
  }
  layout?.place(resultCard);
  resultCard.hidden = false;
  showRisk(outcome);
  output.dataset.phase = "final";
  showWeather();
  showShelters(outcome.kind === "result" ? outcome.result.status : "");
  // The complete answer: keep the newest card in view, start first. A risk signal stays in
  // view in the pinned risk bar (ADR-029), so the view never jumps back up to FireScan's card.
  layout?.reveal(!shelterBox.hidden ? shelterBox : !weatherBox.hidden ? weatherBox : resultCard);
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
  if (outcome.kind === "result") {
    const action = outcome.result.mode === "live" ? FIRESCAN.liveActionName : FIRESCAN.actionName;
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
 * Show FireWeather's part of the answer (ADR-030): its validated result, or why there is
 * none. Fire weather only; it never changes FireScan's card or the shelter search.
 */
let shownWeatherKey = "";
function showWeather() {
  const outcome = weather.outcome();
  // Not needed (an evacuation signal is in force, or no FireScan answer): no fire-weather
  // card at all; the progress step says why.
  if (outcome.kind !== "result" && outcome.reason === "NOT_NEEDED") {
    weatherBox.hidden = true;
    weatherOutput.replaceChildren();
    weatherOutput.dataset.status = "NOT_NEEDED";
    shownWeatherKey = "";
    return;
  }
  const key = outcome.kind === "result" ? `result|${outcome.result.status}|${outcome.result.generatedAt}` : `skipped|${outcome.reason}|${outcome.detail}`;
  if (key === shownWeatherKey && !weatherBox.hidden) return;
  shownWeatherKey = key;
  layout?.place(weatherBox);
  weatherBox.hidden = false;
  const doc = weatherOutput.ownerDocument;
  if (outcome.kind === "result") {
    renderWeatherResult(weatherOutput, outcome.result);
    const provenance = doc.createElement("p");
    provenance.className = "provenance";
    provenance.textContent = `Answered by ${FIREWEATHER.label} (${new URL(FIREWEATHER.origin).host}) through its shared read action ${FIREWEATHER.actionName}, after you approved. Shown unchanged.`;
    weatherOutput.append(provenance);
    return;
  }
  weatherOutput.replaceChildren();
  weatherOutput.classList.remove("weather-result");
  weatherOutput.dataset.status = "NOT_SHOWN";
  weatherOutput.dataset.reason = outcome.reason;
  const reason = doc.createElement("p");
  reason.className = "status-detail";
  reason.textContent = stoppedByBudget(outcome) ? `FireWeather was not asked in time. ${BUDGET_NOTE}` : WEATHER_SKIP_REASONS[outcome.reason];
  weatherOutput.append(reason);
  // A model can end its turn without asking FireWeather, or the runtime's limit can stop it:
  // offer to ask it directly, as for ShelterFind.
  if ((outcome.reason === "NOT_CONSULTED" || stoppedByBudget(outcome)) && WEATHER_WHEN.includes(riskStatus()) && offerDirectWeather(observer.outcome())) return;
  const next = doc.createElement("p");
  next.className = "hint";
  next.textContent = `${outcome.detail ? `${outcome.detail} ` : ""}For Red Flag Warnings, see weather.gov; in immediate danger, call 911.`;
  weatherOutput.append(next);
}

/**
 * Offer, in the fire-weather card, to ask FireWeather directly for the place FireScan
 * checked (ADR-030 amendment): the visitor's click is the approval, and the call goes through
 * FireWeather's action bridge (its read is shared with every site). No model is involved,
 * and the answer is validated against the FireWeatherResult contract as usual.
 *
 * :param risk: observer.outcome(): FireScan's validated result for this question.
 * :return: True when the offer was shown.
 */
function offerDirectWeather(risk) {
  const locationId = risk.kind === "result" ? risk.result.location?.locationId : "";
  if (!locationId) return false;
  const doc = weatherOutput.ownerDocument;
  const name = risk.result.location.label || locationId;
  const host = new URL(FIREWEATHER.origin).host;
  const note = doc.createElement("p");
  note.className = "status-detail";
  note.textContent = `FireScan reported no evacuation signal it could confirm, so you can ask FireWeather (${host}) whether a Red Flag Warning or Fire Weather Watch is in force near ${name}. It is sent only the place id ${locationId}.`;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "btn btn-primary";
  button.id = "ask-fireweather";
  button.textContent = "Ask FireWeather for fire-weather alerts";
  const other = doc.createElement("p");
  other.className = "hint";
  other.textContent = "Or see weather.gov for Red Flag Warnings; in immediate danger, call 911.";
  button.addEventListener("click", () => askFireWeatherDirectly(locationId, button));
  weatherOutput.append(note, button, other);
  return true;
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
  // The card itself waits for ShelterFind's answer: until then the pinned risk bar shows
  // where the shelter search stands, so the consent card follows FireScan's card (ADR-029).
  const text = shelters.consentPending
    ? "FireScan reported a risk signal. Waiting for your approval to ask ShelterFind for open shelters: see the card below."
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
  layout?.place(shelterBox);
  shelterBox.hidden = false;
  shelterOutput.removeAttribute("aria-busy");
  const doc = shelterOutput.ownerDocument;
  const provenance = doc.createElement("p");
  provenance.className = "provenance";
  if (outcome.kind === "result") {
    offerHold(outcome.result);
    provenance.textContent = `Answered by ${SHELTERFIND.label} (${new URL(SHELTERFIND.origin).host}) through its shared read action ${SHELTERFIND.actionName}, after you approved. Shown unchanged. Nothing was reserved.`;
    renderShelterResult(shelterOutput, outcome.result);
    shelterOutput.append(provenance);
    return;
  }
  offerHold(null);
  shelterOutput.replaceChildren();
  shelterOutput.dataset.outcome = "NOT_SHOWN";
  const reason = doc.createElement("p");
  reason.className = outcome.reason === "NOT_NEEDED" ? "hint" : "status-detail";
  reason.textContent = stoppedByBudget(outcome) ? `ShelterFind was not asked in time. ${BUDGET_NOTE}` : SHELTER_SKIP_REASONS[outcome.reason];
  shelterOutput.append(reason);
  if (outcome.reason === "NOT_NEEDED" && status !== "NO_IDENTIFIED_RISK") {
    const unknown = doc.createElement("p");
    unknown.className = "status-detail";
    unknown.textContent = "FireScan's status is not known, which never means safe. If you may need a shelter, check your county's official shelter list or call 211; in immediate danger, call 911.";
    shelterOutput.append(unknown);
  } else if ((outcome.reason === "NOT_CONSULTED" || stoppedByBudget(outcome)) && status === "RISK_SIGNAL_PRESENT") {
    offerDirectShelters(observer.outcome());
  } else if (outcome.reason !== "NOT_NEEDED") {
    const next = doc.createElement("p");
    next.className = "status-detail";
    next.textContent = `${outcome.detail ? `${outcome.detail} ` : ""}Check your county's official shelter list or call 211; in immediate danger, call 911.`;
    shelterOutput.append(next);
  }
}

// --- Asking ShelterFind directly (ADR-026 amendment) ----------------------------------
// A model can end its turn without asking ShelterFind although FireScan reported a risk
// signal. The page then offers to ask ShelterFind itself, for the place FireScan checked:
// the visitor's click is the approval, and the call goes through ShelterFind's action
// bridge (its read is shared with every site), as the simulated hold does. No model is
// involved, and the answer is validated against the ShelterResult contract as usual.
let question = 0;
// The place this question asked about, when the visitor picked one: {id, live}.
let askedPlace = null;

/**
 * Offer, in the shelter card, to ask ShelterFind directly.
 *
 * :param risk: observer.outcome(): FireScan's validated result for this question.
 */
function offerDirectShelters(risk) {
  const locationId = risk.kind === "result" ? risk.result.location?.locationId : "";
  if (!locationId) return;
  const doc = shelterOutput.ownerDocument;
  const name = risk.result.location.label || locationId;
  const host = new URL(SHELTERFIND.origin).host;
  const note = doc.createElement("p");
  note.className = "status-detail";
  note.textContent = `FireScan reported a risk signal, so you can ask ShelterFind (${host}) for open shelters near ${name} now. It is sent only the place id ${locationId}; it reads its published list and reserves nothing.`;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "btn btn-primary";
  button.id = "ask-shelterfind";
  button.textContent = "Ask ShelterFind for open shelters";
  const other = doc.createElement("p");
  other.className = "hint";
  other.textContent = "Or check your county's official shelter list or call 211; in immediate danger, call 911.";
  button.addEventListener("click", () => askShelterFindDirectly(locationId, button));
  shelterOutput.append(note, button, other);
}


/**
 * Read one partner's shared action through its action bridge, with no model involved.
 *
 * :param peer: The partner's config (origin, label, bridgePath).
 * :param actionName: The shared read action.
 * :param locationId: The only argument sent: the place id.
 * :return: A receipt like the runtime's: {status: "succeeded", result} or {status: "failed", error}.
 */
async function bridgeRead(peer, actionName, locationId) {
  const client = new ActionBridgeClient(`${peer.origin}${peer.bridgePath}`, peer.label);
  try {
    await client.connect();
    const result = await client.request("execute", { name: actionName, args: { location: locationId }, requestId: `rm-${peer.toolName}-${globalThis.crypto.randomUUID()}` });
    return { status: "succeeded", result };
  } catch (error) {
    return { status: "failed", error: String(error?.message || error) };
  } finally {
    client.dispose();
  }
}

/**
 * Why the page itself asks a partner: the visitor's own click, or an Allow the runtime could
 * no longer act on because its 90-second limit for the question had passed (ADR-031).
 *
 * :param label: The partner's name.
 * :param host: Its host.
 * :param what: What is asked, such as "open shelters near demo-cedar-hollow".
 * :param late: True for a late Allow.
 * :return: The activity line.
 */
function directReason(label, host, what, late) {
  return late
    ? `You allowed ${label} after the runtime's 90-second limit for this question had passed, so ResilienceMesh asked ${label} (${host}) directly for ${what}, with that approval. Only the place id was sent.`
    : `You asked ResilienceMesh to ask ${label} (${host}) directly for ${what}, after the assistant did not.`;
}

/**
 * Ask FireWeather's shared read action directly: after the visitor's click on the card's
 * button, or after a late Allow.
 *
 * :param locationId: The place FireScan checked.
 * :param button: The button pressed, or null for a late Allow.
 */
async function askFireWeatherDirectly(locationId, button = null) {
  const asked = question;
  if (button) {
    button.disabled = true;
    button.textContent = "Asking FireWeather…";
  }
  weatherOutput.setAttribute("aria-busy", "true");
  observer.step("info", directReason("FireWeather", new URL(FIREWEATHER.origin).host, `fire-weather alerts near ${locationId}`, !button));
  weather.allowed = true;
  weather.peerStarted = true;
  drawProgress(lastFinished);
  const receipt = await bridgeRead(FIREWEATHER, FIREWEATHER.actionName, locationId);
  if (asked !== question) return;
  weatherOutput.removeAttribute("aria-busy");
  weather.onReceipt({ base: `${FIREWEATHER.origin}${FIREWEATHER.bridgePath}`, name: FIREWEATHER.actionName }, receipt);
  refresh(lastFinished);
  showWeather();
  layout?.reveal(weatherBox);
}

/**
 * Ask ShelterFind's shared read action directly: after the visitor's click on the card's
 * button, or after a late Allow.
 *
 * :param locationId: The place FireScan checked.
 * :param button: The button pressed, or null for a late Allow.
 */
async function askShelterFindDirectly(locationId, button = null) {
  const asked = question;
  if (button) {
    button.disabled = true;
    button.textContent = "Asking ShelterFind…";
  }
  shelterOutput.setAttribute("aria-busy", "true");
  observer.step("info", directReason("ShelterFind", new URL(SHELTERFIND.origin).host, `open shelters near ${locationId}`, !button));
  shelters.allowed = true;
  shelters.peerStarted = true;
  drawProgress(lastFinished);
  const receipt = await bridgeRead(SHELTERFIND, SHELTERFIND.actionName, locationId);
  if (asked !== question) return;
  shelters.onReceipt({ base: `${SHELTERFIND.origin}${SHELTERFIND.bridgePath}`, name: SHELTERFIND.actionName }, receipt);
  refresh(lastFinished);
  showShelters("RISK_SIGNAL_PRESENT");
  layout?.reveal(shelterBox);
}

/**
 * Ask FireScan's shared read action directly after a late Allow (ADR-031). The assistant was
 * told FireScan was skipped, so it will not ask the next partner: that card then offers its
 * own Ask button, whose click is the approval.
 */
async function askFireScanDirectly() {
  if (!askedPlace) return;
  const asked = question;
  const action = askedPlace.live ? FIRESCAN.liveActionName : FIRESCAN.actionName;
  observer.step("info", directReason("FireScan", new URL(FIRESCAN.origin).host, `the wildfire risk check of ${askedPlace.id}`, true));
  const receipt = await bridgeRead(FIRESCAN, action, askedPlace.id);
  if (asked !== question) return;
  observer.onReceipt({ base: `${FIRESCAN.origin}${FIRESCAN.bridgePath}`, name: action }, receipt);
  refresh(lastFinished);
}

/**
 * A late Allow (ADR-031): the visitor approved a partner, but the runtime's 90-second limit
 * for the question, which counts the time the card waited, had already passed, so the
 * runtime skipped the call. The approval stands for that one request: ask the partner's
 * shared read directly, once, with only the place id.
 *
 * :param ev: A runtime trace event.
 */
const lateAsked = new Set();
function handleLateAllow(ev) {
  if (ev?.kind !== "composition_limit" || ev.phase !== "note" || !/deadline was reached/.test(String(ev.reason || ""))) return;
  const target = String(ev.target || "");
  const key = `${question}|${target}`;
  if (lateAsked.has(key)) return;
  const risk = observer.outcome();
  const locationId = risk.kind === "result" ? risk.result.location?.locationId : "";
  if (target.startsWith(FIRESCAN.origin) && observer.allowed && askedPlace) {
    lateAsked.add(key);
    askFireScanDirectly();
  } else if (target.startsWith(SHELTERFIND.origin) && shelters.allowed && !shelters.receipt && locationId && riskStatus() === "RISK_SIGNAL_PRESENT") {
    lateAsked.add(key);
    askShelterFindDirectly(locationId);
  } else if (target.startsWith(FIREWEATHER.origin) && weather.allowed && !weather.receipt && locationId && WEATHER_WHEN.includes(riskStatus())) {
    lateAsked.add(key);
    askFireWeatherDirectly(locationId);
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
  add("h4", placed ? `Simulated hold ${receipt.holdId}` : { DECLINED: "Not held: cancelled", REFUSED: "Not held: refused", REJECTED: "Rejected: nothing sent", NOT_STARTED: "Not started", UNKNOWN: "Outcome unknown", MALFORMED: "Outcome unknown" }[state]);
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
    const fw = weather.outcome();
    const weatherText = fw.kind === "result"
      ? ` FireWeather answered ${fw.result.status}${fw.result.alerts.length ? ` (${fw.result.alerts[0].event}; fire weather, not an evacuation order)` : ""}.`
      : fw.reason === "NOT_NEEDED" ? "" : ` FireWeather gave no result (${fw.reason}).`;
    const shelterText = found.kind === "result"
      ? ` ShelterFind answered ${found.result.outcome} (${found.result.shelters.length} open shelter${found.result.shelters.length === 1 ? "" : "s"}; nothing reserved).`
      : outcome.result.status === "RISK_SIGNAL_PRESENT" ? ` ShelterFind gave no result (${found.reason}).` : "";
    return `FireScan answered ${outcome.result.status} for ${where}${mode}.${weatherText}${shelterText} The full result, with sources and freshness, is in the verified result above.`;
  }
  return `The status is UNKNOWN (${outcome.reason}): ${RM_UNKNOWN_REASONS[outcome.reason]} The details are in the verified result above.`;
}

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
    if (ev?.kind === "run" && ev.phase === "start" && observer.runSpan === ev.id) {
      shelters.reset();
      weather.reset();
    } else {
      shelters.onTrace(ev);
      weather.onTrace(ev);
    }
    refresh(finished);
    handleLateAllow(ev);
  });
  const consent = engine.onConsent;
  engine.onConsent = async (info) => {
    // FireWeather and ShelterFind only on FireScan's risk branch: the page declines any
    // other request to them itself, without a card, so nothing is sent (ADR-023, ADR-030).
    const automatic = weather.gate(info) || shelters.gate(info);
    if (automatic) {
      refresh(false);
      return automatic;
    }
    observer.onConsentRequested(info);
    weather.onConsentRequested(info);
    refresh(false);
    const decision = await consent(info);
    observer.onConsent(info, decision);
    weather.onConsent(info, decision);
    shelters.onConsent(info, decision);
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
        weather.onReceipt(plan[index].entry, receipt);
      }
    });
    refresh(false);
    return receipts;
  };
  const messages = document.querySelector("#ns-msgs");
  if (engine.mockLLM && messages) watchMockReplies(messages, chatSummary);
  if (messages) watchMarkupReplies(messages, document.querySelector("#agent-app .ns-inputbar"));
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

/**
 * Get ready for a new question, just before the runtime sends it: freeze the previous
 * verified cards in the conversation and, when the text is a suggestion's exact question,
 * tell the observer which FireScan action answers it.
 *
 * :param text: The question being sent.
 */
function newQuestion(text) {
  question += 1;
  layout.freeze([resultCard, weatherBox, shelterBox]);
  resultCard.hidden = true;
  weatherBox.hidden = true;
  shelterBox.hidden = true;
  shownWeatherKey = "";
  weatherOutput.dataset.status = "PENDING";
  // Forget the previous answer, so nothing reads it as this turn's.
  output.dataset.status = "PENDING";
  output.dataset.phase = "pending";
  shownRiskKey = "";
  shelterOutput.dataset.outcome = "PENDING";
  if (riskBar) riskBar.hidden = true;
  offerHold(null);
  const place = suggest.placeFor(text);
  askedPlace = place ? { id: place.id, live: placeKind.get(place.id) !== "demo" } : null;
  if (place) {
    App.page.selectPlace(place.id);
    const live = placeKind.get(place.id) !== "demo";
    observer.expectFormTurn(text, live ? FIRESCAN.liveActionName : FIRESCAN.actionName);
  }
}

const root = document.querySelector("#agent-app");
if (engine && root.querySelector("#ns-input")) {
  layout = new ChatLayout({
    root,
    behind: document.querySelector("#behind"),
    suggestList: document.querySelector("#ask-suggest"),
    runtimeDetails: document.querySelector("#runtime-details-body"),
    placeholder: "Ask about a place, e.g. “Is there a fire risk near Paradise?”",
    onSend: newQuestion,
    stickyTop: riskBar,
  });
  suggest = new AskSuggest({
    input: root.querySelector("#ns-input"),
    list: document.querySelector("#ask-suggest"),
    places: PLACES,
    featuredIds: LIVE_PLACES.map((place) => place.locationId),
    compose: composeFor,
  });
} else {
  // The page still offers the official guidance and the partner sites' own links.
  const status = document.querySelector("#assistant-status");
  if (status) status.textContent = "The assistant could not load, so FireScan cannot be asked here. Open FireScan directly, or use the official guidance links.";
  for (const chip of quickActions.querySelectorAll("button")) chip.disabled = true;
}
