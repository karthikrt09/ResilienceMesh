# Architecture Decision Log

Statuses: **Accepted** (in force), **Proposed** (recommended, awaiting owner confirmation or a Phase 1 spike), **Pending** (blocked on information), **Superseded**.

## ADR-001: Official specification version
Status: Accepted (2026-12-04)
Revision/tag/hash: MVP Profile 0.3 (`docs/worldwide_agentic_web_mvp_spec.md`). Last changed at commit `a0ceda34e4f2e653223e13e63282abc9b60eaf7c` (2026-11-18). Repository HEAD reviewed: `ffae6f28aeb936b8ed05708c0b88a411736d1f34` (2026-12-04); runtime and scripts re-pinned to `b747a436d67a61ba09849e582977e732480575fd` (2026-12-29, ADR-033). The spec file is unchanged between them. Latest tag: `0.2.2` (`3130406592209a6bd8116d10abedbbd9578fbe98`). Spec SHA-256: `050c86cd…3763`.
Evidence applicable to challenge: the official README FAQ says "Which spec version does the challenge use? MVP Profile 0.2 or 0.3. They are the same apart from fixed links and typos."
Re-check rule: the repo "is actively evolving". At the start of every phase, diff the spec and `skills/agentify-website/runtime/` against these hashes, and adopt the official validation script as soon as it is published ("before the challenge deadline").

## ADR-002: Runtime and implementation path
Status: Accepted (2026-12-04)
Official examples reviewed: `examples/guesthouse_agentified`, `examples/harbor_tours_agentified`, `examples/marrow_point_pizza_agentified`, `tests/linking/fixtures/*`, `skills/agentify-website` (SKILL.md, references, templates, scripts, runtime).
Options:
1. Copy the official `skills/agentify-website/runtime/` unchanged into each site, and use the official `build_network.mjs`, `serve_site.mjs` and `check_partner.mjs`.
2. Use upstream nsdeploy's runtime directly. It lacks `website_*` tools and caller-controlled partner limits.
3. Write our own runtime. This is high risk, offers no benefit and is easy to make non-conformant.
Decision: Option 1. Each site is a static, framework-free ES-module site (HTML/CSS/vanilla JS), built the way the agentify-website skill describes. Node 22 is used for build scripts and `node --test`, and Playwright with the preinstalled Chromium for browser tests.
Reason: it is the challenge organiser's own reference path. It passes its own conformance-style tests (we ran 203 unit tests, 119 example tests and 25 headless-Chrome linking checks: all pass, 3 skipped, see `docs/14_PHASE0_REPORT.md`). It keeps us out of runtime bugs, and it matches the "no complicated backend" rule. A React/Vite build adds risk with the runtime's module loading and Trusted Types, for no Stage One benefit.
Consequence: we never hand-edit `runtime/`, generated `.network.json` files, `bridge/action-bridge.html` or `bridge/agent-manifest.json`. A runtime bug is reported upstream instead of patched locally.

## ADR-003: Three-site architecture and topology
Status: Accepted, with a change in topology (2026-12-04)
Original: "ResilienceMesh -> FireScan -> ShelterFind; MobilityHub stretch."
Finding: the spec (§3.2) supports one agent site loading another site's published network by URL, with consent, and running it in the caller's browser. Peers can also call their own peers (per-hop consent and policy, depth ≤ 5). **Both a hub topology and a chain topology are supported.**
Decision: **hub topology.** ResilienceMesh's coordinator lists both peer-network URLs in its `tools`:
- `https://<firescan-origin>/firescan` is called first.
- `https://<shelterfind-origin>/shelterfind` is called only when the FireScan result is `RISK_SIGNAL_PRESENT` (in LLM mode; see ADR-008 for mock mode).
FireScan does not call ShelterFind.
Reason:
- The risk→shelter decision belongs to the coordinator, so FireScan stays a single-purpose reusable service.
- The visitor sees one consent card per partner, which is clearer.
- It uses 2 of the 4 partner calls allowed per message.
- A chain would make FireScan's public network depend on ShelterFind, and it gains nothing: the bridge `callerOrigins` check sees ResilienceMesh's page origin in both topologies.
Each specialist site is independently usable by people (its own UI and its own assistant) and by any compatible agent site (its published network and bridge).

## ADR-004: Judge mode
Status: Accepted, amended (2026-12-04)
Decision: deterministic fixtures are the default **data** source; live data is optional. Amendment: the official model requires an LLM router for **orchestration**. The deterministic keyless path is the reference runtime's `browser://mock` router (ADR-008). Fixture data and simulation stay labelled.

## ADR-005: Database
Status: Accepted
Decision: no database for MVP. The simulated hold state lives in ShelterFind's own origin storage (localStorage), so the hold is visible on ShelterFind's page. A reset control clears it.

## ADR-006: Risk semantics
Status: Accepted (vocabulary); live mapping Pending source validation
Decision rule: never equate proximity with official evacuation risk. FireScan returns exactly `RISK_SIGNAL_PRESENT`, `NO_IDENTIFIED_RISK` or `UNKNOWN`:
- `RISK_SIGNAL_PRESENT` only when an authoritative evacuation order or warning zone (or a fixture representing one) covers the point.
- `NO_IDENTIFIED_RISK` only when every required source answered, was fresh, and none flagged the point. The wording "no identified risk" never says "safe".
- `UNKNOWN` covers any missing, stale, failed, malformed or out-of-coverage source.
Nearby incidents are context ("incidents within X km") and never set the status by themselves. See `docs/15_RESULT_CONTRACTS.md`.

## ADR-007: Hosting
Status: Proposed (needs owner account)
Options: Cloudflare Pages, Netlify, GitHub Pages, Vercel.
Requirements:
- Three distinct HTTPS origins.
- CORS (`Access-Control-Allow-Origin: *`) on `agent-manifest.json`, `*.network.json`, `links.json`, `agent-mcp.json` and the `.well-known/nsdeploy*.json` files.
- A CSP header on `runtime/sandbox-worker.js`.
- No `X-Frame-Options` or `frame-ancestors` on `bridge/`.
- No authentication.
Decision (recommended): Cloudflare Pages, one project per site (`*.pages.dev`), with a `_headers` file per site. Netlify, which uses the same `_headers` format, is the equivalent fallback. Use GitHub Pages only if neither is possible, because it cannot set per-file headers such as the sandbox-worker CSP.
CORS/runtime considerations: three origins exercise the spec's "second origin" interoperability check for real. Cloudflare also hosts the optional publisher-funded proxy (ADR-008) in the same account.

Update (2026-12-04): the owner created the projects as **Cloudflare Workers** with Git builds (Workers & Pages → Create), not as Pages projects. Each site folder now has:
- `wrangler.jsonc`: an assets-only Worker named `<app>-demo`, with no script, serving the folder as-is (`assets.directory: "."`);
- `.assetsignore`: keeps `wrangler.jsonc`, `.assetsignore` and `tests/` off the site.
Workers static assets apply the same `_headers` file. `wrangler deploy --dry-run` confirms that `.well-known/` is published. Per Worker, in Cloudflare: Settings → Build → Root directory `apps/<app>`, Deploy command `npx wrangler deploy`, and branch control set to the branch that holds the sites. Builds for preview branches are off (2026-12-27): only the production branch builds, so a push to `main` starts no failing preview builds.

## ADR-008: Inference (LLM router) and the "no mandatory LLM" rule
Status: Option A accepted for Phase 1 (2026-12-04; owner instruction "Use browser://mock as the default Phase 1 router"). Option B (paid proxy) still needs an owner decision.
Conflict: `CLAUDE.md` excludes "mandatory LLM dependence". The spec (§4, §6) and the official README require a runnable agent network with a router, plus a UI to configure the LLM and keys. The specification wins (authority order).
Evidence: the reference runtime ships a keyless deterministic `browser://mock` router. We verified it in Chromium: a caller site with `llm_router: {base_url: "browser://mock", mock: true, byok_router: "https://api.otari.ai/api/v1"}` showed the consent card, loaded the partner's network and bridge cross-origin, and returned the partner's real bridge-read data, with no key and no external request. `build_network.mjs --check` accepts that manifest. With a key, the same page upgrades to the real `byok_router`.
Limitation: the mock calls **every** tool available to an agent once, in order, with the user's text as `request`, and answers with raw tool output. So in mock mode:
- conditional branching (skip ShelterFind on no-risk) is not model-driven;
- any write/irreversible tool visible to the agent would also be proposed (a confirmation still blocks it).
Options:
A. Default router = `browser://mock`, plus BYOK (Otari default; the visitor can choose OpenRouter etc.). It costs $0, needs no key, and the UI labels it "MOCK LLM". Requires a mock-friendly network design (Phase 1 spike).
B. Default router = publisher-funded proxy (Cloudflare Worker holding our capped provider key), plus BYOK. Judges get a real model with no key. This is a paid commitment with abuse risk and needs spending caps, rate limits and model allow-listing.
C. BYOK only. Judges must bring a key. This is the highest friction and risks failing "load and run with the site's published default router".
Recommendation: A now (Phase 1), keeping B as an opt-in upgrade before submission if the owner approves a small capped budget. In every mode, the business facts come from deterministic site actions, never from the model.
Phase 1 spike to settle A:
- design the coordinator so that the mock-mode path is sensible (FireScan read first, ShelterFind read second, no write tools on the agent the mock drives; the hold is started from the Action Review UI);
- verify that the outcome is still labelled and correct in mock mode;
- verify that the conditional skip is shown in LLM mode.

