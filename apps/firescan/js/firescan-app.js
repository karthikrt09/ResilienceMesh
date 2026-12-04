// FireScan's page object. The page's own buttons, its assistant (site-actions.js) and the
// bridge that other agent sites use (bridge/bridge-actions.js) all call these methods, so
// people and agents share one set of rules. No DOM access here: the bridge frame has no
// page, and Node tests import this module directly.
import { checkLocationRisk, listDemoLocations } from "./risk-engine.js";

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
