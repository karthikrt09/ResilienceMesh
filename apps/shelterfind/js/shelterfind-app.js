// ShelterFind's page object. The page's own form, its assistant (site-actions.js) and the
// bridge that other agent sites use (bridge/bridge-actions.js) all call these methods, so
// people and agents share one set of rules. No DOM access here: the bridge frame has no
// page, and Node tests import this module directly.
import { checkPublishedCapacity, findOpenShelters, getShelterDetails, listDemoLocations, resolveLocation } from "./shelter-engine.js";
import { PlaceIndex, censusPlaces } from "./place-search.js";
import { heldAt } from "./hold-rules.js";

/**
 * ShelterFind's operations and the page's last search.
 */
export class ShelterFindPage {
  constructor() {
    this.lastResult = null;
    this.listeners = new Set();
    this.placeIndex = null;
    // The page sets a HoldStore here, so its own results show this browser's simulated
    // holds. The bridge frame sets none: its storage is not the page's.
    this.holdStore = null;
  }

  /**
   * Mark each shelter this browser holds simulated space at (ADR-024).
   *
   * :param result: A ShelterResult.
   * :return: The same result, with demoHold on held shelters.
   */
  withHolds(result) {
    if (!this.holdStore) return result;
    const state = this.holdStore.read();
    for (const shelter of result.shelters) {
      const heldSpaces = heldAt(state, shelter.shelterId);
      if (heldSpaces > 0) shelter.demoHold = { heldSpaces, simulated: true };
    }
    return result;
  }

  /**
   * The index of real California places, built on first use. ShelterFind lists no real
   * shelters yet (no live source is approved), but a real place still resolves, so the
   * answer can say so plainly instead of "not recognized".
   *
   * :return: The PlaceIndex.
   */
  places() {
    if (!this.placeIndex) this.placeIndex = new PlaceIndex(censusPlaces());
    return this.placeIndex;
  }

  /**
   * Find open shelters near a location.
   *
   * :param location: A demo location id, a place name, or a sentence naming one.
   * :param needs: {maxDistanceKm, pets, accessible}; pets and accessible are "ANY" or
   *   "REQUIRED".
   * :return: A ShelterResult. Never throws for bad input: unresolved input is UNKNOWN.
   */
  findOpenShelters(location, needs = {}) {
    const result = this.withHolds(findOpenShelters(location, { ...needs, placeIndex: this.places() }));
    this.lastResult = result;
    for (const listener of this.listeners) listener(result);
    return result;
  }

  /**
   * One shelter's published details.
   *
   * :param shelterId: The shelter id.
   * :return: A ShelterResult with zero or one shelter.
   */
  getShelterDetails(shelterId) {
    return this.withHolds(getShelterDetails(shelterId));
  }

  /**
   * One shelter's published capacity and its age.
   *
   * :param shelterId: The shelter id.
   * :return: A CapacityCheck.
   */
  checkPublishedCapacity(shelterId) {
    return checkPublishedCapacity(shelterId);
  }

  /**
   * Find the demo place a query names, if any.
   *
   * :param query: A demo id, a demo place name, or a sentence naming one.
   * :return: The location id, or "".
   */
  resolveDemoLocation(query) {
    return resolveLocation(query).location?.locationId || "";
  }

  /**
   * List the demonstration locations ShelterFind has fixture data for.
   *
   * :return: {mode, note, locations}.
   */
  listDemoLocations() {
    return {
      mode: "fixture",
      note: "Fictional demonstration locations with synthetic shelter lists. ShelterFind is not an official shelter service and reserves nothing.",
      locations: listDemoLocations().map(({ locationId, name, label, county }) => ({ locationId, name, label, county })),
    };
  }

  /**
   * Be told about every new search, so the page can show results the assistant fetched.
   *
   * :param listener: Called with each ShelterResult.
   */
  onResult(listener) {
    this.listeners.add(listener);
  }
}

/**
 * The single page object, shared by the page script and the actions modules.
 */
export class App {
  static page = new ShelterFindPage();
}
