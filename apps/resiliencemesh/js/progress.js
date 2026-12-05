// The three-step progress strip under the Ask button: approve -> FireScan checks -> result.
// Pure: it reads a RiskObserver and returns plain data, so Node tests check every state.

/**
 * Work out each step's state for the current turn.
 *
 * :param observer: The RiskObserver for the turn.
 * :param finished: True once the turn has ended.
 * :return: [{key, label, state, detail}], where state is "todo", "active", "done",
 *   "skipped" or "failed".
 */
export function progressSteps(observer, finished) {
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
    check.state = "active";
    check.detail = "Working…";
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
  return [approval, check, result];
}

/**
 * Whether the visitor must act now: a consent card is waiting.
 *
 * :param observer: The RiskObserver.
 * :return: True while the card waits.
 */
export function needsApproval(observer) {
  return Boolean(observer.consentPending) && !observer.declined && !observer.allowed;
}
