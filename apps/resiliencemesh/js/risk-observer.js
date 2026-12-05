// Turns what the runtime reports during one assistant turn into what ResilienceMesh's
// result panel and activity log show. Pure logic with no DOM, so Node tests drive it.
//
// Inputs come from three public runtime surfaces, all read from page code without
// changing the runtime:
//   - engine.trace "event" details (run, consent note, remote_fetch, remote_call, ...);
//   - engine.onConsent, which the page wraps to see the visitor's decision;
//   - engine.actions.execute receipts, which carry FireScan's structured FireRiskResult.
// The answer shown in the result panel comes only from FireScan's receipt, never from
// model text, so a model (or the mock) cannot change a status, a source or a time.
import { validateData } from "../runtime/actions.js";
import { FIRE_RISK_RESULT_SCHEMA } from "./contracts/fire-risk-result.schema.js";

export const STATUSES = ["RISK_SIGNAL_PRESENT", "NO_IDENTIFIED_RISK", "UNKNOWN"];

/**
 * Why ResilienceMesh itself shows UNKNOWN, when FireScan gave no usable result.
 * FireScan's own UNKNOWN reasons arrive inside its result instead.
 */
export const RM_UNKNOWN_REASONS = {
  CONSENT_DECLINED: "You declined to contact FireScan, so it was not asked. ResilienceMesh cannot determine the status.",
  SOURCE_UNAVAILABLE: "FireScan could not be reached or did not answer.",
  MALFORMED_RESPONSE: "FireScan's answer did not match the FireRiskResult contract, so it is not shown.",
  NOT_CONSULTED: "The assistant finished without asking FireScan.",
  ASSISTANT_ERROR: "The assistant stopped with an error before FireScan answered.",
};

export class RiskObserver {
  /**
   * :param peer: FireScan's identity: {origin, label, actionName, liveActionName}.
   *   actionName is the demo-place read; liveActionName the live official-data read.
   */
  constructor(peer) {
    this.peer = peer;
    this.host = new URL(peer.origin).host;
    this.reset("chat", "");
  }

  /**
   * Forget the previous turn.
   *
   * :param source: "form" when the page's own form started the turn, else "chat".
   * :param input: The message text.
   */
  reset(source, input) {
    this.source = source;
    this.input = input;
    this.runSpan = null;
    this.running = false;
    this.involved = false;
    this.declined = false;
    this.failure = null;
    this.receipt = null;
    this.receipts = {};
    this.runError = null;
    this.consentPending = false;
    this.allowed = false;
    this.peerStarted = false;
    this.steps = [];
  }

  /**
   * Note that the page's form is about to send a message, so the next turn belongs to it.
   *
   * :param input: The message text.
   */
  expectFormTurn(input, actionName = this.peer.actionName) {
    this.pendingForm = input;
    this.pendingAction = actionName;
  }

  /**
   * The FireScan actions whose results this page shows.
   *
   * :return: The action names.
   */
  actionNames() {
    return [this.peer.actionName, this.peer.liveActionName].filter(Boolean);
  }

  /**
   * Pick the receipt that answers this turn. A form turn asked for one action (demo or
   * live), so only that one counts. A chat turn takes the receipt whose result resolved a
   * place, preferring live, else the demo action's.
   */
  choose() {
    const byName = this.receipts;
    if (this.expectedAction) {
      this.receipt = byName[this.expectedAction] || null;
      return;
    }
    const resolved = [this.peer.liveActionName, this.peer.actionName]
      .map((name) => byName[name])
      .find((receipt) => receipt?.status === "succeeded" && receipt.result?.location?.resolved);
    this.receipt = resolved || byName[this.peer.actionName] || byName[this.peer.liveActionName] || null;
  }

  step(state, text) {
    this.steps.push({ state, text });
  }

  isPeer(hostOrOrigin) {
    return hostOrOrigin === this.host || hostOrOrigin === this.peer.origin;
  }

  /**
   * Note that the runtime is showing a consent card and waiting for the visitor.
   *
   * :param info: The card's info (peerLabel, peerOrigin host, requestText).
   */
  onConsentRequested(info) {
    if (!this.isPeer(info?.peerOrigin)) return;
    this.involved = true;
    this.consentPending = true;
  }

  /**
   * Record the visitor's answer on the consent card.
   *
   * :param info: The card's info (peerLabel, peerOrigin host, requestText).
   * :param decision: "allow", "always" or "decline".
   */
  onConsent(info, decision) {
    if (!this.isPeer(info?.peerOrigin)) return;
    this.involved = true;
    this.consentPending = false;
    this.step("info", `Asked your permission to contact ${info.peerLabel || this.peer.label} (${info.peerOrigin}) with: “${String(info.requestText || "").slice(0, 140)}”`);
    if (decision === "decline") {
      this.declined = true;
      this.step("warn", `You declined. Nothing was sent to ${this.peer.label}.`);
    } else {
      this.allowed = true;
      this.step("ok", decision === "always"
        ? `You allowed ${this.peer.label} for the rest of this visit.`
        : `You allowed this one request to ${this.peer.label}.`);
    }
  }

