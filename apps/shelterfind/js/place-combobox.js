// A place search box with a branded suggestion list, shared by FireScan and ResilienceMesh
// (ADR-018). One box for every place: typing "demo" lists the fictional demo places
// (synthetic data); anything else searches the real California places (live data).
// Accessible: the WAI-ARIA combobox pattern (listbox popup, active descendant, arrow keys,
// Enter, Escape), and the list never takes focus away from the box.
import { normalizeText } from "./place-search.js";

const KIND_TEXT = { demo: "Demo", city: "City", community: "Community", town: "Town", coords: "Coordinates" };
const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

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

/**
 * The text a chosen place shows in the box.
 *
 * :param place: {name, county, kind}.
 * :return: "Demo · Cedar Hollow (fictional), Ventura County" or "Porterville, Tulare County".
 */
export function displayText(place) {
  const base = `${place.name}${place.kind === "demo" && !/fictional/i.test(place.name) ? " (fictional)" : ""}, ${place.county} County`;
  return place.kind === "demo" ? `Demo · ${base}` : base;
}

/**
 * The search box and its suggestion list.
 */
export class PlaceCombobox {
  /**
   * :param options: {input, list, places, featuredIds, allowCoordinates, onChange, limit}.
   *   places: [{id, name, county, kind: "demo"|"city"|"community"|"town"}].
   *   onChange(place|null): called when a place is chosen, or the text no longer is one.
   */
  constructor({ input, list, places, featuredIds = [], allowCoordinates = false, onChange = () => {}, limit = 8 }) {
    this.input = input;
    this.list = list;
    this.places = places;
    this.byId = new Map(places.map((place) => [place.id, place]));
    this.featuredIds = featuredIds;
    this.allowCoordinates = allowCoordinates;
    this.onChange = onChange;
    this.limit = limit;
    this.selected = null;
    this.items = [];
    this.active = -1;
    this.doc = input.ownerDocument;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", list.id);
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    list.setAttribute("role", "listbox");
    list.hidden = true;
    input.addEventListener("input", () => {
      this.selected = null;
      this.onChange(null);
      this.open();
    });
    input.addEventListener("focus", () => {
      input.select();
      this.open();
    });
    input.addEventListener("click", () => this.open());
    input.addEventListener("blur", () => this.close());
    input.addEventListener("keydown", (event) => this.onKey(event));
    // Keep focus in the box while the pointer picks an option.
    list.addEventListener("mousedown", (event) => event.preventDefault());
    list.addEventListener("click", (event) => {
      const option = event.target.closest("[data-index]");
      if (option) this.choose(Number(option.dataset.index));
    });
  }

  /**
   * Choose a place by id, as if picked from the list.
   *
   * :param id: A place id.
   * :return: True when the id is known.
   */
  select(id) {
    const place = this.byId.get(id);
    if (!place) return false;
    this.selected = place;
    this.input.value = displayText(place);
    this.close();
    this.onChange(place);
    return true;
  }

  /**
   * Open the list and show the suggestions for the current text.
   */
  open() {
    const text = this.input.value;
    const showAll = this.selected && this.input.value === displayText(this.selected);
    const found = searchPlaces(showAll ? "" : text, this.places, { featuredIds: this.featuredIds, limit: this.limit });
    const coordinates = this.allowCoordinates && COORDS.exec(text);
    this.items = [];
    if (coordinates) this.items.push({ id: `coords:${coordinates[1]},${coordinates[2]}`, kind: "coords", name: `${coordinates[1]}, ${coordinates[2]}`, county: "", coordinates: true });
    this.items.push(...found.items);
    this.active = this.items.length ? 0 : -1;
    this.render(found, showAll ? "" : found.rest);
    this.list.hidden = false;
    this.input.setAttribute("aria-expanded", "true");
    this.updateActive();
  }

  /**
   * Close the list.
   */
  close() {
    this.list.hidden = true;
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
  }

