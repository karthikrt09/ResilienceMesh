// Place search shared by every site (ADR-018): typing "demo" lists the fictional demo places
// (synthetic data); anything else searches the real California places (live data). The
// search box this file once drew was replaced by the suggestions in the ask box
// (shared/js/ask-suggest.js, ADR-026), which use this search.
import { normalizeText } from "./place-search.js";


/**
 * The words "demo" and "fictional" switch a query to the demo places.
 *
 * :param query: Typed text.
 * :return: {demo, rest}: whether demo places were asked for, and the remaining words.
 */
export function parseQuery(query) {
  const words = normalizeText(query).split(" ").filter(Boolean);
  const isDemoWord = (word) => word === "demo" || word === "fictional";
  // "dem" on its own already means demo: no California place name starts that way.
  const demo = words.some(isDemoWord) || (words.length === 1 && words[0] === "dem");
  const rest = demo ? words.filter((word) => !isDemoWord(word) && word !== "dem").join(" ") : words.join(" ");
  return { demo, rest };
}

/**
 * Rank places for a query: names that start with it, then a word that starts with it, then
 * any other match in the name or county.
 *
 * :param query: Typed text.
 * :param places: [{id, name, county, kind}], demo places with kind "demo".
 * :param options: {featuredIds, limit}.
 * :return: {demo, rest, items, total}: the places to show and how many matched.
 */
export function searchPlaces(query, places, { featuredIds = [], limit = 8 } = {}) {
  const { demo, rest } = parseQuery(query);
  const pool = places.filter((place) => (place.kind === "demo") === demo);
  if (!rest) {
    const items = demo ? pool : featuredIds.map((id) => pool.find((place) => place.id === id)).filter(Boolean);
    return { demo, rest, items: items.slice(0, demo ? pool.length : limit), total: demo ? pool.length : places.length };
  }
  const scored = [];
  for (const place of pool) {
    const name = normalizeText(place.name);
    const all = `${name} ${normalizeText(place.county)} county`;
    let score = -1;
    if (name.startsWith(rest)) score = 0;
    else if (` ${name}`.includes(` ${rest}`)) score = 1;
    else if (all.includes(rest)) score = 2;
    if (score >= 0) scored.push({ place, score });
  }
  scored.sort((a, b) => a.score - b.score || (a.place.kind === "city" ? 0 : 1) - (b.place.kind === "city" ? 0 : 1) || a.place.name.length - b.place.name.length || a.place.name.localeCompare(b.place.name));
  return { demo, rest, items: scored.slice(0, limit).map((entry) => entry.place), total: scored.length };
}