Phase 1 spike result (2026-12-04): option A works for ResilienceMesh -> FireScan.
- The coordinator lists FireScan's network URL first in its `tools`, so the mock calls FireScan first, with the visitor's text as `request`.
- FireScan's `check_location_risk` resolves a demo id or name from free text. The mock's verbatim request therefore gives a deterministic, correct result. ResilienceMesh's form composes "<question> Location: <name> (<id>)." (at most 140 characters, the consent card's visible length).
- The mock then also calls `safety_guide` and the read-only `website_*` tools. They are harmless, because Phase 1 has no write tools.
- The page's result panel never reads model text. It shows FireScan's structured receipt (ADR-013), so the status, sources and times are correct in mock and LLM mode alike.
- The conditional ShelterFind skip is untested until Phase 2/3.

## ADR-009: Cross-site data transport (bridge actions)
Status: Accepted (2026-12-04)
Finding: in the reference runtime, a peer network running in the caller's browser can reach the peer's live data only through actions the peer shares in `bridge/bridge-actions.js` (a hidden iframe on the peer's origin, with origin-checked messaging). Spec §1.2 and §3.2 call cross-site action transport an extension that is not required for MVP conformance. It is still the official example mechanism, and it is consistent with spec §3.4 ("origin-validated browser messaging").
Decision:
- FireScan shares read-only `check_location_risk` (plus incident-context reads).
- ShelterFind shares read-only `find_open_shelters` and `get_shelter_details`.
- ShelterFind shares one write, `hold_demo_space`: `effect: "irreversible"`, `confirmsInWindow: true`, `callerOrigins` = the exact ResilienceMesh origin (never `"*"`). It opens ShelterFind's own window, which shows the simulated-hold review.
Reads that expose only public published information may use `"*"`, so any agent site can reuse them. That decision is recorded per action in Phase 1 and Phase 3.

Phase 1 (2026-12-04): FireScan shares exactly two reads with `callerOrigins: ["*"]`:
- `check_location_risk`, which returns a FireRiskResult and is validated by `outputSchema` on both sides of the bridge;
- `list_demo_locations`.
Both expose only synthetic public fixture data. The separate incident-context read was folded into `check_location_risk` (`context.nearbyIncidents`), which keeps the mock-mode tool list short. An e2e test proves that an unrelated site on another origin (127.0.0.1:8082) can call FireScan. ResilienceMesh publishes a bridge page (the build requires it) but shares no actions.
MCP is not used, because a static site cannot host an MCP server, and a hosted MCP facade conflicts with "no complicated backend".

## ADR-010: Effects and human approval
Status: Accepted (2026-12-04)
Finding: the patched reference runtime runs `effect: "write"` actions without a dialog, which falls short of spec §3.1 ("MUST ... show the user the destination and arguments before a write").
Decision: no action in any of our sites uses `effect: "write"`. Every state change is `irreversible` (runtime dialog), or a bridge write confirmed in the owner's window. A unit test enforces this. ResilienceMesh's Action Review shows destination origin, action, arguments, simulation label and request ID before the runtime dispatches.

## ADR-011: Repository layout
Status: Accepted for Phase 1 (2026-12-04), as built. Differences from the proposal:
- `tests/` at the root holds the unit and conformance tests for both sites. `tests/support/site-kit.mjs` adapts the official `agentified.test.mjs` checks.
- `apps/*/tests/` holds only the official helpers (ScriptedModel and the DOM stubs), copied unchanged by `tools/sync.mjs`.
- The vendored skill is in `tools/agentify-website/` (see its `UPSTREAM.md`).
- Local hosts: ResilienceMesh is `127.0.0.1:8080`, FireScan is `localhost:8081`, and the e2e-only third-party caller is `127.0.0.1:8082`. A different port is a different origin, so no third loopback name is needed.
Decision:
```text
apps/
  resiliencemesh/     static site: page, site.js, site-actions.js, <net>.hocon, agent-manifest.json, links.json, _headers, runtime/ (copied), bridge/, tests/
  firescan/           same shape; owns wildfire/evacuation fixtures and adapters
  shelterfind/        same shape; owns shelter fixtures, hold store and write window
contracts/            JSON Schemas for FireRiskResult and ShelterResult (copied into each app by a script; never imported across origins)
tools/                sync-runtime script (copies official runtime, checks byte equality), vendored official scripts pinned to ADR-001 hash
e2e/                  Playwright cross-origin tests (three local host names: 127.0.0.1, localhost, and a third bound name)
docs/  prompts/
```
- No package manager workspace is needed at first. Use one root `package.json` for Playwright and scripts only.
- Each `apps/*` folder deploys on its own.
- Shared contracts are copied, not imported at runtime, so each site stays self-contained.
- Fixtures belong to the site that owns the data, not to a shared package. This replaces the earlier `packages/demo-fixtures` idea, because shared fixtures would blur the agentic boundary.
- Local three-site testing: this cloud container has no IPv6, so the official `[::1]` third host is unavailable here. Use a third loopback name (e.g. `127.0.0.2` or a `/etc/hosts` alias) for site 3, and verify it in the Phase 1 spike.

## ADR-012: Live data sources
Status: Pending (validation blocked)
Decision so far: there are no approved live integrations. Candidates and what remains to verify are in `docs/07_DATA_SOURCES_AND_EXTERNAL_RESOURCES.md`. Phase 0 could not reach the official hosts from this environment (proxy/DNS block), so endpoints, fields, terms and CORS are unverified. Fixture mode is unaffected.

## ADR-013: ResilienceMesh shows FireScan's structured result, observed from page code
Status: Accepted (2026-12-04)
Problem: the coordinator's chat answer is model text. With the mock it is raw JSON, and with a real model it could misstate a status. The page must show FireScan's status, sources and freshness exactly, and must show UNKNOWN when FireScan did not answer.
Decision: `apps/resiliencemesh/js/rm-ui.js` attaches a pure `RiskObserver` (`js/risk-observer.js`) to public engine surfaces, without changing the runtime:
- it listens to `engine.trace` events (`run`, `consent`, `remote_fetch`, `remote_call`, `composition_limit`);
- it wraps `engine.onConsent`, after site.js has installed its focus-handling wrapper;
- it wraps `engine.actions.execute`, which returns the receipt of FireScan's bridge read. The runtime has already validated that receipt against `outputSchema`, and the observer validates it again against the contract.
The result panel then shows:
- FireScan's FireRiskResult, unchanged; or
- ResilienceMesh-level UNKNOWN with `CONSENT_DECLINED`, `SOURCE_UNAVAILABLE`, `MALFORMED_RESPONSE`, `NOT_CONSULTED` or `ASSISTANT_ERROR`.
The Agent activity panel lists the observed steps: the request, the consent, the fetch of FireScan's public files, FireScan's agent run and the action result. It shows evidence, not model reasoning.
Trade-off: wrapping `engine.actions.execute` relies on a runtime method that the spec does not define. It is pinned by ADR-001 and covered by e2e tests, and it would need review if the runtime is upgraded.

## ADR-014: FireRiskResult has no null values
Status: Accepted (2026-12-04)
The runtime's schema subset has no `null` type and no `oneOf`, and it rejects unexpected keys. So optional fields (`recordId`, `url`, `updatedAt`, `attribution`, `note`, location fields) are **omitted** when unknown, never set to null. `contracts/fire-risk-result.schema.json` is the source of truth. `tools/sync.mjs` copies it into each site as an ES module, and a test checks that the copies match. This supersedes the `| null` notation in `docs/15_RESULT_CONTRACTS.md`.

## ADR-015: Readable demo UI: progress strip, side-by-side assistant, tidied mock replies
Status: Accepted (2026-12-05, after owner feedback on the hosted demo)
Problem: on the hosted ResilienceMesh, the consent card appeared in the chat far below the button, so the visitor did not see the result appear above. The page was crowded, and the mock's raw JSON reply filled the chat.
Decision:
- ResilienceMesh is a two-column workspace: ask, progress, result and guidance on the left, the assistant (chat, agents, settings) on the right. On a phone the columns stack.
- A three-step progress strip (`js/progress.js`, pure and unit-tested) appears under the button: Your approval, FireScan checks, Result. While the consent card waits, it shows "Your approval is needed" with a button that focuses the card. When the answer arrives, the page scrolls to the result.
- The activity log is collapsed under the result ("How this answer was produced"), and "How it works" moved to the footer.
- `shared/js/chat-tidy.js` is copied to both sites by `tools/sync.mjs`. In mock mode only, it replaces the mock's raw reply bubble with a labelled one-sentence summary from the page's own structured result. The raw output stays, unchanged, under a collapsed "Technical details". A real model's reply is never touched. This is page DOM only; the runtime is unchanged.

## ADR-016: Network brand theme from the owner's mockups, with a per-site accent
Status: Accepted (2026-12-05, owner supplied the mockups and the brand palette)
Decision:
- One shared stylesheet, `shared/css/brand.css`, is copied to each site as `css/brand.css` by `tools/sync.mjs`. It holds the owner's palette (navy #071426, deep navy #0D1D33, electric blue #168BFF, neon cyan #35CFFF, aqua, violet, amber, green, slate, white), Montserrat type, and the shared components: nav, hero, cards, KPI tiles, timeline, result badges, activity feed, and the dark colors for the runtime's chat.
- Each site sets only `--accent`, `--accent-strong` and `--accent-ink` in its own `styles.css`. ResilienceMesh uses cyan and electric blue with a shield-and-mesh mark. FireScan uses amber and ember with a flame-in-shield mark. Future sites pick their own accent, e.g. ShelterFind green. `--accent-ink` carries white text in the chat, at 4.5:1 or better: ResilienceMesh #1263C9 (5.75:1), FireScan #B4441B (5.55:1).
- Montserrat 400/600/700/800 (latin, woff2) is self-hosted from `shared/fonts/` under the SIL OFL 1.1, with `OFL.txt` shipped beside it. No page contacts a font CDN.
- Mockup elements left out on purpose:
  - "Sign In": login is excluded from the MVP.
  - The map: maps are deferred.
  - Invented metrics and sidebar links: pages that do not exist get no links.
  - "System Online": replaced by a "Demo · fixture data" badge.
- The KPI tiles show real values for this visit: agent websites connected, the visitor's consent decisions, the latest status, and the data mode. The network graphic shows FireScan as connected and ShelterFind and MobilityHub as planned (dashed).
- Every element ID, test hook and safety string from ADR-015 is unchanged. The runtime is unchanged; only CSS overrides of its light panel backgrounds were added.

## ADR-017: FireScan live mode from official public ArcGIS services, read in the browser
Status: Accepted (2026-12-05; the owner approved the terms and all recommendations)
Context: official wildfire and evacuation data is published for people (maps and pages), not for agents. FireScan's purpose is to turn it into one agent-readable, structured answer.
Decision:
- Sources (verified in `docs/07`):
  - CAL FIRE "California Evacuation Status Zones" and Cal OES "California Evacuation Aggregation Layer": active zones.
  - Cal OES "County Evacuation Inventory": coverage.
  - NIFC WFIGS current incidents: context only.
  - All four send `Access-Control-Allow-Origin: *`, so the visitor's browser (FireScan's page, or FireScan's bridge frame for other sites) reads them directly. There is no relay, no server and no storage.
  - The CAL FIRE incidents API sends no CORS header and is not used.
- Terms (owner decision 1): read-only, live, not stored or redistributed, credited per source with a link to its official page, and the agencies' disclaimers carried in every result.
- Places (decision 2c): 32 real town centres (`live-*` ids), each checked against the Cal OES county inventory,, and any `"lat, lon"` in California. No geocoding API, no GPS, no addresses.
- Advisory is a signal of type `OTHER_OFFICIAL` (decision 3). A zone record older than 7 days is still reported, marked stale with its date (decision 4).
- New shared reads `check_live_location_risk` and `list_live_places` (decision 5). `check_location_risk` and fixture mode are unchanged, and fixture stays the default and the judging path.
- Amended 2026-12-05 after owner feedback (a separate switch hid the real places): both sites use one place list with two labelled groups, "Demo places · synthetic (fictional)" and "Real places · live official data". The chosen place sets the mode, and a tag next to the list shows it. FireScan's text box also accepts a listed place or California coordinates, which select live mode. Demo Cedar Hollow stays selected by default, so the judging path is still deterministic fixture data (decision 6). In live mode a ResilienceMesh form turn accepts only FireScan's live receipt.
- Status rules are in `docs/15` ("Live mode"). A point in no active zone is `NO_IDENTIFIED_RISK` only when the county is covered and both zone sources answered.
- Zone-source freshness: the layers list only active zones and change only when something changes, so their last-edit time is not a heartbeat. A successful live read is `fresh`, with the last data change shown as `updatedAt`. Staleness is judged per zone record instead. The incident feed is stale after 6 hours without a change.
- Tests never touch the network. `tests/fixtures/live/` holds real responses recorded on 2026-12-05 (`node tests/support/live-fixtures.mjs record` refreshes them). Unit tests inject failures (timeout, HTTP, ArcGIS error body, malformed, unrecognized status), and the browser tests route ArcGIS hosts to the saved responses.
Consequences: live answers depend on county participation and agency upkeep. Today's data includes 2023 Tulare orders that were never cleared; FireScan reports them as stale rather than hiding them. If an agency adds terms that forbid this use, or removes CORS, live mode answers `UNKNOWN` (`SOURCE_UNAVAILABLE`) and is withdrawn.

## ADR-018: Every California city and community, checked against its official boundary
Status: Accepted (2026-12-05; the owner asked for all cities to be covered, from official data)
Context: live mode knew 32 featured towns. Visitors want their own town. A geocoding API is excluded (no address search, no tracking), and with every city available a single centre point would misrepresent large places: Los Angeles could read "no identified risk" at its centre while an order is active in one of its neighbourhoods.
Decision:
- Place list: every California Census place (1,619: all incorporated cities plus census-designated communities) from the California Department of Technology's public-domain "California 2025 Census Designated Places" layer, with the Census interior point, moved into the place's largest land ring when the official point is offshore (San Francisco's is on the Farallon Islands). The county is the one whose official polygon (with coastal buffers) contains that point. `tools/build-ca-places.mjs` generates `shared/js/ca-places.js`, which is committed and copied to both sites by `tools/sync.mjs`; pages and tests never call these layers for the list.
- Ids are `live-<name>`; a shared name keeps the plain id for its one incorporated city (so `live-paradise` stays the Town of Paradise), others add the county. Big Sur and Idyllwild, featured but not Census places, stay as town-centre points.
- Lookup (`shared/js/place-search.js`): an id in the text, then the whole query as a name or "name, county", then names that appear capitalized as whole words in a sentence, with "<county> County" phrases set aside. Lowercase common words ("likely", "orange") are not places. A shared name with no single city is `LOCATION_AMBIGUOUS`. Text naming a demo id is never live.
- Live check: for a Census place FireScan reads the place's boundary from the same layer (simplified to about 200 m) and queries both zone sources and the county inventory with that polygon, by form POST (a CORS simple request). A zone touching the boundary is a signal, noted as possibly covering only part of the place. Every county touched must be covered for `NO_IDENTIFIED_RISK`. A boundary that cannot be read makes the result `UNKNOWN`; FireScan does not fall back to the centre point.
- UI (amended 2026-12-05 on owner feedback): one search box per site, no dropdown, with a branded suggestion panel (`shared/js/place-combobox.js`, WAI-ARIA combobox: arrow keys, Enter, Escape, active descendant). Typing "demo" lists only the four fictional places, shown as "Demo · …"; any other text searches the real places, ranked by name start, with a badge (City, Community, Town), the county and "Live data". FireScan's box also offers typed coordinates. A note tells judges to type demo. Demo Cedar Hollow is filled in at load, so the default check stays the deterministic fixture path. ResilienceMesh stops text that matches no single place before anything is sent. (Replaced on 2026-12-08 by ADR-026: suggestions now appear inside the assistant's ask box, nothing is filled in at load, typed coordinates and unlisted text go to the assistant, and `place-combobox.js` keeps only its search function.)
Consequences: about 125 KB of place data per site (no request at check time beyond the boundary). The boundary is simplified, so a place near a county line can touch a second county; that only makes the answer more cautious. Refresh the list with `node tools/build-ca-places.mjs` when the Census layer changes.

## ADR-019: Show more planned agent websites on the ResilienceMesh portal
Status: Accepted (2026-12-06; the owner approved the list)
Context: the portal showed FireScan (connected) and ShelterFind and MobilityHub (planned). The owner asked for more relevant agents, shown as planned.
Decision: add six planned agent websites to the hero network graphic and the network card: FireWeather (Red Flag Warnings), AirWatch (smoke and air quality), RouteWatch (road closures), PowerWatch (utility power shutoffs), CareConnect (access and functional needs resources) and AnimalSafe (pet and livestock evacuation). They are drawn dimmed with dashed links and labelled "planned"; only FireScan is connected, and the connected-sites KPI stays at 1. Candidate sources (EPA AirNow and CARB; NWS alerts; Caltrans and CHP; PG&E, SCE and SDG&E outage data; Cal OES and county services) are unverified and none is used; each must pass the CLAUDE.md data checks before its site is built. An alert-sending agent was left out because SMS and push are MVP exclusions.
Consequences: presentation only. No code, manifest or network change; building any of these sites needs its own approval.

## ADR-020: A wildfire map after a live check (USGS basemap, Leaflet)
Status: Accepted (2026-12-06; the owner asked for a map like fire.ca.gov's and chose the USGS basemap and both sites)
Context: a live result is text. Visitors want to see where the place, its evacuation zones and nearby fires are. Most tile services need a key or forbid this use (CARTO now needs a key).
Decision:
- Basemap: USGS The National Map cached tiles (`basemap.nationalmap.gov/arcgis/rest/services/{USGSImageryOnly|USGSTopo}/MapServer/tile/{z}/{y}/{x}`): no key, CORS `*`. The services' own metadata describes them as The National Map and other public-domain data, and the imagery as USDA NAIP (public domain; only Alaska SPOT imagery is restricted, and California does not use it). Satellite is the default, with a Topographic switch. Credits are shown on the map. The usgs.gov terms page could not be fetched from this environment, so this evidence comes from the service metadata.
- Library: Leaflet 1.9.4 (BSD-2-Clause), vendored in `shared/vendor/leaflet/` with its licence and copied to both sites by sync. It is loaded only when the first map is shown. No CDN.
- FireScan: after a live check of a real place, a map under the result shows the official place boundary (white, dashed), the zones that touch it, coloured by official status (Order red, Warning amber, Shelter in Place violet, Advisory or other yellow; stale records dashed and lighter), the nearby NIFC incidents (context only), a legend and a note that the written result is the answer. Zone shapes are read only for the visible page (`onMapData`), simplified to about 50 m, and never put in the result, so the shared contract and other agents' answers stay small. `?place=<live id>` fills the box and runs the check.
- ResilienceMesh: a compact map from the result's own coordinates (the place point and any incident with coordinates), with "Open FireScan's full map with zones". It does not say "no zone" because it has no zone shapes.
- Contract: `context.nearbyIncidents[]` gains optional `lat` and `lon` (5 decimals) for other sites' maps. This is additive; status rules are unchanged.
- Demo (fictional) places and unresolved queries get no map. The map has an ARIA label summarising it, and reduced motion is respected.
Consequences: tile loading depends on USGS uptime; if tiles fail, the map is empty but the result is complete. Tests route the tile host to a stub image and never reach USGS.
- Amended 2026-12-06 (owner feedback): the map sits inside the result, just above "Nearby incident context", on both sites. On ResilienceMesh a note under the form says the approval card appears in the Coordinator assistant panel (on the right, or below on narrow screens) and that Allow there continues. While an approval waits, the panel and the card are highlighted with "Press Allow to continue", and the timeline box's button reads "Show me the Allow button". The runtime is unchanged; the highlight is page CSS and a class set by page code.

## ADR-021: Page Content-Security-Policy, exact-path hosting, key and budget tests
Status: Accepted (2026-12-06; the owner approved fixes F1, F4 and F5 from docs/16)
Context: the rules check (docs/16) found three gaps: no page CSP (spec section 4 SHOULD); the hosted bridge page redirected `.html` to an extensionless path (a `check_partner.mjs` warning); and no test of the spec section 6 checks for a visitor's key and an over-budget request.
Decision:
- CSP as a `<meta http-equiv>` in each `index.html`, so the same policy is tested locally and served by any host.
  - `script-src 'self'` (the one inline script moved into `firescan-ui.js`); `object-src 'none'`; `base-uri` and `form-action` `'self'`.
  - `style-src 'self' 'unsafe-inline'`, because the runtime, Leaflet and the planned-agent dots set inline styles.
  - `img-src` adds `data:`, `blob:` and the USGS tiles.
  - `connect-src`: this site; the official ArcGIS hosts (FireScan) or FireScan's origin (ResilienceMesh); and the providers the runtime's AI model settings offer (Otari, Otari EU, OpenRouter, OpenAI, Anthropic, Google, Groq), plus a local model on localhost.
  - `frame-src`: FireScan's origin on ResilienceMesh, for its action bridge.
  - A router URL that is not listed is refused by the browser. Spec section 4 lets a publisher limit the "permitted router base URL"; add a host to offer it.
  - The generated bridge page keeps no page CSP (the build writes it), and the sandbox worker keeps its own header.
- Cloudflare assets: `html_handling: "none"` with `not_found_handling: "single-page-application"`. Files are served at their exact paths, with no `.html` redirect; `/` (and any unknown path) serves `index.html`.
- Tests: `e2e/byok.test.mjs` answers a fake visitor router with Playwright. It shows that every model call, FireScan's included, uses the visitor's key, router and model, and that FireScan's server receives no Authorization header, cookie or key in a URL. It also shows that a second FireScan call in one query is refused and shown in the activity feed. A conformance test checks both pages' policies.
Consequences: a new AI provider or data host must be added to the policy. Unknown paths return the home page with status 200 instead of a 404.

## ADR-022: Otari approved with conditions; AI and provider notices on both pages
Status: Accepted (2026-12-06; the owner reviewed Otari's terms with an AI assistant and shared the verdict "allowed with conditions")
Context: Otari is the official examples' default BYOK router, and the owner tested it on both sites. Its terms review was open (docs/16 F3).
Decision: keep Otari as an optional visitor choice, under the review's five conditions.
1. No shared or publisher key. The visitor's own key only, never in the repository or published files (already true; no publisher-funded proxy).
2. OAuth over HTTPS with PKCE S256, the site origin as `client_id`, and tokens kept out of URLs. The unmodified official runtime already does this.
3. Both pages say this is an experimental AI demo whose answers can be wrong, point to the result card's official sources and official alerts, and say to call 911.
4. Both footers say Otari and Mozilla are trademarks of Mozilla, named only as a provider choice, and that the project is independent, not affiliated with or endorsed by Mozilla or Mozilla.ai. No Otari or Mozilla logos or names in project names.
5. Both pages say that, with a connected provider, messages go directly from the browser to that provider with the visitor's own key, and that logging and retention follow the visitor's account there.

A conformance test checks the notices. The review was done with an AI assistant from the owner's browser; this environment cannot reach otari.ai. Re-read the terms before submission if they change.
Consequences: wording only; the default judging path (keyless mock, fixture data) is unchanged. Use `alibaba/qwen3-32b` with Otari; the model Connect with Otari fills in returned 502 at test time.


## ADR-023: ShelterFind, and ResilienceMesh asks it only on FireScan's risk branch
Status: Accepted (2026-12-06; Phase 3, prompts/03_BUILD_SHELTERFIND.md)
Context: Phase 3 adds a second independent specialist site. ADR-003 and ADR-008 say ShelterFind is called only when FireScan returns the risk branch. The keyless mock router calls every tool of an agent in order, one per turn, so the model cannot be relied on to branch.
Decision:
- ShelterFind (`apps/shelterfind`) is built like FireScan: its own page, assistant, AI settings, manifest, network, CSP, `_headers` and Cloudflare Worker (`shelterfind-demo`). It shares four reads with every site through its bridge (`find_open_shelters`, `get_shelter_details`, `check_published_capacity`, `list_demo_locations`) and no write. `hold_demo_space` waits for Phase 4.
- Contracts: `contracts/shelter-result.schema.json` (`shelterfind.ShelterResult/v1`) and `contracts/capacity-check.schema.json` (`shelterfind.CapacityCheck/v1`), in the runtime's schema subset (no `null`; optional fields are omitted). `distanceKm` is omitted when there is no reference place (details by id). No reservation field. `tools/sync.mjs` entries may now name the apps they go to.
- Rules (fixture mode, the default and only mode):
  - Outcomes: `RESULTS`, `NO_PUBLISHED_MATCH` (a fresh list covers the place but nothing open matches: never "no shelters"), `UNKNOWN` (unresolved, ambiguous, out of coverage, stale list, or a real place with no live source enabled).
  - Capacity: `KNOWN` when published and at most 6 hours old, `STALE` when older (the figure is kept, with its time), `UNKNOWN` when not published. Never zero or full.
  - A list older than 2 hours is stale: `UNKNOWN`/`SOURCE_STALE`, no shelters listed as current.
  - Pets and accessibility are `YES`, `NO` or `UNKNOWN` as published. A REQUIRED need removes only a published `NO`; `UNKNOWN` stays, marked.
  - Closed shelters are never listed as open; details by id still describe them as closed.
  - Real California places resolve (the shared Census list) but answer `UNKNOWN`/`LIVE_SOURCE_NOT_ENABLED` with a pointer to the county's official list and 211, without any request.
- Fixtures: the four demo places FireScan uses, with synthetic county lists. Cedar Hollow and Laurel Flats (Ventura): three open shelters (capacity known, unknown and stale) and one closed. Granite Gap (Inyo): a fresh list with no open shelter (`NO_PUBLISHED_MATCH`). Dry Creek Bend (Butte): a stale list (`UNKNOWN`). Scenario time matches FireScan's.
- ResilienceMesh:
  - The coordinator lists FireScan, then ShelterFind, then `safety_guide`; `link_labels`, `allowed_peers`, config and CSP (`connect-src`, `frame-src`) name ShelterFind's hosted origin. The instructions say to ask ShelterFind only on `RISK_SIGNAL_PRESENT`.
  - The page enforces it. Its `engine.onConsent` wrapper (ADR-013) declines a ShelterFind request itself, before any card, unless FireScan's validated result this turn is `RISK_SIGNAL_PRESENT`. Declining sends nothing, so it is always safe; allowing still needs the visitor's own Allow on a second card. The activity feed says ResilienceMesh did not ask ShelterFind and why. Automatic declines are not counted as the visitor's decisions.
  - The shelter section comes only from ShelterFind's `find_open_shelters` receipt, validated against the contract (`ShelterObserver`), never from model text. Otherwise it says why: not needed, declined, unreachable, malformed, or not consulted. With an `UNKNOWN` risk status it adds that unknown never means safe and points to the official list and 211.
  - The timeline gains a "ShelterFind searches" step. The hero graphic, network card and KPI show ShelterFind connected.
- The FEMA Open Shelters adapter stays pending (THIRD_PARTY.md): its endpoint, terms, CORS and fields are unverified and the host is not reachable from this environment. It needs validation and the owner's approval before any live mode.
- Default Otari model: all three sites now name `alibaba/qwen3-32b` (ADR-022).
Consequences: with a real model that skips ShelterFind on the risk branch, the section says "not consulted". The runtime's decline message to the model reads "The user declined"; the coordinator's instructions already tell it not to ask without a risk signal. Two consent cards on the risk branch are by design: each partner gets its own approval.
- Amended 2026-12-06 (owner decision): ShelterFind stays on synthetic demo data only. FEMA Open Shelters is not used: no licence is stated (Red Cross-derived data), records have no update times, and at check time no California shelter was open. Live data goes to other planned agents whose sources are official, keyless and current (weather, air quality, roads), each validated first.

## ADR-024: Action Review and ShelterFind's simulated hold, run by the page through the action bridge
Status: Accepted (2026-12-06; Phase 4, prompts/04_ADD_APPROVAL_AND_POLISH.md)
Context: Phase 4 needs one visible, approved, state-changing action (docs/02 "Website state-changing action"). Spec §3.1 requires showing the destination and arguments before an irreversible operation, distinguishing a business outcome from a transport response, reporting a lost answer after a write starts as unknown, and never repeating it automatically. Spec §5 says the runtime, not the model, owns confirmation, bound to the reviewed proposal and its request ID. The default router is the keyless mock, which calls every tool of an agent, in order, with the visitor's text as each required argument (ADR-008). A write offered to a model as a tool would therefore be called on every risk-branch turn, with invalid arguments.
Decision:
- ShelterFind shares one write, `hold_demo_space` (`apps/shelterfind/bridge/hold-window.js`, adapted from the official `templates/bridge/write-window.js`): `effect: "irreversible"` (never `write`, ADR-010), `availability: "bridge"`, `confirmsInWindow: true`, `callerOrigins` = ResilienceMesh's exact hosted origin only. Input: `shelterId` (an enum of ShelterFind's ids) and `spaces` (1–6), nothing personal. Output: `contracts/demo-hold-receipt.schema.json` (`shelterfind.DemoHoldReceipt/v1`), checked by the bridge's `outputSchema`.
- It is not in ShelterFind's `agentTools`, so no model, ShelterFind's own or a partner's, is offered it. ResilienceMesh's page proposes it and runs it.
- Rules (`apps/shelterfind/js/hold-rules.js`, pure): only an open shelter on a fresh list with KNOWN, current capacity and enough room (published minus population minus this browser's holds) can be held. Unknown or stale capacity is never treated as room. One hold per shelter per browser (`HOLD_EXISTS`). The same request ID returns the same hold as `ALREADY_HELD` and changes nothing (idempotent, no double count). Every hold, repeat, refusal, cancel and reset goes to an audit list. Outcomes: `HELD`, `ALREADY_HELD`, `DECLINED`, `REFUSED`; `simulated` is always `true`.
- State: ShelterFind's own origin storage (`localStorage`, `hold-store.js`), written only in ShelterFind's top-level window. ShelterFind's page shows "Simulated holds" (active holds, audit log, Reset) and marks held shelters in its results (`demoHold`). Reads in the hidden bridge frame use partitioned storage, so partners' results never show holds.
- ResilienceMesh (`js/hold-review.js`, `rm-ui.js`):
  - After a validated `RESULTS` answer, it offers a hold at the nearest open shelter with known, current capacity and room; otherwise it says why none is offered.
  - The Action Review shows the destination origin, action, effect, shelter, exact arguments, the data sent (no personal data), a fresh request ID (`rm-hold-` + 12 random hex), and SIMULATED labels. The proposal is frozen. Changing the spaces before approval rebuilds it with the same ID.
  - Reject sends nothing and is logged. Approve runs that proposal unchanged through the runtime's own `ActionBridgeClient` (protocol `nsdeploy-actions-v1`, unchanged runtime). Its window prompt (`setActionWindowPrompt`) opens ShelterFind's window directly in the Approve click, in place of the chat's Open button; no model on ResilienceMesh is offered a partner write, so the chat's prompt is not needed. ShelterFind's window shows the hold from ShelterFind's own data, with the request ID and the caller, and asks again (Place simulated hold / Cancel).
  - The receipt counts only when it validates against the contract and echoes the reviewed request ID, shelter and spaces. A window closed or timed out after the request was sent is `UNKNOWN`: "will not repeat it on its own", with a visitor-only "Try again with the same request ID" (idempotent on ShelterFind). A failure before connecting (pop-up blocked, bridge unreachable, caller not allowed) is "not started".
  - Every step goes to the activity feed. Approving the Action Review is the visitor's consent to contact ShelterFind for the write; it names the origin and purpose (spec §3.2.4).
- Tests: `holds.test.mjs` (rules, idempotency, refusals, store, contract, bridge definition, receipt binding, error classes) and `e2e/phase4.test.mjs` (Reject sends nothing and opens no window; Approve, then confirm in ShelterFind's window places one hold with ShelterFind's page showing it and the audit; Cancel holds nothing; a closed window is UNKNOWN and the visitor's retry with the same ID places one hold; no offer without shelters; the third-party test caller's bridge catalog has no hold). The browser tests serve a ShelterFind copy whose hold names the local ResilienceMesh origin (`localShelterFind` in the harness).
Consequences: the hold is started by the page, not by a model, and the chat cannot place one. The docs/06 flow step "User may ask: Hold the recommended shelter" becomes the visitor pressing "Review a simulated hold". The runtime's chat Open-button prompt is replaced for the rest of the page session on ResilienceMesh; it would matter only if a ResilienceMesh model were offered a partner write, which none is. The hosted hold works only from ResilienceMesh's hosted origin; a local ResilienceMesh needs the test copy.

## ADR-025: Show each partner's answer as it arrives; cache code briefly
Status: Accepted (2026-12-06; owner request: "the FireScan result should populate while it is checking the shelter")
Context: On the hosted sites a Cedar Hollow check took about 16 s after the first Allow, and ResilienceMesh showed nothing until the whole turn ended. Timing showed why. The runtime loads a partner's bridge in a fresh hidden frame for discovery and again for every shared action it calls. The keyless mock calls every tool, so FireScan's and ShelterFind's bridges each loaded five times. Each load fetched about 22 modules in import order, and the host's default `Cache-Control: public, max-age=0, must-revalidate` made every module a network round trip (~100 ms), about 1.4 s per frame.
Decision:
- Progressive result. As soon as FireScan's validated result arrives, ResilienceMesh shows it (status, signals, sources, map) with `#rm-result[data-phase="partial"]`. The shelter section then says what is happening: "Waiting for your approval to ask ShelterFind", "ShelterFind is searching…" (`aria-busy`), or ShelterFind's answer as soon as its receipt validates. At the end of the turn the panel is marked `data-phase="final"` and shows the full outcome as before. An UNKNOWN reason is shown only at the end, because a valid answer may still come. Each part is drawn once per distinct answer, so the map does not redraw and an Action Review the visitor has opened is kept.
- No early answer comes from model text; only validated receipts are shown, as before (ADR-013, ADR-023).
- Caching. Each site's `_headers` gives `/runtime/*`, `/js/*`, `/bridge/*` and `/css/*` `Cache-Control: public, max-age=300`, and `/fonts/*` and `/vendor/*` one day. Pages, manifests, networks and other agent artifacts keep the host's revalidate-always default, so a deployment is seen at once. Repeat bridge frames in one visit then load from the browser cache. The official runtime is unchanged.
- Tests: the e2e harness and the live tests wait for `data-phase="final"`; the Phase 3 risk-branch test checks that FireScan's answer is on the page while ShelterFind's card waits; a conformance test checks the cache rules and that pages and artifacts get none.
Consequences: after a deployment, a visitor who loaded the site in the previous 5 minutes may run older code for up to 5 minutes. Fewer frame loads would need a runtime change (reusing the discovery frame) or fewer tools per partner network; neither is done.
- Amended 2026-12-06 (owner: "still taking lots of time"). Cold-cache hosted timing with the mock: FireScan's answer about 2.4 s after Allow, ShelterFind's card 0.3 s later, shelters 2.0 s after its Allow. Nearly all of it is the first load of each partner's bridge frame, whose modules the browser discovers one import level at a time. Two more changes:
  - FireScan's and ShelterFind's `bridge/bridge-actions.js` now import every module their shared actions need at the top, so the browser fetches them in parallel instead of 4–5 levels deep. Measured locally with 150 ms added per request: FireScan's answer 4.4 → 3.1 s, shelters 4.1 → 3.2 s.
  - With a real model, every step waits for model replies (about four before ShelterFind's card). FireScan's and ShelterFind's instructions now ask for at most 3 short sentences when another agent website asks, because the calling page gets the full structured result from the shared action. Less text to generate means a faster reply. The grounding and status rules are unchanged.

## ADR-026: Chat-first layout on all three sites
Status: Accepted (2026-12-08; owner request: "keep only AI Search box as the main function which user will use to talk and get the answers"; mockup v3 approved)
Context: Each site showed a form with a place box beside a separate assistant panel. Two places to ask, and results in a third, were confusing.
Decision:
- One ask box. The runtime's own chat input is the only way to ask, on ResilienceMesh, FireScan and ShelterFind. Before the first question the page shows a heading, the lead text and the box; the conversation appears once a question is sent. The forms (`#place-input`, `#ask-button`, `#check-button`, `#search-button`) are gone.
- Place suggestions inside the box (`shared/js/ask-suggest.js`). The words after the last "near/in/at/for/…" are matched against the demo places and every California Census place, demo first, labelled DEMO or LIVE. Picking one writes an exact question with the place id (for example "Is there a wildfire risk near Ojai? Live check, real place: Ojai (live-ojai).") and Enter picks without sending.
- Verified cards in the conversation (`shared/js/chat-layout.js`). Page code appends its verified result cards to the runtime's message list (`#ns-msgs`), after the consent card that led to them. The runtime only appends there and is unchanged. A new question leaves the previous cards as frozen copies (no ids, buttons, maps or live regions), so the history reads correctly.
- When an answer is complete, the conversation keeps the start of the verified card in view while the assistant's reply arrives under it, until the visitor scrolls or asks again.
- On FireScan and ShelterFind, a sent suggestion also runs the site's own check or search directly, as the form did, so the verified answer needs no model. That direct answer is the one shown for that question. The assistant's own calls for it (the keyless mock calls every tool with the text, without ShelterFind's search options) do not replace it. ShelterFind's options (pets, accessible, distance) are written into the question, so a real model can pass them on.
- "Behind the scenes" panel: a narrow `<details>` beside the chat on wide screens, folded under it below 901 px. It holds:
  - on ResilienceMesh, each agent website's state (Idle, Needs your OK, Asking…, Answered, Declined, No answer), the four steps, the activity feed and this visit's counts;
  - on FireScan and ShelterFind, the checks or searches this visit, ShelterFind's simulated holds, and the public agent files;
  - on all three, the AI model settings and runtime details, and the official guidance links.
  The top bar's "⚙ AI model" button opens the panel at the settings.
- Safety text is unchanged: the safety banner, the AI notice and the three-status rules. FireScan's live-data note now sits in its result card.
Consequences: the runtime's composed mode, consent cards, settings and transport are used as shipped. Typed text that names no listed place goes to the assistant as it is. With the mock, ResilienceMesh then asks FireScan with that text, and an unknown place comes back as FireScan's `UNKNOWN`. The browser tests drive the ask box and suggestions (`askAbout`, `askSite` in `e2e/harness.mjs`). axe-core still finds 0 violations on all three sites at 1280, 390 and 320 px.
- Amended 2026-12-08 (owner report: with a real model, ResilienceMesh showed FireScan's `RISK_SIGNAL_PRESENT` but "The assistant finished without asking ShelterFind", and ShelterFind's card appeared above the question):
  - A model can end its turn without the ShelterFind step. The page cannot force a model, so it no longer depends on it:
    - The suggested question now ends "If there is, find open shelters nearby."
    - The coordinator's instruction now says it must call ShelterFind before answering when FireScan reports a risk signal (within the official 5,000-character budget). The page still declines ShelterFind for any other status (ADR-023).
    - If the turn still ends without ShelterFind after a risk signal, the shelter card offers **Ask ShelterFind for open shelters** and names the destination and the one value sent (the place id). The visitor's click is the approval. The page calls ShelterFind's shared `find_open_shelters` through its action bridge, as it does for the hold (ADR-024), with no model involved. The receipt is validated against the ShelterResult contract and shown as usual, followed by the hold offer.
  - On FireScan and ShelterFind, the page's own check now waits until the runtime has shown the visitor's question (`ChatLayout.whenAsked`, at most 3 s). With a real model the runtime adds the question a moment later, so the card had landed above it.
  - Tests: `e2e/model-skip.test.mjs` uses a fake model that asks FireScan and then skips ShelterFind. It checks the offer, that nothing reaches ShelterFind before the click, the shelters and hold offer after it, and the card order on ShelterFind. The order test fails without the fix.

## ADR-027: A calm start page, an information overlay and a California badge
Status: Accepted (2026-12-09; owner request: "The front page looks very crowded with too many text. Users will feel over whelemed"; mockup v4 approved, "Build it as shown", then refined at the owner's request)
Context: Each start page showed the judge note, the experimental-AI notice, the AI model settings, a "This visit" block, the activity feed and a long "How it works" section around the ask box. The portal covers California only, but its name and title did not say so.
Decision:
- One information overlay per site (`shared/js/info-overlay.js`): a native `<dialog>` opened with `showModal()`, so the page behind is dimmed, inert and out of the keyboard's reach. Escape or Close closes it and focus returns to the control that opened it. Its tabs follow the WAI-ARIA tabs pattern (arrow keys, Home, End), and each scrollable panel can take focus.
  - ResilienceMesh tabs: About (judge note, experimental-AI notice, official guidance), How it works, AI model (the runtime's header, settings and runtime details slots), Activity log.
  - FireScan and ShelterFind tabs: About, The data, For agents, AI model, and their checks or searches this visit.
  - Opened by "ⓘ About" and "⚙ AI model" in the top bar, by an "About this demo, AI and data →" text link at the end of the lead sentence, and by the buttons under "Behind the scenes". A link to a tab's address (for example `#how`) opens it there; closing clears the address.
- Start page: heading, lead sentence, the ask box, the sample places as quiet text links ("Try: Cedar Hollow · demo …", not buttons), and the site's three promises. Headings are one short line: "Check wildfire risk near you" (ResilienceMesh), "Check evacuation signals near you" (FireScan), "Find open shelters near you" (ShelterFind).
- "Behind the scenes" keeps a small mesh diagram. On ResilienceMesh, FireScan's and ShelterFind's nodes show the same state as their pills (idle, needs your OK, asking, answered, declined, no answer), with the seven planned agents faint. On FireScan and ShelterFind, the site sits at the hub, linked to "This page" and ResilienceMesh, and shows the latest check or search. "This visit" counts and the inline activity feed are gone; the log moved to the overlay.
- California: a "CA" badge with the state's outline beside each logo (`role="img"`, "California only"), and "California" in each page title. The product names are unchanged.
- The safety banner stays on every page and is shorter, still with "not an official emergency-warning service" and 911 (ShelterFind's still says it reserves nothing). The full experimental-AI notice moved to About.
Consequences: no runtime change; the settings slot sits in the overlay, which is still inside `#agent-app`. `ChatLayout` no longer opens settings (its `aiButton` option is gone). New `e2e/overlay.test.mjs` checks all three sites: title and badge, banner, About from the lead link, tab keys, Escape, focus return, ⚙ AI model, the `#how` link and the mesh states. axe-core finds 0 violations on every overlay tab at 1280, 390 and 320 px.

## ADR-028: CRUSE generative UI off; markup replies shown as a plain note
Status: Accepted (2026-12-09; owner report: with a real model, ResilienceMesh's reply after ShelterFind's answer showed raw `<cruse-ui version="1" components="[...]">` text)
Context: The three networks kept the official template's `"cruse": {"version": 1}` block, so the runtime offered every agent a `render_cruse` tool and added CRUSE context asking for "one consolidated cruse-ui block". The runtime renders only a fenced ```` ```cruse-ui ```` JSON block or a `render_cruse` call. The owner's model wrote an HTML-like tag with single-quoted pseudo-JSON instead, which the runtime showed as text. CRUSE is an extension outside the MVP minimum profile (spec extract row 7), and the pages already draw their own verified result and shelter cards, so model-drawn widgets duplicate them at best.
Decision:
- Remove the `cruse` block from all three networks. The runtime then offers no `render_cruse` tool and adds no CRUSE context. The component guide in each agent's rules is replaced by "Reply in short, plain Markdown … Never write UI markup, tags or JSON: the page shows the verified result cards itself." The rule against asking the visitor to confirm irreversible actions in chat is kept (the official template test checks it).
- The official build now prints one informational warning, `No "cruse" block …`. The conformance test allows exactly that line and still fails on any other warning.
- A safety net in `shared/js/chat-tidy.js` (`watchMarkupReplies`), on all three sites: once a turn has ended, an assistant reply that still contains `<cruse-ui` or a ```` ```cruse-ui ```` block keeps the words before the markup, shows "The assistant also sent a layout this page does not draw. The verified results are in the cards above." and keeps the raw reply under a collapsed "Technical details". The runtime is unchanged.
Consequences: answers from real models are plain Markdown under the verified cards. The keyless mock is unaffected. `e2e/model-skip.test.mjs` adds a fake model that replies with the owner's markup: it checks that no agent is offered `render_cruse`, and that the reply is tidied with the words kept and the raw text folded away.

## ADR-029: A pinned risk bar and short verified cards
Status: Accepted (2026-12-09; owner report: after FireScan answered, the long card pushed ShelterFind's approval card down, the visitor had to scroll up to read the risk and back down to approve, and at the end the view jumped back up; mockup v5, owner chose "Risk bar only for risk")
Decision:
- On ResilienceMesh, while the latest answer is FireScan's `RISK_SIGNAL_PRESENT`, a red bar sits pinned between the heading and the conversation (`#risk-bar`, sticky under the top bar; at the top of the screen on phones). It shows the place, the first official signal and zone (with "+N more"), its source and update time, the data mode and "In immediate danger, call 911", and where the shelter search stands (needs your OK, searching, N open shelters found, declined, no answer). "Details ↓" opens FireScan's full card. It is built from FireScan's validated result only. `NO_IDENTIFIED_RISK` and `UNKNOWN` show no bar; they stay as cards in the chat, and UNKNOWN still never reads as safe. A new question hides the bar. On phones the bar drops the source line.
- Verified cards stay short on all three sites. FireScan's card keeps the status, the plain explanation, the live-data note, the location, the "why unknown" reasons, the official signals, the map (live places) and who answered. Nearby incidents, the sources table, the scenario time and the disclaimer fold under "Details, sources and freshness". ShelterFind's card shows one row per shelter (name, distance, status, pets and accessible when known, free spaces or "space unknown" / "old figure", a simulated hold if any). The full facts, sources, notes and disclaimer fold under the same disclosure. The safety banner on every page and the risk bar keep the 911 line in view.
- The shelter card waits for ShelterFind's answer: no placeholder card sits between FireScan's card and the approval card. When the answer is complete, the view opens at the newest card (the shelters), not back at FireScan's card; the pinned bar keeps the risk in view. `ChatLayout.reveal` leaves room for the bar. When the "Press Allow" label makes the approval card taller, the conversation scrolls so its buttons stay in view.
Consequences: browser tests read a card's full text with its details opened (`fullText` in `e2e/harness.mjs`). New checks: the bar's content and stage while ShelterFind waits, no bar for no-risk and UNKNOWN, the bar at the top on phones with the shelters under it. axe-core: 0 violations at 1280, 390 and 320 px.
Amendment (2026-12-10, owner request: "when there is no risk also, show that card on top while the page is working on other things"): the bar now shows for every FireScan answer, as soon as it arrives, and stays while the rest of the question runs. `data-status` picks the look. `RISK_SIGNAL_PRESENT`: red, as above. `NO_IDENTIFIED_RISK`: calm teal, "No identified risk · place", "No official evacuation order or warning found here. Not an all-clear: conditions change fast." `UNKNOWN`: grey with amber, "Status unknown · place", the first sentence of FireScan's reason (or ResilienceMesh's own, such as a declined FireScan card, shown at the end of the turn) and "Unknown never means safe: check official alerts." Both keep the source, the data mode and "call 911", and say "Fire weather and shelters: not needed" (or "Finishing the answer…" while the turn runs). The icon is "!", "i" or "?"; no check mark, so nothing reads as safe. axe-core: 0 violations at 1280, 390 and 320 px.

## ADR-030: FireWeather, a fourth agent website for NWS fire-weather alerts
Status: Accepted and built (2026-12-10). The owner chose "FireWeather agent" as the next phase, approved mockup v6 and chose "Every check". Amended the same day, twice: first FireWeather only on a risk signal, then (amendment 3, current) only when FireScan reports no identified risk or UNKNOWN.
Context: FireScan reports official evacuation signals. Red Flag Warnings and Fire Weather Watches from the National Weather Service warn that fires can start and spread fast. Visitors want to know that too, but it is a different kind of signal. The NWS API was checked against the data-rule checklist (docs/07, "FireWeather verification"): it is open data, free for any use, and allows CORS (`*`). A browser's own User-Agent is accepted. Alerts are matched to the point server-side, by zone.
Decision:
- **FireWeather** is its own agent website, `fireweather-demo` on Cloudflare. A person can use it directly, and it publishes a capability, `check_fire_weather`, for agents. Fixture mode is the default: synthetic alerts for the demo places (Cedar Hollow: a Red Flag Warning; Laurel Flats: a Red Flag Warning; others: none or UNKNOWN). Live mode reads `api.weather.gov/alerts/active?point=…&event=Red Flag Warning,Fire Weather Watch` for real California places.
- Status vocabulary stays `RISK_SIGNAL_PRESENT` / `NO_IDENTIFIED_RISK` / `UNKNOWN`. The scope is always "fire weather". A present signal is labelled "Fire weather alert" and the alert's own words (Red Flag Warning or Fire Weather Watch, until when, zone). `NO_IDENTIFIED_RISK` reads "No active Red Flag Warning or Fire Weather Watch". It also says it does not mean there is no fire or no evacuation. Every error is `UNKNOWN`.
- **FireWeather never sets, raises or lowers an evacuation status.** It is not used to decide whether ShelterFind is asked: that still needs FireScan's `RISK_SIGNAL_PRESENT` (ADR-022).
- ResilienceMesh asks FireWeather **on every check**, after FireScan answers, with its own Allow card. The request sends only the place id. Its answer is a short amber card. On the risk branch it also adds one line to the red risk bar ("Fire weather: Red Flag Warning until …"). With no evacuation signal there is no red bar, and the amber card stands alone.
Consequences: one more consent card per question. One more site to build, test and deploy. The owner connects the new Cloudflare Worker (root directory `apps/fireweather`). Tests never call the live NWS API.
As built: the contract is `contracts/fire-weather-result.schema.json` (`fireweather.FireWeatherResult/v1`, scope `FIRE_WEATHER`). ResilienceMesh's tool order is FireScan, FireWeather, ShelterFind; a `WeatherObserver` watches the FireWeather call like the shelter one, validates the result, and gives UNKNOWN reasons `CONSENT_DECLINED`, `SOURCE_UNAVAILABLE`, `MALFORMED_RESPONSE` or `NOT_CONSULTED` when there is no usable answer. Declining FireWeather does not stop the rest of the check. A live answer older than 60 minutes with no alerts is `UNKNOWN` (`SOURCE_STALE`); alerts with status other than Actual, and Cancel messages, are ignored. FireWeather draws no map: fire-weather alerts usually come without a shape.
Amendment (2026-12-10, owner request: "run FireWeather only when there is risk, just like Shelter"): ResilienceMesh asks FireWeather only when FireScan reports `RISK_SIGNAL_PRESENT`, as it does ShelterFind (ADR-023). `WeatherObserver.gate` declines any other FireWeather request before its card appears, so nothing is sent; the activity log says so, the progress step reads "Not needed: no risk signal", no fire-weather card is shown, and the mesh node stays idle. The coordinator's instructions say the same, but the page enforces it. The card order on a risk signal is unchanged: FireScan, FireWeather, ShelterFind. FireWeather still never decides whether ShelterFind is asked. FireWeather itself is unchanged and still answers any visitor or agent directly.
Amendment (2026-12-10, owner report: with a real model, Cedar Hollow reached ShelterFind but "The assistant finished without asking FireWeather"): the instructions said ShelterFind "must" be called but FireWeather only "call", and the model skipped it. The coordinator now must call FireWeather, then ShelterFind, both before answering. As for ShelterFind (ADR-026 amendment), if a model still skips FireWeather on a risk signal, the fire-weather card offers "Ask FireWeather for fire-weather alerts": the visitor's click is the approval, the page sends only the place id to FireWeather's shared `check_fire_weather` through its action bridge, and the answer is validated against the contract. Tested with a fake model that skips both (`e2e/model-skip.test.mjs`).
Amendment 3 (2026-12-10, owner decision, replacing "only on a risk signal": "if there is already a fire and evacuation, why do we need fire weather; if there is no fire, it can check whether a fire may break out"; for UNKNOWN the owner chose "Also on unknown"): ResilienceMesh asks FireWeather only when FireScan answers `NO_IDENTIFIED_RISK` or `UNKNOWN`, and ShelterFind only on `RISK_SIGNAL_PRESENT`. With no FireScan answer (declined, unreachable) neither is asked, because there is no checked place. The page enforces this (`WeatherObserver.gate`, `WEATHER_WHEN`); the coordinator's instructions say it as two "must" rules. FireWeather's alert is a gold line in the calm or grey bar, and the bar's stage reads "Fire weather: needs your OK / checking… / alert in force / no alert found / unknown". FireWeather's own UNKNOWN never reads as "no alert". The wording stays: a Red Flag Warning means conditions let fires start and spread fast; it is not a fire, not a forecast, and not an evacuation order. Air quality (AirWatch) stays planned.
Runtime time limit (2026-12-10, owner report with a real model: "ShelterFind could not be reached … the composition deadline was reached"): the official runtime allows 90 seconds per question (spec §3.1), counting time spent on the approval cards, and is not modified. When that limit, or a model, stops FireWeather or ShelterFind on its branch, the card says so plainly and offers the direct Ask button (visitor's click = approval; place id only; contract-validated); the red bar reads "Shelters: press Ask below". A later direct answer outranks the earlier failure in the partner states. Tested by jumping the page clock past 90 seconds while ShelterFind's card waits (`e2e/phase3.test.mjs`).

## ADR-031: A late Allow still reaches the partner
Status: Superseded by ADR-033 for its cause (2026-12-29): the official runtime no longer counts time on a consent card. The page code stays as a backup and is unused in normal runs. Originally accepted (2026-12-11; owner report: "whenever I delay pressing Allow and press it after a few minutes, the agent stops and says No answer"; owner asked why the clock does not start after Allow)
Context: the official runtime gives each question 90 seconds (`engine.js`: `deadline: Date.now() + 90_000` at the start of the turn; spec §3.1 requires a finite elapsed-time limit). The deadline is checked after the consent card is answered, so time spent waiting on a card counts. An Allow given after the deadline is recorded, then the runtime skips the call ("the composition deadline was reached"). The card itself has no timeout. The runtime is used unchanged (ADR-001, `tools/sync.mjs --check`), and the page cannot pause its clock without patching the runtime or faking `Date.now`, which would change official runtime behaviour.
Decision: when the runtime reports that its deadline skipped a partner the visitor had just allowed, the page sends that one approved request itself, once, through the partner's shared read action on its action bridge, with only the place id, and validates the answer against the contract as usual. ShelterFind and FireWeather (on their branches) are asked this way with no second click. A late Allow on FireScan's own card brings FireScan's answer the same way; the assistant was told FireScan was skipped and will not ask the next partner, so that card offers its Ask button (the visitor's click is the approval). The activity log says "You allowed … after the runtime's 90-second limit for this question had passed, so ResilienceMesh asked … directly, with that approval. Only the place id was sent." A partner turned away before FireScan's late answer counts as "not asked", not "not needed", once that answer calls for it; a later successful answer outranks an earlier failure in the partner states. Only the deadline triggers this, never the per-question call count or a decline.
Consequences: FireScan's config gains `bridgePath`. Tests jump the page clock past the deadline while a card waits (`e2e/phase3.test.mjs`: late Allow on ShelterFind, late Allow on FireScan). Suggestion for the runtime's maintainers, not made here: start or extend the deadline after the visitor's last approval.

## ADR-032: A quieter top menu
Status: Accepted (2026-12-11; owner request: keep the top menu on one line with smaller text, group How it works, About and AI model, combine the partner links into one, and drop the "Demo" label because the safety notice already says "Demonstration only")
Decision: on all four sites the top menu is one row of plain menu items in smaller text (0.86rem; logo 1.15rem; bar 56 px). About and AI model are menu items beside the page links, not outlined buttons; they keep their ids and still open the information overlay. ResilienceMesh lists FireScan, FireWeather and ShelterFind under one "Agent sites" disclosure button (`aria-expanded`, opens on click, Enter or Space; closes on Escape with focus back on the button, on a click elsewhere and when focus leaves); each entry names the site, says what it does and marks that it opens that site. On a phone the open list spans the top bar. The "Demo · live data in beta" and "Demo · synthetic data" labels are removed: the safety notice under the menu says "Demonstration only" on every page, the Try places say "demo" or "live", each answer says whether its data are live or demo, and About explains both.
Consequences: on a phone the menu wraps under the logo (ShelterFind's five items take two rows there). The pinned status bar and `scroll-margin-top` follow the shorter header. `e2e/overlay.test.mjs` checks the one-row menu, the absence of the label and the Agent sites menu at 1280, 390 and 320 px.

## ADR-033: Update to the current official runtime
Status: Accepted (2026-12-29; owner approved after the official testing guide was published)
Context: the sites ran the official runtime and scripts as of `ffae6f2` (2026-12-04). By `b747a43` (2026-12-29) the official skill had 52 runtime commits. Three mattered here: Otari moved its app sign-in to `https://api.otari.ai` with no redirect, so Connect with Otari ended on Otari's error page with the old runtime; time on a consent card no longer counts against the message's 90 seconds (the cause of ADR-031); unclear consent answers count as a decline. The new `build_network.mjs --check` also wants each agent to list the `website_*` tools it calls (toolbox agents). The judges' `conformance/check_site.mjs` passed on all four hosted sites before the update and accepts either form.
Decision: copy `runtime/`, `scripts/` and `templates/` from `skills/agentify-website/` at `b747a43` unchanged into `tools/agentify-website/` and sync them into the four apps. In each `.hocon`, each agent lists the `website_*` tools its instructions name (from the manifest's `actions.agentTools`); ResilienceMesh's coordinator also keeps its three partner network URLs. The build adds one toolbox entry per website tool. `npm test` gives the result: lint, build check, 162 unit and 48 browser tests pass; axe-core finds no violations on the four sites at 1280, 390 and 320 px, with the AI model panel open and closed.
Consequences: the official build check reports no errors on any site. The two late-Allow browser tests now check that, three minutes after a card opened, the runtime itself sends the approved call: nothing is skipped and no second click is needed. Per the official change note (commit `7c2644a`), a site still on a runtime from before toolbox agents (about 2026-12-11) cannot call a partner built this way; sites on a current runtime can. Re-run `conformance/check_site.mjs` on the four hosted sites after the deploy.
