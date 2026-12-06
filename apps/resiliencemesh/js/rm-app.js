// ResilienceMesh's page object. The page's form and the assistant's actions
// (site-actions.js) call these methods. No DOM access here, so Node tests import it.
import { DEFAULT_QUESTION, DEMO_PLACES, FIRESCAN, LIVE_PLACES, SHELTERFIND } from "./config.js";
import { censusPlaces, PlaceIndex } from "./place-search.js";

// Every California Census place, for the place search. ResilienceMesh only suggests places
// and sends the chosen one's id; FireScan does the check (ADR-018).
// Featured places that are not Census places (Big Sur, Idyllwild) are added.
const census = censusPlaces();
const censusIds = new Set(census.map((place) => place.placeId));
const REAL_PLACES = new PlaceIndex([
  ...census,
  ...LIVE_PLACES.filter((place) => !censusIds.has(place.locationId))
    .map((place) => ({ placeId: place.locationId, name: place.name, county: place.county, kind: "town" })),
]);

/**
 * Official resources shown with every answer. ResilienceMesh is not an emergency service.
 */
export const OFFICIAL_GUIDANCE = {
  emergency: "If you are in immediate danger, call 911 and follow instructions from local authorities.",
  notice: "ResilienceMesh is a demonstration, not an official emergency-warning service. Demo places use synthetic fixture data; shelters are synthetic and nothing is reserved. For real shelters, use your county's official list or call 211.",
  resources: [
    { name: "California Governor's Office of Emergency Services (Cal OES)", url: "https://www.caloes.ca.gov/" },
    { name: "CAL FIRE", url: "https://www.fire.ca.gov/" },
    { name: "Ready.gov — Wildfires", url: "https://www.ready.gov/wildfires" },
  ],
  // Partner agent websites ResilienceMesh may ask, with the visitor's consent.
  partners: [
    { name: FIRESCAN.label, url: new URL("./", FIRESCAN.networkUrl).href, offers: "Wildfire evacuation risk signals for California places, with sources and freshness." },
    { name: SHELTERFIND.label, url: new URL("./", SHELTERFIND.networkUrl).href, offers: "Open emergency shelters near a demo place, asked only when FireScan reports a risk signal. Reserves nothing." },
  ],
};

/**
 * The question the page sends, kept under the consent card's 140 visible characters.
 */
export const MAX_REQUEST_CHARS = 140;

export class ResilienceMeshPage {
  constructor() {
    this.selected = null;
  }

  /**
   * Choose a place by id: a demo place, or any real California place.
   *
   * :param locationId: A DEMO_PLACES id or a real place id (live-…).
   * :return: {ok: true, place} or {ok: false, reason}.
   */
  selectPlace(locationId) {
    let place = [...DEMO_PLACES, ...LIVE_PLACES].find((candidate) => candidate.locationId === locationId);
    const real = !place && REAL_PLACES.byId.get(locationId);
    if (real) place = { locationId: real.placeId, name: real.name, label: real.label, live: true };
    if (!place) return { ok: false, reason: "Unknown place." };
    this.selected = place;
    return { ok: true, place: { ...place } };
  }

  /**
   * Find the real California place typed text names (no network).
   *
   * :param text: A name, "name, county" or a suggestion label.
   * :return: {ok: true, locationId, label} or {ok: false, reason}.
   */
  findRealPlace(text) {
    const found = REAL_PLACES.find(text);
    if (!found.place) return { ok: false, reason: found.reason };
    return { ok: true, locationId: found.place.placeId, label: found.place.label };
  }

  /**
   * Every real place, for search suggestions.
   *
   * :return: [{locationId, name, county, label, kind: "city"|"community"|"town"}], sorted by label.
   */
  listAllRealPlaces() {
    return REAL_PLACES.places
      .map((place) => ({ locationId: place.placeId, name: place.name, county: place.county, label: place.label, kind: place.kind }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  /**
   * Build the message the page sends to the assistant for a place and question.
   *
   * :param question: The visitor's question (defaults to the standard one).
   * :return: The message text, at most MAX_REQUEST_CHARS characters.
   */
  composeRequest(question) {
    const place = this.selected || DEMO_PLACES[0];
    const asked = String(question || DEFAULT_QUESTION).trim().replace(/\s+/g, " ") || DEFAULT_QUESTION;
    // A real place asks FireScan's live check (ADR-017); a demo place its fixture check.
    const suffix = place.live
      ? ` Live check, real place: ${place.name} (${place.locationId}).`
      : ` Location: ${place.name} (${place.locationId}).`;
    const room = MAX_REQUEST_CHARS - suffix.length;
    const trimmed = asked.length > room ? `${asked.slice(0, room - 1)}…` : asked;
    return `${trimmed}${suffix}`;
  }

  /**
   * Read the selected place and the demonstration places.
   *
   * :return: Plain JSON data.
   */
  getSelectedLocation() {
    return {
      selected: this.selected ? { ...this.selected } : null,
      places: DEMO_PLACES.map((place) => ({ ...place })),
      livePlaces: LIVE_PLACES.map((place) => ({ ...place })),
      note: "places are fictional demonstration places (synthetic data); livePlaces are featured real places, and any other California city or census-designated community can be searched by name. FireScan checks real places against live official data. No visitor location or personal data is collected.",
    };
  }

  /**
   * Read the official guidance shown with every answer.
   *
   * :return: The guidance.
   */
  getOfficialGuidance() {
    return JSON.parse(JSON.stringify(OFFICIAL_GUIDANCE));
  }
}

export class App {
  static page = new ResilienceMeshPage();
}
