// FireScan's page object. The page's own buttons, its assistant (site-actions.js) and the
// bridge that other agent sites use (bridge/bridge-actions.js) all call these methods, so
// people and agents share one set of rules. No DOM access here: the bridge frame has no
// page, and Node tests import this module directly.
import { checkLocationRisk, listDemoLocations, resolveLocation } from "./risk-engine.js";
import { checkLiveLocationRisk, listLivePlaces } from "./live/live-engine.js";

/**
 * FireScan's operations and the page's last result.
 */
export class FireScanPage {
  constructor() {
    this.lastResult = null;
    this.listeners = new Set();
  }

  /**
   * Check a location for an authoritative wildfire/evacuation risk signal.
   *
   * :param location: A demo location id, a place name, or a sentence naming one.
   * :return: A FireRiskResult. Never throws for bad input: unresolved input is UNKNOWN.
   */
  checkLocationRisk(location) {
    const result = checkLocationRisk(location);
    this.lastResult = result;
    for (const listener of this.listeners) listener(result);
    return result;
  }

  /**
   * Check a real California place or point against the live official sources (ADR-017).
   *
   * :param location: A live place id or name, a sentence naming one, or "lat, lon".
   * :param options: {fetch, now, signal} for tests and the runtime's abort signal.
   * :return: A FireRiskResult with mode "live". Never throws. A query that names no live
   *   place is UNKNOWN without any request, and is not shown on the page, so a fixture
   *   question's answer stays in view.
   */
  async checkLiveLocationRisk(location, options = {}) {
    const result = await checkLiveLocationRisk(location, options);
    if (result.location.resolved) {
      this.lastResult = result;
      for (const listener of this.listeners) listener(result);
    }
    return result;
  }

  /**
   * Find the demo place a query names, if any.
   *
   * :param query: A demo id, a demo place name, or a sentence naming one.
   * :return: The location id, or "" when the query names no demo place.
   */
  resolveDemoLocation(query) {
    return resolveLocation(query).location?.locationId || "";
  }

  /**
   * List the real places live mode can check.
   *
   * :return: {mode, note, places}.
   */
  listLivePlaces() {
    return {
      mode: "live",
      note: "Real California town centres. Live checks read public CAL FIRE, Cal OES and NIFC services at the time of the check; you can also give coordinates as \"lat, lon\". Not an official warning service.",
      places: listLivePlaces().map(({ placeId, name, label, county }) => ({ placeId, name, label, county })),
    };
  }

  /**
   * List the demonstration locations FireScan has fixture data for.
   *
   * :return: {mode, note, locations}.
   */
  listDemoLocations() {
    return {
      mode: "fixture",
      note: "Fictional demonstration locations with synthetic data. FireScan is not an official warning service.",
      locations: listDemoLocations().map(({ locationId, name, label, county }) => ({ locationId, name, label, county })),
    };
  }

  /**
   * Read the page's state: the locations and the last result shown.
   *
   * :return: Plain JSON data.
   */
  getState() {
    return {
      ...this.listDemoLocations(),
      lastResult: this.lastResult,
    };
  }

  /**
   * Be told about every new result, so the page can show results the assistant fetched.
   *
   * :param listener: Called with each FireRiskResult.
   */
  onResult(listener) {
    this.listeners.add(listener);
  }
}

/**
 * The single page object, shared by the page script and the actions modules.
 */
export class App {
  static page = new FireScanPage();
}