  /**
   * Handle the box's keys.
   *
   * :param event: The keydown event.
   */
  onKey(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (this.list.hidden) return this.open();
      if (!this.items.length) return undefined;
      const step = event.key === "ArrowDown" ? 1 : -1;
      this.active = (this.active + step + this.items.length) % this.items.length;
      this.updateActive();
    } else if (event.key === "Enter" && !this.list.hidden && this.active >= 0 && !this.isChosen()) {
      event.preventDefault();
      this.choose(this.active);
    } else if (event.key === "Escape" && !this.list.hidden) {
      event.preventDefault();
      this.close();
    } else if (event.key === "Tab") {
      this.close();
    }
    return undefined;
  }

  /**
   * Whether the box shows the chosen place unchanged.
   *
   * :return: True when Enter should submit rather than choose.
   */
  isChosen() {
    return Boolean(this.selected && this.input.value === displayText(this.selected));
  }

  /**
   * Choose the item at an index of the shown list.
   *
   * :param index: The index.
   */
  choose(index) {
    const item = this.items[index];
    if (!item) return;
    if (item.coordinates) {
      this.selected = null;
      this.input.value = item.name;
      this.close();
      this.onChange(item);
      return;
    }
    this.select(item.id);
  }

  /**
   * Mark the active option.
   */
  updateActive() {
    for (const element of this.list.querySelectorAll("[role=option]")) {
      const on = Number(element.dataset.index) === this.active;
      element.classList.toggle("is-active", on);
      element.setAttribute("aria-selected", String(on));
      if (on) {
        this.input.setAttribute("aria-activedescendant", element.id);
        element.scrollIntoView?.({ block: "nearest" });
      }
    }
  }

  /**
   * Draw the list.
   *
   * :param found: The search result.
   * :param rest: The words to highlight.
   */
  render(found, rest) {
    const doc = this.doc;
    const make = (tag, className, text) => {
      const element = doc.createElement(tag);
      if (className) element.className = className;
      if (text !== undefined) element.textContent = text;
      return element;
    };
    const children = [];
    const heading = found.demo
      ? "Demo places · fictional, synthetic data"
      : this.items.some((item) => item.coordinates) ? "Coordinates · live official data"
        : rest ? `Real places · live official data` : "Featured real places · live official data";
    const head = make("li", "pc-head", heading);
    head.setAttribute("role", "presentation");
    children.push(head);
    this.items.forEach((item, index) => {
      const option = make("li", `pc-option pc-${item.kind}`);
      option.id = `${this.list.id}-${index}`;
      option.setAttribute("role", "option");
      option.dataset.index = String(index);
      if (!item.coordinates) option.dataset.placeId = item.id;
      const badge = make("span", `pc-badge pc-badge-${item.kind}`, KIND_TEXT[item.kind] || "Place");
      badge.setAttribute("aria-hidden", "true");
      const body = make("span", "pc-body");
      const name = make("span", "pc-name");
      const plain = item.coordinates ? `Check ${item.name}` : item.name;
      const at = rest ? normalizeText(plain).indexOf(rest) : -1;
      // Accents aside, normalizing keeps positions for these names; highlight when it lines up.
      if (at >= 0 && normalizeText(plain.slice(at, at + rest.length)) === rest) {
        name.append(plain.slice(0, at), make("mark", "", plain.slice(at, at + rest.length)), plain.slice(at + rest.length));
      } else {
        name.textContent = plain;
      }
      const meta = make("span", "pc-meta", item.coordinates ? "A point in California" : `${item.county} County`);
      body.append(name, meta);
      const data = make("span", `pc-data ${item.kind === "demo" ? "pc-data-demo" : "pc-data-live"}`, item.kind === "demo" ? "Synthetic" : "Live data");
      option.append(badge, body, data);
      option.setAttribute("aria-label", `${KIND_TEXT[item.kind] || "Place"}: ${plain}${item.county ? `, ${item.county} County` : ""}. ${item.kind === "demo" ? "Synthetic demo data" : "Live official data"}.`);
      children.push(option);
    });
    if (!this.items.length) {
      const empty = make("li", "pc-empty", found.demo ? "No demo place matches. The demo places are Cedar Hollow, Laurel Flats, Granite Gap and Dry Creek Bend." : "No California city or community matches yet. Check the spelling, or add the county.");
      empty.setAttribute("role", "presentation");
      children.push(empty);
    }
    const more = found.total - found.items.length;
    const tip = found.demo
      ? "Demo places give the same answer every time."
      : more > 0 && rest ? `${more.toLocaleString("en-US")} more · keep typing` : "Type demo for the fictional demo places";
    const foot = make("li", "pc-foot");
    foot.setAttribute("role", "presentation");
    foot.append(make("span", "", tip), make("span", "pc-keys", "↑↓ move · Enter choose · Esc close"));
    children.push(foot);
    this.list.replaceChildren(...children);
  }
}
