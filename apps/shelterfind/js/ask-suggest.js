// Place suggestions inside the assistant's chat box (ADR-026), shared by every site.
//
// The chat box is the runtime's own input (#ns-input); this module only adds a suggestion
// list beside it from page code, so the runtime stays unchanged. While the visitor types a
// question, the place words at its end ("... near para") are matched against the site's
// places. Picking one replaces the text with an exact question the site composes (with the
// place id), so the assistant and the page agree on the place. Free text still works.
//
// Accessible: the WAI-ARIA combobox pattern on the chat box (listbox popup, active
// descendant, arrow keys, Enter to pick, Escape to close); the list never takes focus.
import { searchPlaces } from "./place-combobox.js";
import { normalizeText } from "./place-search.js";

const KIND_TEXT = { demo: "DEMO", city: "LIVE", community: "LIVE", town: "LIVE" };
// Words after which the rest of a question names a place.
const PLACE_WORDS = new Set(["near", "in", "at", "for", "around", "of", "about", "by"]);

/**
 * The words of a question that may name a place: those after its last "near", "in", "at"
 * and similar, else the whole text when it is short. "demo" anywhere asks for demo places.
 *
 * :param text: The typed question.
 * :return: The query for searchPlaces ("" when the text names no place yet).
 */
export function placeQuery(text) {
  const words = normalizeText(String(text || "")).split(" ").filter(Boolean);
  if (!words.length) return "";
  const demo = words.includes("demo") || words.includes("fictional");
  let last = -1;
  words.forEach((word, index) => { if (PLACE_WORDS.has(word)) last = index; });
  const tail = last >= 0 ? words.slice(last + 1) : words.length <= 3 ? words : [];
  const rest = tail.filter((word) => word !== "demo" && word !== "fictional" && word !== "me" && word !== "here");
  if (demo) return `demo ${rest.join(" ")}`.trim();
  const query = rest.join(" ");
  return query.length >= 2 ? query : "";
}

/**
 * The places to suggest for a query: matching demo places first, then real places. "demo"
 * on its own lists every demo place.
 *
 * :param query: From placeQuery.
 * :param places: [{id, name, county, kind}].
 * :param options: {featuredIds, limit}.
 * :return: The places.
 */
export function suggestPlaces(query, places, { featuredIds = [], limit = 6 } = {}) {
  if (!query) return [];
  const demoOnly = query === "demo" || query.startsWith("demo ");
  const demo = searchPlaces(demoOnly ? query : `demo ${query}`, places, { limit }).items;
  if (demoOnly) return demo;
  const real = searchPlaces(query, places, { featuredIds, limit }).items;
  return [...demo, ...real].slice(0, limit);
}

/**
 * The suggestion list under (or above) the chat box.
 */
export class AskSuggest {
  /**
   * :param options: {input, list, places, featuredIds, compose, limit}.
   *   input: the runtime's chat input. list: an empty <ul> with an id, placed by the page.
   *   places: [{id, name, county, kind: "demo"|"city"|"community"|"town"}].
   *   compose(place): the exact question to put in the box for a place.
   */
  constructor({ input, list, places, featuredIds = [], compose, limit = 6 }) {
    this.input = input;
    this.list = list;
    this.places = places;
    this.byId = new Map(places.map((place) => [place.id, place]));
    this.featuredIds = featuredIds;
    this.compose = compose;
    this.limit = limit;
    this.items = [];
    this.active = -1;
    this.chosen = null;
    this.doc = input.ownerDocument;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", list.id);
    input.setAttribute("autocomplete", "off");
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Matching places");
    list.hidden = true;
    input.addEventListener("input", () => this.open());
    input.addEventListener("blur", () => this.close());
    // Capture on the parent, so Enter that picks a place never reaches the runtime's own
    // Enter-to-send handler on the input.
    input.parentElement.addEventListener("keydown", (event) => {
      if (event.target === input) this.onKey(event);
    }, true);
    list.addEventListener("mousedown", (event) => event.preventDefault());
    list.addEventListener("click", (event) => {
      const option = event.target.closest("[data-index]");
      if (option) this.choose(Number(option.dataset.index));
    });
  }

  /**
   * Show the places the box's text may name, or close the list.
   */
  open() {
    const text = this.input.value;
    if (this.chosen && text === this.chosen.text) return this.close();
    const query = placeQuery(text);
    if (!query) return this.close();
    this.items = suggestPlaces(query, this.places, { featuredIds: this.featuredIds, limit: this.limit });
    if (!this.items.length) return this.close();
    this.active = 0;
    this.render();
    this.list.hidden = false;
    this.input.setAttribute("aria-expanded", "true");
    this.updateActive();
    return undefined;
  }

  /**
   * Close the list.
   */
  close() {
    this.list.hidden = true;
    this.items = [];
    this.active = -1;
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
  }

  /**
   * Handle the box's keys before the runtime sees them.
   *
   * :param event: The keydown event.
   */
  onKey(event) {
    if (this.list.hidden || !this.items.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === "ArrowDown" ? 1 : -1;
      this.active = (this.active + step + this.items.length) % this.items.length;
      this.updateActive();
    } else if (event.key === "Enter" && !event.isComposing && this.active >= 0) {
      event.preventDefault();
      event.stopPropagation();
      this.choose(this.active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  }

  /**
   * Put the exact question for a place in the box.
   *
   * :param indexOrId: An index of the shown list, or a place id.
   * :return: The place, or null.
   */
  choose(indexOrId) {
    const place = typeof indexOrId === "number" ? this.items[indexOrId] : this.byId.get(indexOrId);
    if (!place) return null;
    const text = this.compose(place);
    this.chosen = { place, text };
    this.input.value = text;
    this.close();
    this.input.focus({ preventScroll: true });
    return place;
  }

  /**
   * Compose the chosen place's question again (the page's options changed), if the visitor
   * has not edited it. Focus stays where it is.
   */
  recompose() {
    if (!this.chosen || this.input.value !== this.chosen.text) return;
    this.chosen.text = this.compose(this.chosen.place);
    this.input.value = this.chosen.text;
  }

  /**
   * The place the box's text was composed for, if the visitor has not changed it since.
   *
   * :param text: The text being sent.
   * :return: The place, or null.
   */
  placeFor(text) {
    return this.chosen && this.chosen.text === text ? this.chosen.place : null;
  }

  render() {
    this.list.replaceChildren();
    this.items.forEach((place, index) => {
      const item = this.doc.createElement("li");
      item.id = `${this.list.id}-${index}`;
      item.setAttribute("role", "option");
      item.dataset.index = String(index);
      item.dataset.placeId = place.id;
      const name = this.doc.createElement("span");
      name.className = "suggest-name";
      name.textContent = place.name;
      const county = this.doc.createElement("small");
      county.textContent = ` · ${place.kind === "demo" ? "fictional · " : ""}${place.county} County`;
      name.append(county);
      const kind = this.doc.createElement("span");
      kind.className = `suggest-kind suggest-${place.kind === "demo" ? "demo" : "live"}`;
      kind.textContent = KIND_TEXT[place.kind] || "LIVE";
      item.append(name, kind);
      this.list.append(item);
    });
  }

  updateActive() {
    [...this.list.children].forEach((item, index) => item.setAttribute("aria-selected", String(index === this.active)));
    if (this.active >= 0) this.input.setAttribute("aria-activedescendant", `${this.list.id}-${this.active}`);
  }
}
