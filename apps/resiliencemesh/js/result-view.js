// Renders FireScan's FireRiskResult inside ResilienceMesh, plus ResilienceMesh's own UNKNOWN
// panel when FireScan gave no usable result. Builds elements with textContent only (no HTML
// strings), so it works under the runtime's Trusted Types policy and cannot inject markup.

/**
 * Plain-language headline and explanation for each status. UNKNOWN never reads as safe,
 * and NO_IDENTIFIED_RISK never says "safe".
 */
export const STATUS_TEXT = {
  RISK_SIGNAL_PRESENT: {
    headline: "Risk signal present",
    detail: "An evacuation zone in the source data covers this location, or part of this place, with an official status. Follow official instructions for your area.",
  },
  NO_IDENTIFIED_RISK: {
    headline: "No identified risk in these sources",
    detail: "The covering zone source answered, is fresh, and flags nothing here. This is not a statement that the area is safe; conditions can change quickly.",
  },
  UNKNOWN: {
    headline: "Unknown — status cannot be determined",
    detail: "The status cannot be determined for this location. Do not assume it is safe. Check official alerts.",
  },
};

/**
 * Plain-language reasons for UNKNOWN.
 */
export const REASON_TEXT = {
  LOCATION_UNRESOLVED: "The location was not recognized. Choose a demo place, or, in live mode, a live place or coordinates.",
  LOCATION_AMBIGUOUS: "The request named more than one location.",
  OUT_OF_COVERAGE: "No evacuation-zone source covers this location. Live mode: the point is outside California, or a county the place touches does not publish evacuation data to the statewide layers.",
  SOURCE_STALE: "The evacuation-zone source is out of date.",
  SOURCE_UNAVAILABLE: "A data source could not be reached.",
  MALFORMED_RESPONSE: "A data source returned data that could not be read.",
  UNRECOGNIZED_STATUS: "A zone has a status FireScan does not recognize.",
};

/**
 * Format an ISO time for display in UTC, or "not stated".
 *
 * :param iso: An ISO 8601 time, or undefined.
 * :return: Readable text.
 */
