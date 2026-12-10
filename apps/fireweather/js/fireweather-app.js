// FireWeather's page object. The page's own form, its assistant (site-actions.js) and the
// bridge that other agent sites use (bridge/bridge-actions.js) all call these methods, so
// people and agents share one set of rules. No DOM access here: the bridge frame has no
// page, and Node tests import this module directly.
import { checkFireWeather, listAllLivePlaces, listLivePlaces, resolveDemoLocation, resolveLivePlace } from "./weather-engine.js";
import { DEMO_LOCATIONS } from "./fixtures.js";

/**
 * FireWeather's operations and the page's last result.
 */
export class FireWeatherPage {
  constructor() {
    this.lastResult = null;
    this.listeners = new Set();
  }

  /**
   * Check a place for active NWS fire-weather alerts (ADR-030).
   *
   * :param location: A demo or real place, a sentence naming one, or "lat, lon".
   * :param options: {fetch, now, signal} for tests and the runtime's abort signal.
   * :return: A FireWeatherResult. Never throws.
   */
  async checkFireWeather(location, options = {}) {
    const result = await checkFireWeather(location, options);
    if (result.location.resolved) {
      this.lastResult = result;
      for (const listener of this.listeners) listener(result);
    }
    return result;
  }

  /**
   * List the demonstration places and the featured real places.
   *
   * :return: {note, demoLocations, livePlaces, totalLivePlaces}.
   */
  listPlaces() {
    return {
      note: "Demo places use synthetic fixture alerts. Real places (every California city and census-designated community by name, or \"lat, lon\") are read live from the National Weather Service. Not an official warning service.",
      demoLocations: DEMO_LOCATIONS.map(({ locationId, name, label, county }) => ({ locationId, name, label, county })),
      livePlaces: listLivePlaces(),
      totalLivePlaces: listAllLivePlaces().length,
    };
  }

  /**
   * Every real place known by name, for the page's search suggestions.
   *
   * :return: [{placeId, name, county, label, kind}].
   */
  listAllLivePlaces() {
    return listAllLivePlaces();
  }

  /**
   * The demo place id a query names, or "".
   *
   * :param query: Typed text.
   * :return: The id or "".
   */
  resolveDemoLocation(query) {
    return resolveDemoLocation(query).location?.locationId || "";
  }

  /**
   * The real place or coordinates a query names (no network), or null.
   *
   * :param query: Typed text.
   * :return: The location or null.
   */
  resolveLivePlace(query) {
    return resolveLivePlace(query).location || null;
  }

  /**
   * Be told about every new result, so the page can show results the assistant fetched.
   *
   * :param listener: Called with each FireWeatherResult.
   */
  onResult(listener) {
    this.listeners.add(listener);
  }
}

/**
 * The single page object, shared by the page script and the actions modules.
 */
export class App {
  static page = new FireWeatherPage();
}
