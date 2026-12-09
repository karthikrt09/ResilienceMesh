// FireScan's page script (ADR-026: chat first). The visitor asks in the assistant's own chat
// box. Picking a place suggestion composes an exact question; when it is sent, the page runs
// FireScan's own check for that place, as the old form did, so the verified result needs no
// AI model. Results the assistant fetched with this page's tools show the same way. Each
// result appears as a verified card in the conversation, and in "Checks this visit".
import { App } from "./firescan-app.js";
import { renderRiskResult } from "./result-view.js";
import { placeMapInResult, showRiskMap } from "./risk-map.js";
import { AskSuggest } from "./ask-suggest.js";
import { ChatLayout } from "./chat-layout.js";
import { InfoOverlay } from "./info-overlay.js";

const card = document.querySelector("#result-card");
const output = document.querySelector("#result");
const mapBox = document.querySelector("#result-map");
const liveNote = document.querySelector("#live-note");
const checksList = document.querySelector("#checks-list");
const checksEmpty = document.querySelector("#checks-empty");
const checksCount = document.querySelector("#checks-count");
const kpiChecks = document.querySelector("#kpi-checks");
const kpiStatus = document.querySelector("#kpi-status");
const behindState = document.querySelector("#behind-state");
const quickActions = document.querySelector("#quick-actions");
const meshHub = document.querySelector("#mesh-hub");
// About, the data, agent notes, AI model and the checks log open in one overlay (ADR-027).
const aiSettings = document.querySelector("#ai-settings");
new InfoOverlay({
  dialog: document.querySelector("#info"),
  openers: [...document.querySelectorAll("[data-open-tab]")],
  onOpen: (tab) => { if (tab === "ai" && aiSettings) aiSettings.open = true; },
});
// The network's public URL, shown on the page (no inline script: the CSP allows none).
document.querySelector("#network-url").textContent = new URL("firescan", document.baseURI).href;

// Live results get a map of the place, its zones and nearby fires (ADR-020).
App.page.enableMaps();

// Every place the suggestions offer (ADR-018): the fictional demo places and every real
// California Census place.
const demoPlaces = App.page.listDemoLocations().locations.map((location) => ({ id: location.locationId, name: location.name, county: location.county, kind: "demo" }));
const realPlaces = App.page.listAllLivePlaces().map((place) => ({ id: place.placeId, name: place.name, county: place.county, kind: place.kind }));
const featured = App.page.listLivePlaces().places.map((place) => place.placeId);
document.querySelector("#place-count").textContent = realPlaces.length.toLocaleString("en-US");
const PLACES = [...demoPlaces, ...realPlaces];
const kindOf = new Map(PLACES.map((place) => [place.id, place.kind]));

/**
 * The exact question for a place, with its id.
 *
 * :param place: {id, name, kind}.
 * :return: The question.
 */
function composeFor(place) {
  return place.kind === "demo"
    ? `Is there a wildfire evacuation risk near ${place.name}? Demo place: ${place.id}.`
    : `Is there a wildfire evacuation risk near ${place.name}? Live check, real place: ${place.id}.`;
}

let layout = null;
let suggest = null;
let checks = 0;
let question = 0;
// The question whose answer is the page's own check (a suggestion was sent). The
// assistant's checks for that question (the demo mock runs every tool on the text) do not
// replace it.
let directQuestion = 0;
let shownResult = null;

/**
 * Show a result in the verified card, in the conversation.
 *
 * :param result: A FireRiskResult.
 */
function show(result) {
  shownResult = result;
  layout?.place(card);
  card.hidden = false;
  renderRiskResult(output, result);
  placeMapInResult(mapBox, output);
  showRiskMap(mapBox, { result, mapData: App.page.mapDataFor(result) }).catch((error) => console.error("Map failed", error));
  liveNote.hidden = result.mode !== "live";
  logCheck(result);
  layout?.reveal(card);
}

/**
 * Add a check to the checks log and the "Behind the scenes" summary.
 *
 * :param result: A FireRiskResult.
 */
function logCheck(result) {
  // The assistant may run the same check again for one question: count it once.
  const key = `${question}|${result.location?.locationId || result.query}|${result.status}|${result.mode}`;
  if (checksList.querySelector(`[data-key="${CSS.escape(key)}"]`)) return;
  checks += 1;
  const item = document.createElement("li");
  item.dataset.key = key;
  item.className = `activity-${result.status === "RISK_SIGNAL_PRESENT" ? "warn" : result.status === "NO_IDENTIFIED_RISK" ? "ok" : "info"}`;
  const mark = document.createElement("span");
  mark.className = "activity-mark";
  mark.setAttribute("aria-hidden", "true");
  const where = result.location?.resolved ? result.location.label : `“${result.query}”`;
  const time = document.createElement("span");
  time.className = "activity-time";
  time.textContent = `${result.mode === "live" ? "Live official data" : "Demo · synthetic"} · ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}`;
  item.append(mark, `${where}: ${result.status}`, time);
  checksList.prepend(item);
  checksEmpty.hidden = true;
  checksCount.textContent = `(${checks})`;
  kpiChecks.textContent = String(checks);
  kpiStatus.textContent = result.status.replaceAll("_", " ");
  kpiStatus.dataset.status = result.status;
  behindState.textContent = `${checks} check${checks === 1 ? "" : "s"}`;
  if (meshHub) meshHub.dataset.state = "answered";
}

