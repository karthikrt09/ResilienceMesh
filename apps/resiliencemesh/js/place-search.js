// Find a real California place by id, name or a sentence naming it. Shared by FireScan
// (which checks the place) and ResilienceMesh (which only suggests places and sends the
// chosen one's id). The data is ./ca-places.js, generated from official public-domain
// layers by tools/build-ca-places.mjs (ADR-018). No geocoding service is called.
import { CA_PLACE_ROWS, CA_PLACES_SOURCE } from "./ca-places.js";

export { CA_PLACES_SOURCE };

/**
 * Lowercase, drop accents, turn everything but letters and digits into single spaces.
 *
 * :param text: Any text.
 * :return: The normalized text.
 */
export function normalizeText(text) {
  return keepCaseText(text).toLowerCase();
}

/**
 * As normalizeText, but keeping capital letters.
 *
 * :param text: Any text.
 * :return: The normalized text, case kept.
 */
function keepCaseText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim();
}

/**
 * Whether the words at a position of the visitor's text are capitalized wherever the
 * official name's words are, so "Likely" or "Orange" name a place but "likely" and
 * "orange" in a sentence do not.
 *
 * :param cased: The text, normalized with case kept and padded with spaces.
 * :param index: Where the name starts in the lowercase copy (same positions).
 * :param officialWords: The official name's words, case kept.
 * :return: True when the capitals match.
 */
function capitalizedAt(cased, index, officialWords) {
  const typed = cased.slice(index, index + officialWords.join(" ").length).split(" ");
  return officialWords.every((word, i) => !/^[A-Z]/.test(word) || /^[A-Z0-9]/.test(typed[i] || ""));
}

/**
 * The names a place answers to: "El Paso de Robles (Paso Robles)" is also "Paso Robles".
 *
 * :param name: The official name.
 * :return: The normalized names, longest first.
 */
function aliasesOf(name) {
  const names = [name];
  const inner = name.match(/^(.*?)\s*\((.+)\)$/);
  if (inner) names.push(inner[1], inner[2]);
  return [...new Set(names.map(keepCaseText).filter(Boolean))].sort((a, b) => b.length - a.length);
}

/**
 * The place list label: "Paradise, Butte County".
 *
 * :param place: {name, county}.
 * :return: The label.
 */
export function placeLabel(place) {
  return `${place.name}, ${place.county} County`;
}

/**
 * Every California Census place, as objects.
 *
 * :return: [{placeId, name, county, lat, lon, kind: "city"|"community", geoid}].
 */
export function censusPlaces() {
  return CA_PLACE_ROWS.map(([placeId, name, county, lat, lon, isCity, geoid]) => ({
    placeId, name, county, lat, lon, kind: isCity ? "city" : "community", geoid,
  }));
}

/**
 * An index over places, for exact lookups and for finding the place a sentence names.
 */
export class PlaceIndex {
  /**
   * :param places: [{placeId, name, county, ...}]: Census places and any extras.
   */
  constructor(places) {
    this.places = places.map((place) => {
      const cased = aliasesOf(place.name);
      return { ...place, label: placeLabel(place), casedAliases: cased, aliases: cased.map((alias) => alias.toLowerCase()) };
    });
    this.byId = new Map(this.places.map((place) => [place.placeId, place]));
    this.counties = [...new Set(this.places.map((place) => normalizeText(place.county)))].sort((a, b) => b.length - a.length);
  }

  /**
   * Find the place a query names.
   *
   * Order: a place id in the text; the whole query equal to a name, "name, county" or the
   * label, in any letter case; then names that appear in a sentence as whole, capitalized
   * words, after "<county> County" phrases are taken out (they name counties, and are used
   * only to choose between same-named places). When
   * one name belongs to several places, the one incorporated city among them is chosen if
   * there is exactly one; otherwise the query is ambiguous. A query naming a demo place
   * (an id starting "demo-") is not about a real place.
   *
   * :param query: Text from a person or an agent.
   * :return: {place} or {reason: "LOCATION_UNRESOLVED" | "LOCATION_AMBIGUOUS"}.
   */
  find(query) {
    const raw = String(query || "");
    for (const id of raw.toLowerCase().match(/\blive-[a-z0-9-]*[a-z0-9]/g) || []) {
      if (this.byId.has(id)) return { place: this.byId.get(id) };
    }
    if (/\bdemo-[a-z0-9-]+/i.test(raw)) return { reason: "LOCATION_UNRESOLVED" };
    const text = normalizeText(raw);
    if (!text) return { reason: "LOCATION_UNRESOLVED" };

    const exact = this.places.filter((place) => {
      const county = normalizeText(place.county);
      return place.aliases.some((alias) => text === alias || text === `${alias} ${county}` || text === `${alias} ${county} county`);
    });
    if (exact.length) return this.choose(exact);

    // Blank out "<county> County" phrases in both copies, keeping positions aligned.
    let rest = ` ${text} `;
    let cased = ` ${keepCaseText(raw)} `;
    const mentioned = new Set();
    for (const county of this.counties) {
      const phrase = ` ${county} county `;
      for (let at = rest.indexOf(phrase); at !== -1; at = rest.indexOf(phrase)) {
        mentioned.add(county);
        const blank = ` ${"_".repeat(phrase.length - 2)} `;
        rest = rest.slice(0, at) + blank + rest.slice(at + phrase.length);
        cased = cased.slice(0, at) + blank + cased.slice(at + phrase.length);
      }
    }
    const hits = [];
    for (const place of this.places) {
      place.aliases.some((name, i) => {
        for (let at = rest.indexOf(` ${name} `); at !== -1; at = rest.indexOf(` ${name} `, at + 1)) {
          if (capitalizedAt(cased, at + 1, place.casedAliases[i].split(" "))) {
            hits.push({ place, alias: name });
            return true;
          }
        }
        return false;
      });
    }
    // "Paradise Park" also contains "Paradise": keep the longer name.
    let found = hits.filter((hit) => !hits.some((other) => other.alias !== hit.alias && other.alias.includes(hit.alias)));
    if (mentioned.size) {
      const inCounty = found.filter((hit) => mentioned.has(normalizeText(hit.place.county)));
      if (inCounty.length) found = inCounty;
    }
    if (!found.length) return { reason: "LOCATION_UNRESOLVED" };
    return this.choose(found.map((hit) => hit.place));
  }

  /**
   * Choose between candidate places.
   *
   * :param candidates: Places that match.
   * :return: {place} or {reason}.
   */
  choose(candidates) {
    const unique = [...new Set(candidates)];
    if (unique.length === 1) return { place: unique[0] };
    const names = new Set(unique.map((place) => place.name));
    if (names.size === 1) {
      const cities = unique.filter((place) => place.kind === "city");
      if (cities.length === 1) return { place: cities[0] };
    }
    return { reason: "LOCATION_AMBIGUOUS" };
  }
}
