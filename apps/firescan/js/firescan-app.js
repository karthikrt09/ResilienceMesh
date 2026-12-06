// FireScan's page object. The page's own buttons, its assistant (site-actions.js) and the
// bridge that other agent sites use (bridge/bridge-actions.js) all call these methods, so
// people and agents share one set of rules. No DOM access here: the bridge frame has no
// page, and Node tests import this module directly.
import { checkLocationRisk, listDemoLocations, resolveLocation } from "./risk-engine.js";
import { checkLiveLocationRisk, listAllLivePlaces, listLivePlaces, resolveLivePlace } from "./live/live-engine.js";

/**
 * FireScan's operations and the page's last result.
 */
export class FireScanPage {
  constructor() {
    this.lastResult = null;
    this.listeners = new Set();
    this.mapsEnabled = false;
    this.lastMapData = null;
  }

  /**
   * Ask live checks for map shapes too. Only the visible page calls this; the bridge that
   * other sites call never does, so their checks stay lean (ADR-020).
   */
  enableMaps() {
    this.mapsEnabled = true;
  }

  /**
   * The map shapes read with a result, if any.
   *
   * :param result: A FireRiskResult.
   * :return: {area, point, zones, incidents} or null.
   */
  mapDataFor(result) {
    const data = this.lastMapData;
    if (!data || !result?.location?.resolved) return null;
    return data.locationId === result.location.locationId && data.generatedAt === result.generatedAt ? data : null;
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
    const onMapData = this.mapsEnabled ? (data) => { this.lastMapData = data; } : undefined;
    const result = await checkLiveLocationRisk(location, { ...options, onMapData });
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
   * List the featured real places, and say how many more a live check knows.
   *
   * :return: {mode, note, totalPlaces, places}.
   */
  listLivePlaces() {
    const totalPlaces = listAllLivePlaces().length;
    return {
      mode: "live",
      note: `Featured real places. A live check also knows every other California city and census-designated community by name (${totalPlaces} in all, from official Census boundaries), and coordinates as "lat, lon". It reads public CAL FIRE, Cal OES and NIFC services at the time of the check. Not an official warning service.`,
      totalPlaces,
      places: listLivePlaces().map(({ placeId, name, label, county }) => ({ placeId, name, label, county })),
    };
  }

  /**
   * Every real place a live check knows, for the page's search suggestions.
   *
   * :return: [{placeId, name, county, label, kind}].
   */
  listAllLivePlaces() {
    return listAllLivePlaces();
  }

  /**
   * Whether a query names one real place or coordinates (no network).
   *
   * :param query: Typed text.
   * :return: The resolved location, or null.
   */
  resolveLivePlace(query) {
    return resolveLivePlace(query).location || null;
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