App.page.onResult((result) => { if (directQuestion !== question) show(result); });

/**
 * Check a place directly with FireScan's own engine, as the old form did.
 *
 * :param placeId: A demo place id or a live place id.
 */
async function checkPlace(placeId) {
  if (kindOf.get(placeId) === "demo") {
    show(App.page.checkLocationRisk(placeId));
    return;
  }
  layout?.place(card);
  card.hidden = false;
  output.dataset.status = "PENDING";
  showRiskMap(mapBox, { result: null });
  if (meshHub) meshHub.dataset.state = "asking";
  output.replaceChildren(Object.assign(document.createElement("p"), { className: "pending", textContent: "Reading the official CAL FIRE, Cal OES and NIFC services…" }));
  const asked = question;
  const result = await App.page.checkLiveLocationRisk(placeId);
  if (asked === question) show(result);
}

/**
 * Get ready for a new question, just before the runtime sends it: freeze the previous card
 * and, for a suggestion's exact question, run FireScan's own check once the question is in
 * the conversation.
 *
 * :param text: The question being sent.
 */
function newQuestion(text) {
  question += 1;
  layout.freeze([card]);
  card.hidden = true;
  const place = suggest.placeFor(text);
  directQuestion = place ? question : 0;
  shownResult = null;
  if (place) { const asked = question; layout.whenAsked(() => { if (asked === question) checkPlace(place.id).catch((error) => console.error("Check failed", error)); }); }
}

// Quick actions: one click asks about a place, as picking its suggestion and pressing Send.
const QUICK = [
  ...demoPlaces.slice(0, 2).map((place) => [place, "demo"]),
  ...["live-paradise", "live-malibu"].map((id) => [PLACES.find((place) => place.id === id), "live"]).filter(([place]) => place),
];
for (const [place, kind] of QUICK) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = `chip chip-${kind}`;
  chip.dataset.placeId = place.id;
  chip.textContent = `${place.name} · ${kind}`;
  chip.addEventListener("click", () => {
    if (!suggest || !layout) return;
    suggest.choose(place.id);
    layout.send();
  });
  quickActions.append(chip);
}

try {
  const [{ AssistantMount }, { watchMarkupReplies, watchMockReplies }] = await Promise.all([import("../site.js"), import("./chat-tidy.js")]);
  const engine = AssistantMount.engine;
  const root = document.querySelector("#agent-app");
  if (engine && root.querySelector("#ns-input")) {
    layout = new ChatLayout({
      root,
      behind: document.querySelector("#behind"),
      suggestList: document.querySelector("#ask-suggest"),
      runtimeDetails: document.querySelector("#runtime-details-body"),
      placeholder: "Ask about a place, e.g. “Is there an evacuation risk near Paradise?”",
      onSend: newQuestion,
    });
    suggest = new AskSuggest({ input: root.querySelector("#ns-input"), list: document.querySelector("#ask-suggest"), places: PLACES, featuredIds: featured, compose: composeFor });
    // ResilienceMesh links here with ?place=<id> to open the full map: ask about it.
    const linked = new URLSearchParams(location.search).get("place");
    if (linked && /^live-[a-z0-9-]+$/.test(linked) && App.page.resolveLivePlace(linked) && kindOf.has(linked)) {
      suggest.choose(linked);
      layout.send();
    }
  } else {
    for (const chip of quickActions.querySelectorAll("button")) chip.disabled = true;
  }
  // The keyless demo mock answers with raw tool output. Replace it in the chat with one
  // plain sentence; the raw output stays under "Technical details" (js/chat-tidy.js).
  const messages = document.querySelector("#ns-msgs");
  if (messages) watchMarkupReplies(messages, document.querySelector("#agent-app .ns-inputbar"));
  if (engine?.mockLLM && messages) {
    watchMockReplies(messages, () => {
      const result = shownResult;
      if (!result && directQuestion === question) return "FireScan is reading the official services for this place. The verified result appears above when they answer.";
      if (!result) return "I consulted this page's tools. The raw output is under Technical details. Add an AI key under ⚙ AI model for written answers.";
      const where = result.location?.resolved ? result.location.label : `“${result.query}”`;
      const mode = result.mode === "live" ? " using live official data" : " using synthetic demo data";
      return `FireScan checked ${where}${mode}: ${result.status}. The full result, with sources and freshness, is in the verified result above.`;
    });
  }
} catch (error) {
  console.error("Could not set up the assistant", error);
}
