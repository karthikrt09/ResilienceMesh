// Renders a ShelterResult for people. Builds elements with textContent only (no HTML
// strings), so it works under the runtime's Trusted Types policy and cannot inject markup.
// Shared by ShelterFind and ResilienceMesh (tools/sync.mjs copies it), so both sites word
// shelters the same way.

/**
 * Plain-language headline and explanation for each outcome. NO_PUBLISHED_MATCH never
 * reads as "no shelters", and UNKNOWN never reads as "no shelter needed".
 */
export const OUTCOME_TEXT = {
  RESULTS: {
    headline: "Open shelters on the published list",
    detail: "These shelters were open on the list at the time shown. Call ahead: status and space change quickly. Nothing has been reserved.",
  },
  NO_PUBLISHED_MATCH: {
    headline: "No published match",
    detail: "No open shelter on the published list matches this search. That does not mean there are none: check your county's official shelter list or call 211.",
  },
  UNKNOWN: {
    headline: "Unknown — shelters cannot be listed",
    detail: "ShelterFind cannot list shelters for this search. Check your county's official shelter list or call 211.",
  },
};

/**
 * Plain-language reasons for UNKNOWN.
 */
export const SHELTER_REASON_TEXT = {
  LOCATION_UNRESOLVED: "The location was not recognized. Choose a demo place.",
  LOCATION_AMBIGUOUS: "The request named more than one location.",
  OUT_OF_COVERAGE: "No shelter list ShelterFind knows covers this location.",
  SOURCE_STALE: "The shelter list for this area is out of date.",
  SOURCE_UNAVAILABLE: "The shelter list could not be reached.",
  MALFORMED_RESPONSE: "The shelter list returned data that could not be read.",
  LIVE_SOURCE_NOT_ENABLED: "This is a real place, and ShelterFind has no live shelter source enabled yet.",
  SHELTER_NOT_FOUND: "No shelter with that id is on any list ShelterFind knows.",
};

const YES_NO = { YES: "yes", NO: "no", UNKNOWN: "unknown" };

/**
 * Format an ISO time for display in UTC, or "not stated".
 *
 * :param iso: An ISO 8601 time, or undefined.
 * :return: Readable text.
 */
