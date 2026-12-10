// Follows FireWeather's part of one assistant turn (ADR-030). Pure logic with no DOM, so
// Node tests drive it.
//
// ResilienceMesh asks FireWeather on every check, after FireScan, with its own consent card.
// The card shown comes only from FireWeather's structured check_fire_weather receipt,
// validated against the FireWeatherResult contract, never from model text. FireWeather's
// answer is fire weather only: it never changes FireScan's status or decides on shelters.
import { validateData } from "../runtime/actions.js";
import { FIRE_WEATHER_RESULT_SCHEMA } from "./contracts/fire-weather-result.schema.js";

export const WEATHER_STATUSES = ["RISK_SIGNAL_PRESENT", "NO_IDENTIFIED_RISK", "UNKNOWN"];

/**
 * Why ResilienceMesh shows no FireWeather result for a turn.
 */
export const WEATHER_SKIP_REASONS = {
  CONSENT_DECLINED: "You declined to contact FireWeather, so fire weather was not checked. That never means there is no alert.",
  SOURCE_UNAVAILABLE: "FireWeather could not be reached or did not answer, so fire weather is unknown.",
  MALFORMED_RESPONSE: "FireWeather's answer did not match the FireWeatherResult contract, so it is not shown.",
  NOT_CONSULTED: "The assistant finished without asking FireWeather, so fire weather is unknown.",
};

export class WeatherObserver {
  /**
   * :param peer: FireWeather's identity: {origin, label, actionName}.
   * :param log: (state, text) => void, adds a line to the shared activity feed.
   */
  constructor(peer, log) {
    this.peer = peer;
    this.host = new URL(peer.origin).host;
    this.log = log;
    this.reset();
  }

  /**
   * Forget the previous turn.
   */
  reset() {
    this.involved = false;
    this.consentPending = false;
    this.allowed = false;
    this.declined = false;
    this.peerStarted = false;
    this.failure = null;
    this.receipt = null;
  }

  /**
   * Whether a host or origin is FireWeather's.
   *
   * :param hostOrOrigin: A host such as "a.example" or an origin.
   * :return: True for FireWeather.
   */
  isPeer(hostOrOrigin) {
    return hostOrOrigin === this.host || hostOrOrigin === this.peer.origin;
  }

  /**
   * Note a FireWeather consent request before its card is shown.
   *
   * :param info: The card's info.
   */
  onConsentRequested(info) {
    if (!this.isPeer(info?.peerOrigin)) return;
    this.involved = true;
    this.consentPending = true;
  }

  /**
   * Record the visitor's answer on FireWeather's consent card.
   *
   * :param info: The card's info.
   * :param decision: "allow", "always" or "decline".
   */
  onConsent(info, decision) {
    if (!this.isPeer(info?.peerOrigin)) return;
    this.consentPending = false;
    this.log("info", `The coordinator asked your permission to contact FireWeather (${info.peerOrigin}) for fire-weather alerts with: “${String(info.requestText || "").slice(0, 140)}”`);
    if (decision === "decline") {
      this.declined = true;
      this.log("warn", "You declined. Nothing was sent to FireWeather.");
    } else {
      this.allowed = true;
      this.log("ok", decision === "always" ? "You allowed FireWeather for the rest of this visit." : "You allowed this one request to FireWeather.");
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
    // FireWeather's own assistant may check more than once; keep the first that resolved
    // the place, else the latest.
    if (!(this.receipt?.status === "succeeded" && this.receipt.result?.location?.resolved)) this.receipt = receipt;
    if (receipt.status === "succeeded") {
      const alerts = receipt.result?.alerts || [];
      const what = alerts.length ? ` (${alerts.map((alert) => alert.event).join(", ")})` : "";
      this.log("ok", `FireWeather's shared read action ${entry.name} returned ${receipt.result?.status ?? "a result"}${what}. Fire weather only: not an evacuation status.`);
    } else {
      this.log("warn", `FireWeather's shared action ${entry.name} did not complete: ${receipt.error || receipt.status}.`);
    }
  }

  /**
   * Record one runtime trace event about FireWeather.
   *
   * :param ev: The event detail.
   */
  onTrace(ev) {
    if (!ev || typeof ev !== "object") return;
    if (ev.kind === "consent" && ev.phase === "note" && ev.decision === "declined" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      if (!this.declined) {
        this.declined = true;
        this.consentPending = false;
        this.log("warn", "You declined. Nothing was sent to FireWeather.");
      }
    } else if (ev.kind === "remote_fetch" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      this.peerStarted = true;
      if (ev.phase === "start") this.log("info", `Fetching FireWeather's public agent-manifest.json and network from ${ev.url}`);
      else if (ev.phase === "end" && ev.status === "error") {
        this.failure = ev.error || "fetch failed";
        this.log("error", `Could not load FireWeather: ${this.failure}`);
      } else if (ev.phase === "end") {
        this.log("ok", `Loaded FireWeather's published network “${ev.network}”.`);
      }
    } else if (ev.kind === "remote_call" && this.isPeer(ev.peerOrigin)) {
      this.involved = true;
      this.peerStarted = true;
      if (ev.phase === "start") this.log("info", "Running FireWeather's own assistant in this browser, with its shared read actions from its bridge.");
      else if (ev.phase === "end" && ev.status === "error") {
        this.failure = ev.error || "peer error";
        this.log("error", `FireWeather's assistant failed: ${this.failure}`);
      } else if (ev.phase === "end") {
        this.log("ok", "FireWeather's assistant answered.");
      }
    } else if (ev.kind === "composition_limit" && ev.phase === "note" && String(ev.target || "").startsWith(this.peer.origin)) {
      this.involved = true;
      this.failure = ev.reason || "composition limit reached";
      this.log("warn", `Skipped FireWeather: ${this.failure}`);
    }
  }

  /**
   * What the fire-weather card shows for the turn.
   *
   * :return: {kind: "result", result} with the validated FireWeatherResult, or
   *   {kind: "skipped", reason, detail}.
   */
  outcome() {
    const receipt = this.receipt;
    if (receipt && receipt.status === "succeeded") {
      try {
        validateData(FIRE_WEATHER_RESULT_SCHEMA, receipt.result, "result");
        if (!WEATHER_STATUSES.includes(receipt.result.status) || receipt.result.scope !== "FIRE_WEATHER") throw new Error("Invalid result.status or result.scope.");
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
    return { kind: "skipped", reason: "NOT_CONSULTED", detail: "" };
  }
}