  /**
   * Record one action receipt from engine.actions.execute.
   *
   * :param entry: The registry entry that ran (base, name).
   * :param receipt: Its receipt (status, result or error).
   */
  onReceipt(entry, receipt) {
    let origin = "";
    try { origin = new URL(entry.base).origin; } catch { return; }
    if (origin !== this.peer.origin || !this.actionNames().includes(entry.name) || !receipt) return;
    this.involved = true;
    this.receipts[entry.name] = receipt;
    this.choose();
    if (receipt.status === "succeeded" && receipt.result?.location?.resolved === false && this.receipt !== receipt) {
      this.step("info", `${this.peer.label}'s shared read action ${entry.name} returned ${receipt.result.status}: it does not know this place, so its answer is not used.`);
    } else if (receipt.status === "succeeded") {
      const mode = receipt.result?.mode === "live" ? " from live official data" : "";
      this.step("ok", `${this.peer.label}'s shared read action ${entry.name} returned ${receipt.result?.status ?? "a result"}${mode}.`);
    } else {
      this.step("warn", `${this.peer.label}'s shared action ${entry.name} did not complete: ${receipt.error || receipt.status}.`);
    }
  }

  /**
   * Record one runtime trace event.
   *
   * :param ev: The event detail.
   * :return: "finished" when the turn ended, else undefined.
   */
  onTrace(ev) {
    if (!ev || typeof ev !== "object") return undefined;
    if (ev.kind === "run" && ev.phase === "start") {
      const fromForm = this.pendingForm !== undefined && this.pendingForm === ev.input;
      this.reset(fromForm ? "form" : "chat", ev.input || "");
      this.expectedAction = fromForm ? this.pendingAction : null;
      this.pendingForm = undefined;
      this.runSpan = ev.id;
      this.running = true;
      this.step("info", `ResilienceMesh's coordinator received: “${this.input}”`);
      return undefined;
    }
    if (!this.running) return undefined;
    if (ev.kind === "consent" && ev.phase === "note" && ev.decision === "declined" && this.isPeer(ev.peerOrigin)) {
      // The wrapped onConsent normally records this first; keep the runtime's word too.
      this.involved = true;
      if (!this.declined) {
        this.declined = true;
        this.step("warn", `You declined. Nothing was sent to ${this.peer.label}.`);
      }
    } else if (ev.kind === "remote_fetch" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      this.peerStarted = true;
      if (ev.phase === "start") this.step("info", `Fetching ${this.peer.label}'s public agent-manifest.json and network from ${ev.url}`);
      else if (ev.phase === "end" && ev.status === "error") {
        this.failure = ev.error || "fetch failed";
        this.step("error", `Could not load ${this.peer.label}: ${this.failure}`);
      } else if (ev.phase === "end") {
        this.step("ok", `Loaded ${this.peer.label}'s published network “${ev.network}”${ev.fetchedUrls?.manifest ? ` (${ev.fetchedUrls.manifest})` : ""}.`);
      }
    } else if (ev.kind === "remote_call" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      this.peerStarted = true;
      if (ev.phase === "start") this.step("info", `Running ${this.peer.label}'s own assistant in this browser, with its shared read actions from its bridge.`);
      else if (ev.phase === "end" && ev.status === "error") {
        this.failure = ev.error || "peer error";
        this.step("error", `${this.peer.label}'s assistant failed: ${this.failure}`);
      } else if (ev.phase === "end") {
        this.step("ok", `${this.peer.label}'s assistant answered.`);
      }
    } else if (ev.kind === "composition_limit" && ev.phase === "note" && String(ev.target || "").startsWith(this.peer.origin)) {
      this.involved = true;
      this.failure = ev.reason || "composition limit reached";
      this.step("warn", `Skipped ${this.peer.label}: ${this.failure}`);
    } else if (ev.kind === "run" && ev.phase === "end" && ev.id === this.runSpan) {
      this.running = false;
      if (ev.status === "error") {
        this.runError = ev.error || "error";
        this.step("error", `The assistant stopped: ${this.runError}`);
      } else {
        this.step("ok", "The coordinator finished its answer.");
      }
      return "finished";
    }
    return undefined;
  }

  /**
   * Whether the result panel should show this turn: always for the page's form, and for
   * a chat turn only when FireScan was involved.
   *
   * :return: True to show it.
   */
  relevant() {
    return this.source === "form" || this.involved;
  }

  /**
   * Decide what the result panel shows for the turn so far.
   *
   * :return: {kind: "result", result} with FireScan's validated FireRiskResult, or
   *   {kind: "unknown", reason, detail} with a ResilienceMesh-level reason.
   */
  outcome() {
    const receipt = this.receipt;
    if (receipt && receipt.status === "succeeded") {
      try {
        validateData(FIRE_RISK_RESULT_SCHEMA, receipt.result, "result");
        if (!STATUSES.includes(receipt.result.status)) throw new Error("Invalid result.status.");
        return { kind: "result", result: receipt.result };
      } catch (error) {
        return { kind: "unknown", reason: "MALFORMED_RESPONSE", detail: String(error.message || error) };
      }
    }
    if (receipt) {
      const detail = String(receipt.error || receipt.status);
      // The runtime's own outputSchema check reports "Invalid result…", "Missing result…"
      // or "Unexpected result…".
      const malformed = /^(Invalid|Missing|Unexpected) result\b/.test(detail);
      return { kind: "unknown", reason: malformed ? "MALFORMED_RESPONSE" : "SOURCE_UNAVAILABLE", detail };
    }
    if (this.declined) return { kind: "unknown", reason: "CONSENT_DECLINED", detail: "" };
    if (this.failure) return { kind: "unknown", reason: "SOURCE_UNAVAILABLE", detail: this.failure };
    if (this.runError) return { kind: "unknown", reason: "ASSISTANT_ERROR", detail: this.runError };
    return { kind: "unknown", reason: "NOT_CONSULTED", detail: "" };
  }
}