export function formatTime(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "not stated";
  return `${new Date(ms).toISOString().replace("T", " ").slice(0, 16)} UTC`;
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
 * Render a FireRiskResult into a container, replacing what it held.
 *
 * :param container: The element to fill.
 * :param result: The FireRiskResult.
 */
export function renderRiskResult(container, result, provenance = "") {
  const doc = container.ownerDocument;
  container.replaceChildren();
  container.dataset.status = result.status;
  container.dataset.reason = "";
  const words = STATUS_TEXT[result.status] || STATUS_TEXT.UNKNOWN;

  const badge = el(doc, "p", `status-badge status-${result.status.toLowerCase()}`);
  badge.append(el(doc, "span", "status-code", result.status), el(doc, "span", "status-headline", words.headline));
  container.append(badge);
  container.append(el(doc, "p", "status-detail", words.detail));

  if (result.mode === "live") {
    container.append(el(doc, "p", "mode-banner mode-banner-live", `LIVE · official public data read ${formatTime(result.generatedAt)}. The agencies do not certify it; check the official pages linked below.`));
  }

  const where = result.location?.resolved ? result.location.label : `Unresolved: “${result.query}”`;
  container.append(el(doc, "p", "result-location", `Location: ${where}`));

  if (result.unknownReasons.length) {
    const list = el(doc, "ul", "unknown-reasons");
    for (const reason of result.unknownReasons) list.append(el(doc, "li", "", `${reason}: ${REASON_TEXT[reason] || "Reason not described."}`));
    container.append(el(doc, "h3", "", "Why unknown"), list);
  }

  if (result.signals.length) {
    const list = el(doc, "ul", "signals");
    for (const signal of result.signals) {
      const county = signal.county ? `, ${signal.county}` : "";
      const updated = signal.updatedAt ? ` Zone record updated ${formatTime(signal.updatedAt)}${signal.freshness ? ` (${signal.freshness})` : ""}.` : "";
      const item = el(doc, "li", signal.freshness === "stale" ? "signal-stale" : "", `${signal.officialLabel} — zone ${signal.zoneId}${signal.zoneName ? ` (${signal.zoneName})` : ""}${county}. Source: ${signal.sourceName}.${updated}`);
      if (signal.note) item.append(el(doc, "span", "signal-note", ` ${signal.note}`));
      list.append(item);
    }
    container.append(el(doc, "h3", "", "Official signals"), list);
  }

  // The essentials stay in view; context, sources and notes fold under one disclosure, so
  // the answer stays short in the conversation (ADR-029).
  const more = el(doc, "details", "result-more");
  more.append(el(doc, "summary", "", "Details, sources and freshness"));
  const incidents = result.context.nearbyIncidents;
  more.append(el(doc, "h3", "incidents-heading", "Nearby incident context"));
  if (incidents.length) {
    const list = el(doc, "ul", "incidents");
    for (const incident of incidents) {
      const size = incident.acres !== undefined ? `, ${incident.acres} acres` : "";
      const contained = incident.containmentPct !== undefined ? `, ${incident.containmentPct}% contained` : "";
      list.append(el(doc, "li", "", `${incident.name}: ${incident.distanceKm} km away${size}${contained}.`));
    }
    more.append(list);
  } else {
    more.append(el(doc, "p", "", "No incidents within the context radius in the incident source."));
  }
  more.append(el(doc, "p", "note", result.context.note));

  more.append(el(doc, "h3", "", "Sources and freshness"));
  const table = el(doc, "table", "sources");
  const head = el(doc, "tr");
  for (const label of ["Source", "Source updated", "Retrieved", "Mode", "Freshness"]) head.append(el(doc, "th", "", label));
  table.append(head);
  for (const source of result.sources) {
    const row = el(doc, "tr");
    const nameCell = el(doc, "td", "source-name");
    if (source.url) {
      const link = el(doc, "a", "", source.name);
      link.href = source.url;
      link.rel = "noopener";
      link.target = "_blank";
      nameCell.append(link);
    } else {
      nameCell.textContent = source.name;
    }
    if (source.attribution) nameCell.append(el(doc, "span", "source-attribution", source.attribution));
    if (source.note && source.mode === "live") nameCell.append(el(doc, "span", "source-attribution", source.note));
    row.append(
      nameCell,
      el(doc, "td", "", formatTime(source.updatedAt)),
      el(doc, "td", "", formatTime(source.retrievedAt)),
      el(doc, "td", `mode mode-${source.mode}`, source.mode.toUpperCase()),
      el(doc, "td", `freshness freshness-${source.freshness}`, source.freshness),
    );
    table.append(row);
  }
  const scroll = el(doc, "div", "table-scroll");
  // A table wider than a phone scrolls sideways; keyboard users can focus it to scroll.
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "Wildfire sources and freshness (scrolls sideways on small screens)");
  scroll.append(table);
  more.append(scroll);
  if (result.mode === "fixture") {
    more.append(el(doc, "p", "note", `Fixture scenario time: ${formatTime(result.scenarioTime)}. Freshness is judged against that time.`));
  }
  more.append(el(doc, "p", "disclaimer", result.disclaimer));
  container.append(more);
  if (provenance) container.append(el(doc, "p", "provenance", provenance));
}

/**
 * Render ResilienceMesh's own UNKNOWN panel, when FireScan gave no usable result.
 *
 * :param container: The element to fill.
 * :param reason: A RM_UNKNOWN_REASONS key.
 * :param reasonText: Its plain-language text.
 * :param detail: Technical detail, or "".
 */
export function renderUnknown(container, reason, reasonText, detail) {
  const doc = container.ownerDocument;
  container.replaceChildren();
  container.dataset.status = "UNKNOWN";
  container.dataset.reason = reason;
  const words = STATUS_TEXT.UNKNOWN;
  const badge = el(doc, "p", "status-badge status-unknown");
  badge.append(el(doc, "span", "status-code", "UNKNOWN"), el(doc, "span", "status-headline", words.headline));
  container.append(badge, el(doc, "p", "status-detail", words.detail));
  const list = el(doc, "ul", "unknown-reasons");
  list.append(el(doc, "li", "", `${reason}: ${reasonText}`));
  container.append(el(doc, "h3", "", "Why unknown"), list);
  if (detail) container.append(el(doc, "p", "note", `Detail: ${detail}`));
  container.append(el(doc, "h3", "", "Sources and freshness"));
  container.append(el(doc, "p", "", "No source answered for this request, so there is no source time or freshness to show."));
  container.append(el(doc, "p", "disclaimer", "Demonstration only; not an official emergency-warning service. Follow official alerts and local authorities. Call 911 if you are in immediate danger."));
}

/**
 * Render the waiting state.
 *
 * :param container: The element to fill.
 * :param text: What is happening.
 */
export function renderPending(container, text) {
  const doc = container.ownerDocument;
  container.replaceChildren(el(doc, "p", "pending", text));
  container.dataset.status = "PENDING";
  container.dataset.reason = "";
}