export function formatShelterTime(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "not stated";
  return `${new Date(ms).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

/**
 * Words for a capacity block. UNKNOWN is never zero or full.
 *
 * :param capacity: {state, published, population, asOf}.
 * :return: Readable text.
 */
export function capacityText(capacity) {
  if (!capacity || capacity.state === "UNKNOWN") return "Capacity unknown — call ahead";
  const occupied = capacity.population !== undefined ? `${capacity.population} of ${capacity.published} published spaces in use` : `${capacity.published} published spaces`;
  const when = `as of ${formatShelterTime(capacity.asOf)}`;
  return capacity.state === "STALE" ? `Old figure: ${occupied}, ${when}` : `${occupied}, ${when}`;
}

/**
 * Create an element with optional class and text.
 *
 * :param doc: The document.
 * :param tag: The tag name.
 * :param className: The class, or "".
 * :param text: The text, or undefined.
 * :return: The element.
 */
function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Render the list of shelters.
 *
 * :param doc: The document.
 * :param shelters: ShelterResult shelters.
 * :return: The list element.
 */
export function shelterList(doc, shelters) {
  const list = el(doc, "ul", "shelters");
  for (const shelter of shelters) {
    const item = el(doc, "li", "shelter");
    item.dataset.shelterId = shelter.shelterId;
    item.append(el(doc, "h4", "", shelter.name));
    const distance = shelter.distanceKm !== undefined ? `${shelter.distanceKm} km away · ` : "";
    item.append(el(doc, "p", "", `${distance}${shelter.address}`));
    const facts = el(doc, "ul", "shelter-facts");
    const capacityState = (shelter.capacity?.state || "UNKNOWN").toLowerCase();
    facts.append(
      el(doc, "li", `fact ${/^open$/i.test(shelter.publishedStatus) ? "fact-known" : "fact-no"}`, shelter.publishedStatus),
      el(doc, "li", `fact fact-${capacityState}`, capacityText(shelter.capacity)),
      el(doc, "li", `fact fact-${shelter.pets.toLowerCase()}`, `Pets: ${YES_NO[shelter.pets] || "unknown"}`),
      el(doc, "li", `fact fact-${shelter.accessible.toLowerCase()}`, `Accessible: ${YES_NO[shelter.accessible] || "unknown"}`),
    );
    if (shelter.demoHold?.heldSpaces > 0) {
      facts.append(el(doc, "li", "fact fact-sim", `Simulated hold in this browser: ${shelter.demoHold.heldSpaces} space${shelter.demoHold.heldSpaces === 1 ? "" : "s"}`));
    }
    item.append(facts);
    const updated = shelter.statusUpdatedAt ? ` Status updated ${formatShelterTime(shelter.statusUpdatedAt)}.` : "";
    item.append(el(doc, "p", "hint small", `Id ${shelter.shelterId}. Operator: ${shelter.operator}.${updated} Source: ${shelter.sourceName}.`));
    list.append(item);
  }
  return list;
}

/**
 * Render a sources table.
 *
 * :param doc: The document.
 * :param sources: SourceRefs.
 * :return: The scrolling wrapper.
 */
export function sourcesTable(doc, sources) {
  const table = el(doc, "table", "sources");
  const head = el(doc, "tr");
  for (const label of ["Source", "Source updated", "Retrieved", "Mode", "Freshness"]) head.append(el(doc, "th", "", label));
  table.append(head);
  for (const source of sources) {
    const row = el(doc, "tr");
    row.append(
      el(doc, "td", "source-name", source.name),
      el(doc, "td", "", formatShelterTime(source.updatedAt)),
      el(doc, "td", "", formatShelterTime(source.retrievedAt)),
      el(doc, "td", `mode mode-${source.mode}`, source.mode.toUpperCase()),
      el(doc, "td", `freshness freshness-${source.freshness}`, source.freshness),
    );
    table.append(row);
  }
  const scroll = el(doc, "div", "table-scroll");
  // A table wider than a phone scrolls sideways; keyboard users can focus it to scroll.
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "Shelter sources and freshness (scrolls sideways on small screens)");
  scroll.append(table);
  return scroll;
}

/**
 * Render a ShelterResult into a container, replacing what it held.
 *
 * :param container: The element to fill.
 * :param result: The ShelterResult.
 */
export function renderShelterResult(container, result) {
  const doc = container.ownerDocument;
  container.replaceChildren();
  container.dataset.outcome = result.outcome;
  const words = OUTCOME_TEXT[result.outcome] || OUTCOME_TEXT.UNKNOWN;

  const badge = el(doc, "p", `status-badge status-${result.outcome.toLowerCase()}`);
  badge.append(el(doc, "span", "status-code", result.outcome), el(doc, "span", "status-headline", words.headline));
  container.append(badge, el(doc, "p", "status-detail", words.detail));

  const where = result.location?.resolved ? result.location.label : `Unresolved: “${result.query.text}”`;
  const needs = [];
  if (result.query.needs.pets === "REQUIRED") needs.push("pets");
  if (result.query.needs.accessible === "REQUIRED") needs.push("accessible");
  container.append(el(doc, "p", "result-location", `Location: ${where} · within ${result.query.maxDistanceKm} km${needs.length ? ` · needs: ${needs.join(", ")}` : ""}`));

  if (result.unknownReasons.length) {
    const list = el(doc, "ul", "unknown-reasons");
    for (const reason of result.unknownReasons) list.append(el(doc, "li", "", `${reason}: ${SHELTER_REASON_TEXT[reason] || "Reason not described."}`));
    container.append(el(doc, "h3", "", "Why unknown"), list);
  }
  if (result.note) container.append(el(doc, "p", "note", result.note));

  if (result.shelters.length) {
    container.append(el(doc, "h3", "", "Shelters"), shelterList(doc, result.shelters));
  }

  if (result.sources.length) {
    container.append(el(doc, "h3", "", "Sources and freshness"), sourcesTable(doc, result.sources));
  }
  if (result.mode === "fixture") {
    container.append(el(doc, "p", "note", `Fixture scenario time: ${formatShelterTime(result.scenarioTime)}. Freshness is judged against that time.`));
  }
  container.append(el(doc, "p", "disclaimer", result.disclaimer));
}
