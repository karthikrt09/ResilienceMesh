// Follows ShelterFind's part of one assistant turn, and decides whether ShelterFind may be
// asked at all (ADR-023). Pure logic with no DOM, so Node tests drive it.
//
// ResilienceMesh asks ShelterFind only when FireScan has reported RISK_SIGNAL_PRESENT in
// this turn. Any other ShelterFind request (no risk, unknown, FireScan declined or failed)
// is declined by the page before the consent card appears, so nothing is sent. Declining
// is always safe; allowing still needs the visitor's own Allow.
//
// The result shown comes only from ShelterFind's structured find_open_shelters receipt,
// validated against the ShelterResult contract, never from model text.
import { validateData } from "../runtime/actions.js";
import { SHELTER_RESULT_SCHEMA } from "./contracts/shelter-result.schema.js";

export const OUTCOMES = ["RESULTS", "NO_PUBLISHED_MATCH", "UNKNOWN"];

/**
 * Why ResilienceMesh shows no ShelterFind result for a turn.
 */
export const SHELTER_SKIP_REASONS = {
  NOT_NEEDED: "ShelterFind was not asked: shelters are looked up only when FireScan reports a risk signal.",
  CONSENT_DECLINED: "You declined to contact ShelterFind, so it was not asked.",
  SOURCE_UNAVAILABLE: "ShelterFind could not be reached or did not answer.",
  MALFORMED_RESPONSE: "ShelterFind's answer did not match the ShelterResult contract, so it is not shown.",
  NOT_CONSULTED: "The assistant finished without asking ShelterFind.",
};

export class ShelterObserver {
  /**
   * :param peer: ShelterFind's identity: {origin, label, actionName}.
   * :param log: (state, text) => void, adds a line to the shared activity feed.
   * :param riskStatus: () => the status FireScan reported this turn, or "" when none.
   */
  constructor(peer, log, riskStatus) {
    this.peer = peer;
    this.host = new URL(peer.origin).host;
    this.log = log;
    this.riskStatus = riskStatus;
    this.reset();
  }

  /**
   * Forget the previous turn.
   */
  reset() {
    this.involved = false;
    this.gated = false;
    this.gatedStatus = "";
    this.consentPending = false;
    this.allowed = false;
    this.declined = false;
    this.peerStarted = false;
    this.failure = null;
    this.receipt = null;
  }

  isPeer(hostOrOrigin) {
    return hostOrOrigin === this.host || hostOrOrigin === this.peer.origin;
  }

  /**
   * Decide a ShelterFind consent request before the card is shown.
   *
   * :param info: The card's info (peerLabel, peerOrigin host, requestText).
   * :return: "decline" when the page declines it itself; null when the visitor decides.
   */
  gate(info) {
    if (!this.isPeer(info?.peerOrigin)) return null;
    this.involved = true;
    const status = this.riskStatus() || "";
    if (status === "RISK_SIGNAL_PRESENT") {
      this.consentPending = true;
      return null;
    }
    this.gated = true;
    this.gatedStatus = status || "no FireScan answer";
    this.log("info", `ResilienceMesh did not ask ShelterFind: FireScan reported ${this.gatedStatus}, and shelters are looked up only when a risk signal is present. Nothing was sent to ShelterFind.`);
    return "decline";
  }

  /**
   * Record the visitor's answer on ShelterFind's consent card.
   *
   * :param info: The card's info.
   * :param decision: "allow", "always" or "decline".
   */
  onConsent(info, decision) {
    if (!this.isPeer(info?.peerOrigin)) return;
    this.consentPending = false;
    this.log("info", `FireScan reported a risk signal, so the coordinator asked your permission to contact ShelterFind (${info.peerOrigin}) with: “${String(info.requestText || "").slice(0, 140)}”`);
    if (decision === "decline") {
      this.declined = true;
      this.log("warn", "You declined. Nothing was sent to ShelterFind.");
    } else {
      this.allowed = true;
      this.log("ok", decision === "always" ? "You allowed ShelterFind for the rest of this visit." : "You allowed this one request to ShelterFind.");
    }
  }

