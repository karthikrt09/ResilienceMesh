// The progress strip under the Ask button: approve -> FireScan checks -> FireWeather checks
// (only with no evacuation signal or an unknown status, ADR-030 amendment 3) -> shelters (only on a risk signal, ADR-023) -> result. Pure: it reads the observers and returns plain data,
// so Node tests check every state.

/**
 * Work out each step's state for the current turn.
 *
 * :param observer: The RiskObserver for the turn.
 * :param finished: True once the turn has ended.
 * :param shelter: The ShelterObserver for the turn, or undefined for no shelter step.
 * :param weather: The WeatherObserver for the turn, or undefined for no fire-weather step.
 * :return: [{key, label, state, detail}], where state is "todo", "active", "done",
 *   "skipped" or "failed".
 */
export function progressSteps(observer, finished, shelter, weather) {
  const outcome = finished ? observer.outcome() : null;
  const approval = { key: "approval", label: "Your approval", state: "todo", detail: "" };
  const check = { key: "check", label: "FireScan checks", state: "todo", detail: "" };
  const result = { key: "result", label: "Result", state: "todo", detail: "" };

  if (observer.declined) {
    approval.state = "failed";
    approval.detail = "Declined";
    check.state = "skipped";
    check.detail = "Not contacted";
  } else if (observer.allowed || observer.peerStarted || observer.receipt) {
    approval.state = "done";
    approval.detail = "Allowed";
    // FireScan may answer before the turn ends, while ShelterFind's card waits.
    const answered = observer.receipt?.status === "succeeded";
    check.state = answered ? "done" : "active";
    check.detail = answered ? "Answered" : "Working…";
  } else if (observer.consentPending) {
    approval.state = "active";
    approval.detail = "Waiting for you";
  } else if (!finished) {
    approval.state = "active";
    approval.detail = "Preparing the request…";
  }

  if (finished) {
    if (outcome.kind === "result") {
      check.state = "done";
      check.detail = "Answered";
      result.state = "done";
      result.detail = outcome.result.status;
    } else {
      if (check.state === "active" || check.state === "todo") {
        check.state = observer.declined ? "skipped" : "failed";
        check.detail = observer.declined ? "Not contacted" : "No answer";
      }
      if (approval.state === "active" || approval.state === "todo") {
        approval.state = "skipped";
        approval.detail = "Not asked";
      }
      result.state = "done";
      result.detail = `UNKNOWN (${outcome.reason})`;
    }
  }
  const steps = [approval, check];
  if (weather) steps.push(weatherStep(weather, finished));
  if (shelter) steps.push(shelterStep(shelter, finished, outcome?.kind === "result" ? outcome.result.status : ""));
  steps.push(result);
  return steps;
}

/**
 * The fire-weather step's state (ADR-030).
 *
 * :param weather: The WeatherObserver.
 * :param finished: True once the turn has ended.
 * :return: {key, label, state, detail}.
 */
function weatherStep(weather, finished) {
  const step = { key: "weather", label: "FireWeather checks", state: "todo", detail: "Only if no evacuation signal" };
  const notNeeded = { ...step, state: "skipped", detail: weather.gatedStatus === "RISK_SIGNAL_PRESENT" || weather.riskStatus?.() === "RISK_SIGNAL_PRESENT" ? "Not needed: evacuation signal in force" : "Not needed" };
  if (weather.gated && !["NO_IDENTIFIED_RISK", "UNKNOWN"].includes(weather.riskStatus?.() || "")) return notNeeded;
  if (weather.declined) return { ...step, state: "failed", detail: "Declined" };
  const outcome = weather.outcome();
  if (outcome.kind === "result") return { ...step, state: "done", detail: outcome.result.alerts.length ? outcome.result.alerts[0].event : outcome.result.status };
  if (!finished) {
    if (weather.consentPending) return { ...step, state: "active", detail: "Waiting for your approval" };
    if (weather.allowed || weather.peerStarted || weather.receipt) return { ...step, state: "active", detail: "Checking…" };
    return step;
  }
  if (outcome.reason === "NOT_NEEDED") return notNeeded;
  return { ...step, state: "failed", detail: outcome.reason === "NOT_CONSULTED" ? "Not asked" : "No answer" };
}

/**
 * The shelter step's state.
 *
 * :param shelter: The ShelterObserver.
 * :param finished: True once the turn has ended.
 * :param riskStatus: FireScan's final status, once finished.
 * :return: {key, label, state, detail}.
 */
function shelterStep(shelter, finished, riskStatus) {
  const step = { key: "shelters", label: "ShelterFind searches", state: "todo", detail: "Only if a risk signal is present" };
  if (shelter.gated && riskStatus !== "RISK_SIGNAL_PRESENT") {
    return { ...step, state: "skipped", detail: "Not needed: no risk signal" };
  }
  if (shelter.declined) return { ...step, state: "failed", detail: "Declined" };
  if (!finished) {
    if (shelter.consentPending) return { ...step, state: "active", detail: "Waiting for your approval" };
    if (shelter.allowed || shelter.peerStarted || shelter.receipt) return { ...step, state: "active", detail: "Searching…" };
    return step;
  }
  const outcome = shelter.outcome(riskStatus);
  if (outcome.kind === "result") return { ...step, state: "done", detail: outcome.result.outcome };
  if (outcome.reason === "NOT_NEEDED") return { ...step, state: "skipped", detail: "Not needed: no risk signal" };
  return { ...step, state: "failed", detail: outcome.reason === "NOT_CONSULTED" ? "Not asked" : "No answer" };
}

/**
 * Whether the visitor must act now: a consent card is waiting.
 *
 * :param observer: The RiskObserver.
 * :param shelter: The ShelterObserver, if any.
 * :param weather: The WeatherObserver, if any.
 * :return: True while a card waits.
 */
export function needsApproval(observer, shelter, weather) {
  const risk = Boolean(observer.consentPending) && !observer.declined && !observer.allowed;
  const shelters = Boolean(shelter?.consentPending) && !shelter.declined && !shelter.allowed;
  const fireWeather = Boolean(weather?.consentPending) && !weather.declined && !weather.allowed;
  return risk || shelters || fireWeather;
}
