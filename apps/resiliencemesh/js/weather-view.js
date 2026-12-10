// Renders a FireWeatherResult for people (ADR-030), on FireWeather and on ResilienceMesh.
// Builds elements with textContent only (no HTML strings), so it works under the
// runtime's Trusted Types policy and cannot inject markup.
//
// Fire weather is never an evacuation status: every card says so, and UNKNOWN never
// reads as safe.

/**
 * Plain-language headline and explanation for each status.
 */
export const WEATHER_STATUS_TEXT = {
  RISK_SIGNAL_PRESENT: {
    code: "FIRE WEATHER ALERT",
    headline: "Fire weather alert in force",
    detail: "Fire weather, not a fire or an evacuation order. It means fires can start and spread fast. Follow official instructions.",
  },
  NO_IDENTIFIED_RISK: {
    code: "NO_IDENTIFIED_RISK",
    headline: "No active fire-weather alert",
    detail: "No active Red Flag Warning or Fire Weather Watch in these sources. This covers fire weather only: it does not mean there is no fire or no evacuation.",
  },
  UNKNOWN: {
    code: "UNKNOWN",
    headline: "Unknown — fire weather cannot be determined",
    detail: "FireWeather cannot tell whether a fire-weather alert is in force here. Do not assume it is safe. Check official alerts.",
  },
};

/**
 * Plain-language reasons for UNKNOWN.
 */
export const WEATHER_REASON_TEXT = {
  LOCATION_UNRESOLVED: "The place was not recognized. Choose a demo place, a California city or community, or give \"lat, lon\".",
  LOCATION_AMBIGUOUS: "More than one place has that name. Add the county.",
  OUT_OF_COVERAGE: "The point is outside California.",
  SOURCE_STALE: "The alert service's answer is out of date.",
  SOURCE_UNAVAILABLE: "The National Weather Service alert service could not be reached.",
  MALFORMED_RESPONSE: "The alert service returned data that could not be read.",
};

/**
 * Format an ISO time for display in UTC, or "not stated".
 *
 * :param iso: An ISO 8601 time, or undefined.
 * :return: Readable text.
 */
export function weatherTime(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "not stated";
  return `${new Date(ms).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

/**
 * When an alert stops: its end time, else its expiry.
 *
 * :param alert: A contract alert.
 * :return: Readable text.
 */
export function alertUntil(alert) {
  return weatherTime(alert.ends || alert.expires);
}

/**
 * One line for the pinned risk bar, or "" when there is no alert.
 *
 * :param result: A FireWeatherResult.
 * :return: "Fire weather: Red Flag Warning until … (NWS)", or "".
 */
export function weatherBarLine(result) {
  if (result?.status !== "RISK_SIGNAL_PRESENT" || !result.alerts?.length) return "";
  const first = result.alerts[0];
  const more = result.alerts.length > 1 ? ` (+${result.alerts.length - 1} more)` : "";
  const source = result.mode === "fixture" ? "synthetic demo alert" : "National Weather Service";
  return `Fire weather: ${first.event} until ${alertUntil(first)}${more} · ${source}. Not an evacuation order.`;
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
 * Render a FireWeatherResult into a container, replacing what it held.
 *
 * :param container: The element to fill.
 * :param result: The FireWeatherResult.
 */
export function renderWeatherResult(container, result) {
  const doc = container.ownerDocument;
  container.replaceChildren();
  container.dataset.status = result.status;
  container.classList.add("weather-result");
  const words = WEATHER_STATUS_TEXT[result.status] || WEATHER_STATUS_TEXT.UNKNOWN;

  const badge = el(doc, "p", `status-badge weather-badge weather-${result.status.toLowerCase()}`);
  badge.append(el(doc, "span", "status-code", words.code), el(doc, "span", "status-headline", words.headline));
  container.append(badge);

  if (result.alerts.length) {
    const list = el(doc, "ul", "weather-alerts");
    for (const alert of result.alerts) {
      const item = el(doc, "li", "weather-alert");
      item.append(el(doc, "strong", "weather-event", alert.event));
      const zones = alert.zones.length ? ` · zone ${alert.zones.slice(0, 3).join(", ")}${alert.zones.length > 3 ? ` +${alert.zones.length - 3}` : ""}` : "";
      item.append(doc.createTextNode(` until ${alertUntil(alert)}${zones}`));
      if (alert.nwsHeadline) item.append(el(doc, "span", "weather-headline", alert.nwsHeadline));
      list.append(item);
    }
    container.append(list);
  }
  container.append(el(doc, "p", "status-detail weather-detail", words.detail));

  if (result.mode === "live") {
    container.append(el(doc, "p", "mode-banner mode-banner-live", `LIVE · National Weather Service alerts read ${weatherTime(result.generatedAt)}.`));
  }
  const where = result.location?.resolved ? result.location.label : `Unresolved: “${result.query}”`;
  container.append(el(doc, "p", "result-location", `Location: ${where}`));

  if (result.unknownReasons.length) {
    const list = el(doc, "ul", "unknown-reasons");
    for (const reason of result.unknownReasons) list.append(el(doc, "li", "", `${reason}: ${WEATHER_REASON_TEXT[reason] || "Reason not described."}`));
    container.append(el(doc, "h3", "", "Why unknown"), list);
  }

  const more = el(doc, "details", "result-more");
  more.append(el(doc, "summary", "", "Details, sources and freshness"));
  for (const alert of result.alerts) {
    more.append(el(doc, "h3", "", alert.headline));
    const facts = [
      ["Area", alert.areaDesc],
      ["Issued by", alert.senderName],
      ["Sent", weatherTime(alert.sent)],
      ["In effect", alert.onset || alert.effective ? weatherTime(alert.onset || alert.effective) : ""],
      ["Expires", weatherTime(alert.expires)],
      ["Severity · certainty · urgency", [alert.severity, alert.certainty, alert.urgency].filter(Boolean).join(" · ")],
    ].filter(([, value]) => value);
    const list = el(doc, "dl", "weather-facts");
    for (const [term, value] of facts) list.append(el(doc, "dt", "", term), el(doc, "dd", "", value));
    more.append(list);
    if (alert.description) more.append(el(doc, "p", "weather-description", alert.description));
    if (alert.instruction) more.append(el(doc, "p", "weather-instruction", alert.instruction));
  }
  more.append(el(doc, "p", "note", result.scopeNote));
  more.append(el(doc, "h3", "", "Sources and freshness"));
  const sources = el(doc, "ul", "weather-sources");
  for (const source of result.sources) {
    const item = el(doc, "li", "");
    if (source.url) {
      const link = el(doc, "a", "", source.name);
      link.href = source.url;
      link.rel = "noopener";
      link.target = "_blank";
      item.append(link);
    } else {
      item.append(doc.createTextNode(source.name));
    }
    item.append(doc.createTextNode(` · updated ${weatherTime(source.updatedAt)} · retrieved ${weatherTime(source.retrievedAt)} · ${source.mode.toUpperCase()} · ${source.freshness}`));
    if (source.attribution) item.append(el(doc, "span", "source-attribution", source.attribution));
    if (source.note) item.append(el(doc, "span", "source-attribution", source.note));
    sources.append(item);
  }
  more.append(sources);
  if (result.mode === "fixture") {
    more.append(el(doc, "p", "note", `Fixture scenario time: ${weatherTime(result.scenarioTime)}. Alerts in force at that time are shown.`));
  }
  more.append(el(doc, "p", "disclaimer", result.disclaimer));
  container.append(more);
}