  /**
   * Record one action receipt from engine.actions.execute.
   *
   * :param entry: The registry entry that ran (base, name).
   * :param receipt: Its receipt.
   */
  onReceipt(entry, receipt) {
    let origin = "";
    try { origin = new URL(entry.base).origin; } catch { return; }
    if (origin !== this.peer.origin || entry.name !== this.peer.actionName || !receipt) return;
    this.involved = true;
    // ShelterFind's own assistant may search more than once; keep the first that resolved
    // the place, else the latest.
    if (!(this.receipt?.status === "succeeded" && this.receipt.result?.location?.resolved)) this.receipt = receipt;
    if (receipt.status === "succeeded") {
      const count = receipt.result?.shelters?.length ?? 0;
      this.log("ok", `ShelterFind's shared read action ${entry.name} returned ${receipt.result?.outcome ?? "a result"} (${count} open shelter${count === 1 ? "" : "s"}). Nothing was reserved.`);
    } else {
      this.log("warn", `ShelterFind's shared action ${entry.name} did not complete: ${receipt.error || receipt.status}.`);
    }
  }

  /**
   * Record one runtime trace event about ShelterFind.
   *
   * :param ev: The event detail.
   */
  onTrace(ev) {
    if (!ev || typeof ev !== "object") return;
    if (ev.kind === "consent" && ev.phase === "note" && ev.decision === "declined" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      if (!this.gated && !this.declined) {
        this.declined = true;
        this.log("warn", "You declined. Nothing was sent to ShelterFind.");
      }
    } else if (ev.kind === "remote_fetch" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      this.peerStarted = true;
      if (ev.phase === "start") this.log("info", `Fetching ShelterFind's public agent-manifest.json and network from ${ev.url}`);
      else if (ev.phase === "end" && ev.status === "error") {
        this.failure = ev.error || "fetch failed";
        this.log("error", `Could not load ShelterFind: ${this.failure}`);
      } else if (ev.phase === "end") {
        this.log("ok", `Loaded ShelterFind's published network “${ev.network}”.`);
      }
    } else if (ev.kind === "remote_call" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      this.peerStarted = true;
      if (ev.phase === "start") this.log("info", "Running ShelterFind's own assistant in this browser, with its shared read actions from its bridge.");
      else if (ev.phase === "end" && ev.status === "error") {
        this.failure = ev.error || "peer error";
        this.log("error", `ShelterFind's assistant failed: ${this.failure}`);
      } else if (ev.phase === "end") {
        this.log("ok", "ShelterFind's assistant answered.");
      }
    } else if (ev.kind === "composition_limit" && ev.phase === "note" && String(ev.target || "").startsWith(this.peer.origin)) {
      this.involved = true;
      this.failure = ev.reason || "composition limit reached";
      this.log("warn", `Skipped ShelterFind: ${this.failure}`);
    }
  }

  /**
   * What the shelter section shows for the turn.
   *
   * :param riskStatus: FireScan's final status for the turn ("" when none).
   * :return: {kind: "result", result} with the validated ShelterResult, or
   *   {kind: "skipped", reason, detail}.
   */
  outcome(riskStatus) {
    const receipt = this.receipt;
    if (receipt && receipt.status === "succeeded") {
      try {
        validateData(SHELTER_RESULT_SCHEMA, receipt.result, "result");
        if (!OUTCOMES.includes(receipt.result.outcome)) throw new Error("Invalid result.outcome.");
        return { kind: "result", result: receipt.result };
      } catch (error) {
        return { kind: "skipped", reason: "MALFORMED_RESPONSE", detail: String(error.message || error) };
      }
    }
    if (receipt) {
      const detail = String(receipt.error || receipt.status);
      return { kind: "skipped", reason: /^(Invalid|Missing|Unexpected) result\b/.test(detail) ? "MALFORMED_RESPONSE" : "SOURCE_UNAVAILABLE", detail };
    }
    if (this.declined) return { kind: "skipped", reason: "CONSENT_DECLINED", detail: "" };
    if (this.failure) return { kind: "skipped", reason: "SOURCE_UNAVAILABLE", detail: this.failure };
    // Follows FireScan's status now: a request turned away before FireScan answered (a late
    // FireScan answer, ADR-031) is "not asked" once that answer calls for shelters.
    if (riskStatus !== "RISK_SIGNAL_PRESENT") return { kind: "skipped", reason: "NOT_NEEDED", detail: riskStatus || "" };
    return { kind: "skipped", reason: "NOT_CONSULTED", detail: "" };
  }
}
