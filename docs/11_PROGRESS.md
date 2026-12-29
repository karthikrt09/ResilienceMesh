# Progress Log

## Current phase

Phase 1 is complete (2026-12-04): ResilienceMesh -> FireScan, fixture mode and the `browser://mock` default router, all tests passing. **Stopped before Phase 2**, as instructed. Not deployed: the sites run on localhost only.

## Completed

- Final project context package prepared.
- 2026-12-04: Phase 0, covering the specification, the official examples, the architecture and the data validation (see `docs/14_PHASE0_REPORT.md`).

### 2026-12-04
Completed:
- Read and pinned the official MVP spec: Profile 0.3, commit `a0ceda3`, repo HEAD `ffae6f2` (ADR-001).
- Populated `docs/12_SPEC_REQUIREMENTS_EXTRACT.md` with every MUST/SHOULD, the required files, and the runtime, discovery, peer-loading, inference and security rules, mapped to RM/FS/SF.
- Ran the official tests and examples locally, including headless-Chrome cross-origin linking. Probed the keyless `browser://mock` router in Chromium.
- Validated the three-site architecture against spec §3.2. Changed it to a hub topology, with bridge-shared reads and a bridge write for the simulated hold.
- Defined `FireRiskResult`, `ShelterResult` and `DemoHoldReceipt` (`docs/15_RESULT_CONTRACTS.md`).
- Updated the architecture, capabilities, flow, compliance, data-source and third-party docs. Added ADR-007 to ADR-012.

Tests run (official repo):
- `node --test "tests/**/*.test.mjs"`: 203 pass, 3 skipped, 0 fail.
- Example tests: 34 + 54 + 31, all pass.
- `build_network.mjs --check` on harbor tours: OK.
- Chrome linking check, three IPv4 directions: 7 + 10 + 8 pass.

Decisions: ADR-001 to ADR-012 (see `docs/10_DECISIONS.md`). ADR-007 (hosting) and ADR-008 (inference default and optional paid proxy) need the owner's confirmation.

Known issues/blockers:
- B1: official data hosts were unreachable from the cloud environment, so CAL FIRE, Cal OES and FEMA endpoints, fields, terms and CORS are unverified.
- B2: DevPost rules and judging criteria were not read.
- R1: the mock router calls every tool unconditionally (needs a Phase 1 design spike).
- `CLAUDE.md` still lists "mandatory LLM dependence" as an exclusion. ADR-008 records why the spec overrides it for orchestration, and the owner may want to amend `CLAUDE.md`.

Next best action: start Phase 1 with the prompt below.


### 2026-12-04: Phase 1 (ResilienceMesh -> FireScan)
Completed:
- **FireScan** (`apps/firescan`, `http://localhost:8081/`), a standalone human page:
  - checks 4 fictional demo places for exactly `RISK_SIGNAL_PRESENT`, `NO_IDENTIFIED_RISK` or `UNKNOWN`;
  - UNKNOWN reasons: `OUT_OF_COVERAGE`, `SOURCE_STALE`, `LOCATION_UNRESOLVED`, `LOCATION_AMBIGUOUS`, `UNRECOGNIZED_STATUS`;
  - shows the source, source update time, retrieval time, FIXTURE mode and freshness for every result;
  - has its own assistant, chat and AI settings;
  - publishes the `firescan` network and every public artifact;
  - shares the reads `check_location_risk` and `list_demo_locations` through its bridge with `"*"`.
- **ResilienceMesh** (`apps/resiliencemesh`, `http://127.0.0.1:8080/`), a standalone page:
  - a place form, a result panel, an Agent activity panel, official guidance, and its own assistant, chat and AI settings;
  - its coordinator network (`resiliencemesh_coordinator` + `safety_guide`) names FireScan by network URL, with `link_labels` and `allowed_peers`;
  - the runtime shows a consent card before contacting FireScan; on Allow it fetches FireScan's public files and runs FireScan's front agent in the visitor's browser on the mock router;
  - FireScan's structured result is shown unchanged; a decline, an unreachable FireScan or a malformed result shows UNKNOWN (ADR-013).
- **Tooling:**
  - official skill vendored, pinned and unchanged (`tools/agentify-website/UPSTREAM.md`);
  - `tools/sync.mjs` (runtime, contract and official test-helper copies, with `--check`);
  - `tools/build.mjs` (the official build for both sites, with `--check`);
  - `tools/lint.mjs`.
- **Contract:** `contracts/fire-risk-result.schema.json` (ADR-014).
- **Tests:**
  - `tests/` (conformance, FireScan and ResilienceMesh unit/integration);
  - `e2e/phase1.test.mjs`, 11 Chromium tests, including a third-party caller site on 127.0.0.1:8082 that reuses FireScan.

Tests run (`npm test`, 2026-12-04):
- `npm run lint`: OK.
- `npm run build -- --check` (official `build_network.mjs --check` for both sites): OK, no warnings.
- `npm run test:unit`: 48 pass, 0 fail. This covers the template checks, the risk engine, the contract, the bridge outputSchema, consent-before-contact in the real runner, the observer, and conformance including spec negatives.
- `npm run test:e2e`: 11 pass, 0 fail. This covers both standalone sites, all three statuses via ResilienceMesh, zero FireScan requests before Allow, Decline sends nothing, FireScan offline gives UNKNOWN, third-party reuse, `check_partner.mjs`, and CORS on the public artifacts.

Decisions: ADR-008 option A accepted with the spike result; ADR-009, ADR-011 Phase 1 notes; new ADR-013 and ADR-014.

Known issues and deviations:
- Local URLs only: before hosting, FireScan's https network URL must replace `http://localhost:8081/firescan` in `apps/resiliencemesh/js/config.js`, the hocon `tools` and `link_labels`, and `allowed_peers`. The build prints this reminder.
- In mock mode the chat answer is the mock's raw JSON summary. The page's result panel is the readable answer. With a visitor's key, the same network runs on a real model.
- ResilienceMesh wraps `engine.actions.execute` and `engine.onConsent` from page code (ADR-013); the runtime is unchanged.
- The e2e third-party caller is test-only. Its `partner_rules` deliberately omits a read action, so the build warns for that fixture only.
- B1 (live data validation) and B2 (DevPost rules) remain open. They do not affect fixture mode.

Next best action: owner review of Phase 1. Phase 2 (optional live FireScan) is blocked by B1; see Next action.

### 2026-12-05: Hosting setup (in progress)
- The owner created Cloudflare Workers (Git builds) `firescan-demo` and the ResilienceMesh Worker, connected to this repository.
- Each site folder has `wrangler.jsonc` (an assets-only Worker) and `.assetsignore` (ADR-007 update). `wrangler deploy --dry-run` passes for both.
- Worker build settings: production branch `claude/magical-meitner-ewd5am`, root directory `/apps/<app>`, no build command, deploy command `npx wrangler deploy`.
- The first builds failed because they ran on `main`, which has no `apps/` folder yet. The branch setting is now fixed.
- 2026-12-05: FireScan is live at https://firescan-demo.karthikrt-rt.workers.dev/ (owner verified the page and `agent-manifest.json`). The owner enabled workers.dev, and both Workers use a dedicated `resiliencemesh-builds` token.
- ResilienceMesh now calls FireScan's hosted URL `https://firescan-demo.karthikrt-rt.workers.dev/firescan` in its config, hocon `tools`/`link_labels` and `allowed_peers`. The e2e harness rewrites a temporary copy to `http://localhost:8081`, so the browser tests still control FireScan. Unit: 48 pass; e2e: 11 pass.
- Next: confirm the `resiliencemesh` Worker deploy, then test the hosted ResilienceMesh -> hosted FireScan flow in a browser. This cloud environment cannot reach workers.dev, so the owner checks it. Also set Build watch paths to `apps/<app>/*`.

### 2026-12-05: Hosted demo verified, UI redesign
- The owner verified hosted ResilienceMesh -> hosted FireScan in a browser: a consent card for `firescan-demo.karthikrt-rt.workers.dev`, then RISK_SIGNAL_PRESENT with sources and freshness.
- Following the owner's feedback, the ResilienceMesh UI was redesigned (ADR-015): a two-column workspace, a progress strip with an approval prompt, scroll to the result, a collapsed activity log, and tidied mock replies in both sites' chats.
- Tests: unit 52 pass; e2e 12 pass. The new e2e checks cover the approval prompt, the progress states, the tidied chat with the raw output kept, and a phone layout with no sideways scroll and the result in view.

### 2026-12-05: Brand theme (ADR-016)
- Rebuilt both sites on the owner's brand mockups: a dark navy theme, self-hosted Montserrat (OFL), and a shared `brand.css` with a per-site accent (ResilienceMesh cyan, FireScan amber).
- ResilienceMesh has a hero with an honest network graphic and a Wildfire Response Command Center. It has:
  - real KPI tiles;
  - quick-action chips;
  - a mission timeline;
  - the assistant beside the task;
  - an agent activity feed;
  - a network overview with planned sites marked;
  - official guidance and a "How it works" section.
- Sign In, the map and invented metrics were left out on purpose.
- Tests: unit 52 pass; e2e 12 pass. Desktop and phone screenshots were checked; there were no console errors.

### 2026-12-05: Phase 2, FireScan live mode (ADR-017)
- Owner chose option 1: a personal cloud environment "ResilienceMesh" now allows the official hosts.
- Verified the sources against the live services (`docs/07`):
  - CAL FIRE and Cal OES evacuation-zone layers;
  - the Cal OES county coverage inventory;
  - NIFC current incidents.
  - All four send CORS `*`. The CAL FIRE incidents API has no CORS and is not used.
- The owner approved the terms and all six recommendations.
- Built FireScan live mode (`apps/firescan/js/live/`):
  - shared reads `check_live_location_risk` and `list_live_places`;
  - a "Real places · live (beta)" switch on FireScan's page;
  - each signal's update time and freshness, and each source's link and attribution, in the result view.
- ResilienceMesh has the same switch, off by default. Fixture mode and `check_location_risk` are unchanged.
- Tests:
  - unit: 76 pass, 19 of them new live tests on recorded real responses, covering three statuses, stale records, coverage, and timeout/HTTP/ArcGIS/malformed/unrecognized failures;
  - e2e: 15 pass, 3 new, with ArcGIS routed to the recorded responses.
- A manual live smoke run in Chromium against the real services gave:
  - Ojai `NO_IDENTIFIED_RISK`;
  - the Madera Advisory point `RISK_SIGNAL_PRESENT` (stale);
  - San Francisco `UNKNOWN`;
  - ResilienceMesh → FireScan live for Paradise `NO_IDENTIFIED_RISK`.
- Deployed and verified on the hosted sites. The deployed files match the commit. In Chromium, hosted ResilienceMesh → hosted FireScan gave:
  - demo Cedar Hollow: `RISK_SIGNAL_PRESENT` via `check_location_risk`;
  - live Paradise: `NO_IDENTIFIED_RISK`;
  - live San Francisco: `UNKNOWN`;
  - both live answers came via `check_live_location_risk`, with no console errors.
- Note: Cloudflare's GitHub check for `firescan-demo` reports "failure" with a zero-second duration, while the dashboard shows the same commit Ready and active. Trust the dashboard, or the hosted files.

- Place picker redesign (owner feedback: only 4 places showed): the Demo/Real switch is removed. Both sites now use one grouped list (4 demo places, 32 verified real towns). A Demo/Live tag follows the selection; the FireScan text box auto-detects real places and coordinates. ResilienceMesh quick actions mix demo and live places. Option text is readable in the dark theme.
- Every California city (ADR-018, owner request: some cities were missing): 1,619 official Census places plus 2 featured towns, searchable on both sites with suggestions. A named place is checked against its official boundary, read live, so an order anywhere in the place counts (live smoke: Porterville `RISK_SIGNAL_PRESENT` with 16 stale 2023 order records; Los Angeles and Paradise `NO_IDENTIFIED_RISK`; San Francisco `UNKNOWN`). Tests: 89 unit, 17 browser, all from saved real responses.
- Place search redesign (owner feedback): the dropdown is gone on both sites; one search box with a branded, keyboard-accessible suggestion panel. Type "demo" for the fictional places (judge note under the box); anything else is a real place checked live. Demo Cedar Hollow stays the default. Banners now say demo places are synthetic and live checks use uncertified public data. Tests: 89 unit, 18 browser.
- Portal network (ADR-019, owner approved): the hero graphic and network card now show nine agent websites around ResilienceMesh: FireScan connected; FireWeather, AirWatch, RouteWatch, MobilityHub, ShelterFind, AnimalSafe, CareConnect and PowerWatch planned (not built or connected).
- Map view (ADR-020, owner asked for a fire.ca.gov-style map and chose the USGS basemap on both sites): after a live check, FireScan shows a map of the place's official boundary, its evacuation zones coloured by status (stale ones dashed) and nearby fires, on USGS satellite or topographic tiles (no key). ResilienceMesh shows a compact map with a link to FireScan's full map (`?place=<id>`). Demo places get no map. Tests: 94 unit, 19 browser.
- Owner feedback: the map now sits above "Nearby incident context" on both sites. ResilienceMesh explains where to approve: a note under the form, a highlighted assistant panel and consent card ("Press Allow to continue") while approval waits, and a "Show me the Allow button" shortcut.
- Rules check (2026-12-06, `docs/16`): read the DevPost Official Rules (deadline 11 Jan 2027, 8:00 am PT). The upstream spec and runtime are unchanged since the pin, and the validation script is not released yet. RM and FireScan meet every Stage One requirement; `check_partner.mjs` passes on both hosted sites. Follow-ups F1–F6: bridge redirect warning, private repo with no licence, Otari terms, page CSP, BYOK-key and over-budget tests, re-run the official validator when it is released.
- Fixes from the rules check (ADR-021): a page Content-Security-Policy on both sites; Cloudflare serves exact paths (no bridge `.html` redirect); browser tests show that a visitor's key reaches only their own router (never FireScan) and that an over-budget second FireScan call is stopped and shown. Tests: 95 unit, 21 browser.
- Otari (owner test, 2026-12-06): Connect with Otari works on both hosted sites. The model it fills in, `alibaba/qwen3.8-flash`, failed with `502 All upstream providers failed`; set Model to `alibaba/qwen3-32b` under Advanced settings (the green "real LLM" badge confirms it). The key stays in the visitor's browser and is never in the repository or published files; judges get the keyless mock unless they connect their own key. Submission feedback line: Connect with Otari defaults to a model that returned an unexplained 502. Still to do: confirm a full ResilienceMesh → FireScan check (tool calls) on `qwen3-32b`; the owner reviews Otari's terms.
- Otari approved with conditions (ADR-022): the owner confirmed a full ResilienceMesh → FireScan check (Porterville) works on `alibaba/qwen3-32b`. Both pages now show the review's notices: experimental AI demo (answers can be wrong, check official sources, call 911), the key goes directly from the browser to the visitor's provider, and Otari and Mozilla trademarks with no affiliation. Tests: 96 unit, 21 browser.
- Open-source preparation (owner approved): Apache-2.0 `LICENSE` and `NOTICE`, a public `README.md` (updated after every phase, CLAUDE.md step 7), and a history scan that found no keys, credential files or private data (the only emails are the owner's commit author, which the owner accepted, my commit trailers and a library author credit). Work merged to `main`. Eligibility recorded: Employee Entrant (Cognizant), Employee Prize only, participation encouraged by the company. The owner switches the repository to public.

- Phase 3, ShelterFind (ADR-023): a third independent site, `apps/shelterfind`, with its own search page (place, pets, accessible, radius), assistant, AI settings, manifest, network, CSP and bridge. It shares four reads (`find_open_shelters`, `get_shelter_details`, `check_published_capacity`, `list_demo_locations`) with every site and no write. Synthetic county shelter lists for the four demo places give every outcome: `RESULTS` (capacity known, unknown and stale; a closed shelter never listed), `NO_PUBLISHED_MATCH` (Granite Gap, or a small radius) and `UNKNOWN` (stale Butte list; real places say no live source is enabled). New contracts `ShelterResult` and `CapacityCheck`.
- ResilienceMesh now asks ShelterFind only when FireScan reports `RISK_SIGNAL_PRESENT`. The page declines any other ShelterFind request itself (nothing sent, no card); on the risk branch a second card asks the visitor. The result card shows FireScan's answer, then ShelterFind's shelters (from its validated receipt, nothing reserved), or why there are none. The timeline has a fourth step, and the hero graphic, network card and KPI show ShelterFind connected. Coordinator instructions stay under the 5,000-character budget.
- Tests: 122 unit (ShelterFind engine, contracts, bridge, template checks; ShelterObserver gate and progress), 28 browser (ShelterFind standalone, its assistant, RM risk branch with two cards, no-risk and unknown branches never contacting ShelterFind, ShelterFind declined, ShelterFind offline, `check_partner` and CORS for ShelterFind).
- Not done: the FEMA Open Shelters adapter (unverified endpoint, terms and CORS; host unreachable here; needs owner approval). Hosting: the owner creates the `shelterfind-demo` Cloudflare Worker (root `apps/shelterfind`); until then hosted ResilienceMesh's risk branch shows "ShelterFind could not be reached".

- Phase 3 hosted check (2026-12-06): all three Workers build from `claude/magical-meitner-ewd5am`, and the hosted files match commit `66c031d`. The official `check_partner.mjs` passes for hosted ShelterFind from ResilienceMesh's origin and from any origin. In Chromium with the keyless mock, against the real hosted sites:
  - ShelterFind on its own: Cedar Hollow `RESULTS`, 3 shelters, assistant connected, no console errors.
  - ResilienceMesh, Cedar Hollow: FireScan's card, then `RISK_SIGNAL_PRESENT`, then ShelterFind's card (ShelterFind had received no request before Allow), then `RESULTS` with 3 shelters, "Nothing was reserved", all four timeline steps done. ShelterFind served only its public files, bridge and read code.
  - ResilienceMesh, Laurel Flats (`NO_IDENTIFIED_RISK`) and Granite Gap (`UNKNOWN`): no ShelterFind card and no request to ShelterFind at all.
  - No console errors.

- FEMA Open Shelters validation (owner asked about live shelter data; `gis.fema.gov` allowed in this environment): the FeatureServer answers with CORS `*`, 2,000-record pages, and 22 fields. At check time it listed 6 open shelters nationwide and none in California. Blockers for a live mode: (1) no licence or terms are stated (the item says to contact FEMA-RGO; the data is synced daily from the American Red Cross), a legal question for the owner; (2) no update time per record or layer, so freshness can only be "unknown"; (3) many records have no coordinates or capacity, so distance needs the record's city matched to a Census place (no geocoding). Not enabled; details in THIRD_PARTY.md.

- Owner decision: ShelterFind stays demo-only (ADR-023 amendment). Live data will come from other planned agents (weather, air quality, roads) after each source is validated.

- Phase 4, Action Review and simulated hold (ADR-024):
  - ShelterFind shares one write, `hold_demo_space`: irreversible, only for ResilienceMesh's exact origin, confirmed in ShelterFind's own window, no personal details. It is offered to no model. It is idempotent per request ID, one hold per shelter per browser, and holds only where capacity is known and current. New contract `DemoHoldReceipt`.
  - ShelterFind's page has a "Simulated holds" panel with the active holds, an audit log and Reset, and marks held shelters in its results.
  - ResilienceMesh offers a hold under ShelterFind's results (Oak Grove for Cedar Hollow). Its Action Review shows the destination, action, arguments, data sent, request ID and SIMULATED labels.
  - Reject sends nothing. Approve opens ShelterFind's window through the runtime's action bridge; the visitor confirms there. The page then shows the receipt (DEMO-HOLD-0001, 137 of 250 left, simulated) with a link to ShelterFind's holds.
  - A cancel in the window holds nothing. A closed window is "outcome unknown", with a visitor-only retry using the same request ID. Every step goes to the activity feed.
  - How-it-works step added. Fixed the stale "calls only FireScan" note in RM's manifest.
  - Tests: 135 unit (`holds.test.mjs`: rules, idempotency, refusals, store, contract, bridge definition, receipt binding) and 31 browser (`e2e/phase4.test.mjs`: reject, approve and confirm, cancel, closed window and retry, no offer without shelters, a third-party caller cannot see the hold). Lint and build checks pass. Checked by screenshot at desktop and phone widths.
  - Not done yet: the hosted check of the hold (after the Workers rebuild from this branch). Remaining Phase 4 polish (wider accessibility and responsiveness review, the under-90-second run-through) is next.

- Phase 4 hosted check (2026-12-06): both Workers rebuilt; the hosted hold files match commit `43a9e2a`. In Chromium with the keyless mock, against the real hosted sites:
  - ResilienceMesh, Cedar Hollow: `RISK_SIGNAL_PRESENT`, ShelterFind `RESULTS`, offer at Oak Grove. The Action Review names `https://shelterfind-demo.karthikrt-rt.workers.dev`, `hold_demo_space · irreversible · SIMULATED`, `{"shelterId":"SF-VEN-01","spaces":1}` and a request ID.
  - Reject: `REJECTED`, no ShelterFind window and no bridge request.
  - Cancel in ShelterFind's window: `DECLINED`, nothing held.
  - Window closed without an answer: `UNKNOWN` ("will not repeat it on its own"). The visitor's retry opened ShelterFind's window with the same request ID and the hosted caller origin; confirm gave `HELD DEMO-HOLD-0001`.
  - Hosted ShelterFind's page (same browser) listed DEMO-HOLD-0001 with the request ID and caller, marked Oak Grove in its results, and audited the cancel and the hold. Reset released it.
  - ShelterFind's hosted bridge offers `hold_demo_space` only to ResilienceMesh's origin; a stand-in third-party origin saw the four reads only.
  - Every step appeared in ResilienceMesh's activity feed. No console errors.

- Phase 4 polish (2026-12-06):
  - Accessibility scan with axe-core 4.14 (WCAG 2.0/2.1 A and AA plus best practice), run from a scratch folder and not added to the repository. It covered all three sites in their key states: FireScan before and after a check; ShelterFind before and after a search and with a hold; ResilienceMesh before asking, with the Action Review, and with the receipt; ShelterFind's hold window. Widths: 1280, 390 and 320 px.
  - Fixed: the safety banner is now a landmark (`role="note"` removed from the `aside`). The consent card's request and "Allowed" text now meet AA contrast on our dark card (our CSS only; the runtime is unchanged). Source tables are focusable, named scroll regions, so keyboard users can scroll them; the two on ResilienceMesh have distinct names. After the fixes: 0 violations in every state at every width.
  - Phone widths: no page scrolls sideways at 390 or 320 px. Only the source tables scroll inside their own region, the allowed exception for data tables. ResilienceMesh's nav now links to ShelterFind as well as FireScan.
  - Timed run-through on the hosted sites (Cedar Hollow, two Allows, Review, Approve, Place simulated hold): receipt after 21 s at machine speed, and 52 s with a 5-second pause before each of the six clicks. The demo fits well under 90 seconds; each partner network takes about 8 s to run in the browser.
  - Regression checks for the fixes added to `e2e/phase4.test.mjs`. Tests: 135 unit, 31 browser.

- Faster-feeling results (ADR-025, owner request): ResilienceMesh now shows FireScan's validated answer as soon as it arrives, with the shelter section saying it is waiting for approval or that ShelterFind is searching, then ShelterFind's answer as it arrives. Cause of the wait, measured on the hosted sites: each shared action call loads the partner's bridge in a new frame (5 per partner with the mock), and every module was revalidated with the server one by one (~1.4 s per frame, ~16 s per check). Code files now get a 5-minute browser cache in `_headers`; pages and agent artifacts are unchanged. Tests: 135 unit, 31 browser.

- ADR-025 hosted check (all three Workers on `aeef7cf`; code files now `max-age=300`; ShelterFind's header took about two more minutes to reach the edge): Cedar Hollow, after the FireScan Allow, FireScan's answer is on the page in 2.0 s (was about 8 s, and only at the end of the turn), and ShelterFind's card follows at 2.2 s. After the ShelterFind Allow, its shelters show in 1.9 s (was about 8 s). Whole demo with the hold: 7.3 s at machine speed (was 21 s) and 38 s with 5-second pauses (was 52 s). No console errors.

- Speed, second pass (ADR-025 amendment): partner bridges now fetch their modules in parallel (about 25–30% faster first loads in a 150 ms-latency test), and FireScan and ShelterFind give other agent websites a 3-sentence answer, which shortens real-model replies. With the keyless mock the hosted gaps were already about 2 s; a real model adds its own reply time to every step.

- Real-model timing (2026-12-06, owner's Otari key, hosted sites, Cedar Hollow, Allows clicked at once; seconds from Ask to FireScan's card / FireScan's result / ShelterFind's card / final answer):
  - `alibaba/qwen3-32b`: 7.9 / 19.3 / 49.3 / 140.8. Every call "thinks" first (hidden reasoning tokens), and Otari served it at about 12 tokens a second, so single replies took up to 45 s.
  - `alibaba/qwen3-235b-a22b-instruct-2507`: 2.4 / 5.6 / 9.8 / 28.7. Both partners asked, correct statuses.
  - `alibaba/qwen3-30b-a3b-instruct-2507`: 2.4 / 5.2 / 11.3 / 39.9. Correct.
  - `google/gemini-3.1-flash-lite`: 3.4 / 8.4 / 12.6 / 22.5. Correct.
  - Tried and rejected: adding Qwen3's `/no_think` switch to the three sites' instructions. It removed the thinking, but in 2 of 2 local runs ResilienceMesh then answered without asking ShelterFind, so it was reverted. Nothing in the sites changed; the README now suggests a non-thinking model.

- Chat-first redesign (ADR-026, 2026-12-08; owner-approved mockup v3):
  - All three sites now have one ask box: the assistant's own chat input, with place suggestions inside it. Verified result cards appear in the conversation, and a "Behind the scenes" panel sits on the right (folded under the chat on phones). The forms are gone.
  - Fixed while testing:
    - After an answer, the conversation scrolled to its end, so FireScan's long verified card was out of view on phones. It now opens at the start of the card.
    - ShelterFind's search options could be overridden by the mock's own search without options. The page's search with the options is now the answer shown, and the options are written into the question.
    - FireScan's live-data note was hidden once the chat started; it now sits in the result card.
  - Tests: 140 unit (new `tests/chat-first.test.mjs` for the suggestion logic) and 31 browser tests, rewritten for the ask box. Lint and build checks pass.
  - axe-core (WCAG 2.0/2.1 A and AA plus best practice): 0 violations on all three sites, in every key state, at 1280, 390 and 320 px; no page scrolls sideways.
  - Hosted check (all three Workers on `2384e1f`, Chromium, keyless mock):
    - ResilienceMesh, Cedar Hollow chip and two Allows: `RISK_SIGNAL_PRESENT` and ShelterFind `RESULTS`, both cards in the conversation, both agents "Answered", 8.7 s.
    - A second question, Laurel Flats: `NO_IDENTIFIED_RISK`, ShelterFind not asked, and the earlier cards kept as frozen copies.
    - FireScan and ShelterFind chips gave `RISK_SIGNAL_PRESENT` and `RESULTS` (3 shelters).
    - No console errors.

- Owner report with a real model (2026-12-08): ResilienceMesh's model skipped ShelterFind after `RISK_SIGNAL_PRESENT`, and ShelterFind's card appeared above the question. Fixed (ADR-026 amendment):
  - The question now asks for shelters on a risk signal, and the coordinator's instruction is firmer.
  - If the model still skips it, the shelter card offers **Ask ShelterFind for open shelters**, which asks ShelterFind directly through its action bridge after the visitor's click.
  - Specialist sites now place their card after the question appears.
  - Tests: 140 unit, 33 browser (new `e2e/model-skip.test.mjs` with a fake skipping model).
  - The owner's Otari key now returns 401, so the real model was not re-run here.
  - Hosted check on `c64668f`:
    - With a fake model that skips ShelterFind (the same fake as the test, answered in the browser), the offer appeared, and the click gave `RESULTS` with 3 shelters from hosted ShelterFind.
    - The keyless mock flow is unchanged: Cedar Hollow `RISK_SIGNAL_PRESENT` and `RESULTS` in 4.8 s, Laurel Flats without ShelterFind, FireScan and ShelterFind correct, no console errors.
  - Time to the first approval card is the model's first reply. With the mock the card shows in under a second; with real models it was 2–10 s in earlier runs.

- Calm start page (ADR-027, 2026-12-09; owner-approved mockup v4, then refined):
  - The judge note, AI notice, AI model settings, How it works and the activity log moved into one overlay (a modal dialog with tabs), opened from the top bar, an "About this demo, AI and data →" link in the lead sentence, and "Behind the scenes". "This visit" counts are gone.
  - "Behind the scenes" now shows a small mesh diagram whose nodes follow each agent website's state.
  - A "CA" badge with the state outline sits beside each logo, and every page title names California. Headings are one short line, such as "Check wildfire risk near you". The sample places are quiet text links.
  - Tests: 140 unit, 37 browser (new `e2e/overlay.test.mjs`). Lint and build checks pass. axe-core: 0 violations on the start pages, flows and every overlay tab at 1280, 390 and 320 px.

- Owner report with a real model (2026-12-09): after ShelterFind answered, ResilienceMesh's reply was raw `<cruse-ui …>` markup. Fixed (ADR-028): CRUSE generative UI is off on all three sites, the agents are told to reply in plain Markdown, and any markup reply that still arrives is replaced by a plain note with the raw text folded under "Technical details". Tests: 140 unit, 38 browser (new markup test with a fake model).

- Pinned risk bar and short cards (ADR-029, 2026-12-09; mockup v5, "Risk bar only for risk"): on a risk signal ResilienceMesh pins a red bar with the place, signal, source time, 911 and the shelter stage above the conversation. Verified cards on all three sites show the essentials, with sources and context under "Details, sources and freshness". The view now follows the newest step and no longer jumps back up. Tests: 140 unit, 38 browser; axe-core clean at 1280, 390 and 320 px.

## Next action

Phase 4 and the chat-first redesign are done and verified on the hosted sites. Next, as the owner chooses: the first live-data agent (FireWeather, starting with validating the NWS API), Phase 5 (MobilityHub, stretch), or Phase 6 hardening and submission (demo video, screenshots, testing instructions; decide whether `main` is updated).

## 2026-12-10: FireWeather (ADR-030), design approved
- NWS alerts API verified (docs/07): open data, CORS `*`, point matching by zone, fields and freshness recorded. Today there are no active California fire-weather alerts.
- Mockup v6 approved. The owner chose that ResilienceMesh asks FireWeather on every check.
- Next: build `apps/fireweather` (contract, fixtures, live adapter, site, capability), wire ResilienceMesh, add tests and docs, then deploy (the owner connects the `fireweather-demo` Worker).

## 2026-12-10: FireWeather built and wired into ResilienceMesh (ADR-030)
- New site `apps/fireweather`: contract `FireWeatherResult/v1`, synthetic demo alerts (Cedar Hollow and Laurel Flats: Red Flag Warning; Granite Gap: none; Dry Creek Bend: feed unavailable, so UNKNOWN), a live NWS adapter for every California place, its own assistant, and shared reads `check_fire_weather` and `list_places`.
- ResilienceMesh asks FireWeather after FireScan on every check, with its own Allow card. A gold card shows the alerts; on a risk signal the red bar gains one gold fire-weather line. Shelters still depend only on FireScan.
- Tests: 161 unit (18 new FireWeather tests, all from saved NWS responses), 42 browser (new `e2e/fireweather.test.mjs`; the ResilienceMesh flows now include the FireWeather card). Lint and build checks pass. axe-core: 0 violations on all four sites, their flows and every overlay tab at 1280, 390 and 320 px.
- Next action: the owner connects the Cloudflare Worker `fireweather-demo` (root directory `apps/fireweather`), then a hosted check of all four sites. After that, Phase 6 hardening and submission.

## 2026-12-10: FireWeather only on a risk signal; a status bar for every answer
- Owner requests: run FireWeather only when there is risk, like ShelterFind (ADR-030 amendment), and show the bar on top for no-risk answers too while the page works (ADR-029 amendment).
- ResilienceMesh's page now declines any FireWeather request unless FireScan reported `RISK_SIGNAL_PRESENT`; nothing is sent. The pinned bar shows for every FireScan answer: red (risk), calm teal (no identified risk, "Not an all-clear") or grey (unknown, "never means safe").
- Tests: 162 unit, 42 browser (the no-risk and unknown flows check the bar and that FireWeather gets no request; two timing-sensitive checks now wait for the real condition). axe-core: 0 violations for all three bar states at 1280, 390 and 320 px.
- Hosting: `fireweather-demo` Worker set to the branch and `apps/fireweather`; a build was triggered. Next: owner confirms the FireWeather build, redeploys ResilienceMesh, then a hosted check of all four sites.

## 2026-12-10: A model skipped FireWeather (owner report)
- With a real model, Cedar Hollow (risk signal) reached ShelterFind, but the fire-weather card said "The assistant finished without asking FireWeather". Cause: the coordinator's instructions made ShelterFind a "must" but FireWeather optional-sounding.
- Fix (ADR-030 amendment): FireWeather is now a "must" before answering on a risk signal, and the page offers "Ask FireWeather for fire-weather alerts" when a model skips it, as it already did for ShelterFind. Tests: 162 unit; model-skip browser test now covers both partners.

## 2026-12-10: FireWeather when there is no evacuation signal (ADR-030 amendment 3)
- Owner decision: fire weather matters when there is no fire yet. ResilienceMesh now asks FireWeather on `NO_IDENTIFIED_RISK` or `UNKNOWN`, and ShelterFind only on `RISK_SIGNAL_PRESENT`. The calm or grey bar carries FireWeather's gold line and stage.
- Owner report: with a real model, ShelterFind hit the runtime's 90-second limit per question (approval time counts). The shelter and fire-weather cards now explain it and offer the direct Ask button; the red bar says "Shelters: press Ask below".
- Tests: 162 unit, 45 browser (new: FireWeather skipped by a model on Laurel Flats; ShelterFind stopped by the 90-second limit, reproduced with the page clock). axe-core: 0 violations for all bar states at 1280, 390 and 320 px.
- Next: owner redeploys and retries with a real model; then Phase 6 (submission). Air quality (AirWatch) remains planned.

## 2026-12-11: A late Allow still reaches the partner (ADR-031)
- Owner report: pressing Allow after a few minutes gave "No answer". Cause: the official runtime's 90-second limit per question counts the time a card waits; a late Allow is recorded, then the call is skipped. The runtime stays unchanged.
- Fix: the page sends the approved request itself through the partner's shared read (place id only, contract-validated). ShelterFind and FireWeather need no second click; after a late FireScan Allow, FireScan's answer arrives and the next card offers its Ask button.
- Tests: 162 unit, 45 browser (two late-Allow tests using the page clock). Next: owner retries on the hosted site after the Worker rebuilds.

## 2026-12-11: Key note under the ask box
- Owner request: tell visitors, where they ask, that the demo needs no key and that a real AI uses their own provider. All four sites now show under the ask box: "The demo assistant is free and needs no key. For answers from a real AI, connect your own provider under ⚙ AI model: your key stays in your browser and is never sent to this site." The link opens the AI model settings.
- Tests: 162 unit; overlay browser suite 5 (new test for the note and its link on all four sites). axe-core: 0 violations on every start page and overlay tab at 1280, 390 and 320 px.

## 2026-12-11: A quieter top menu (ADR-032)
- Owner request, mockup approved first: smaller one-line menu; How it works, About and AI model together; the three partner links under one "Agent sites" menu on ResilienceMesh; the "Demo" label removed on all four sites (the safety notice already says "Demonstration only").
- Tests: 162 unit, 48 browser (two new: the one-row menu on every site, and the Agent sites menu by mouse and keyboard at 1280, 390 and 320 px). axe-core: 0 violations on all four start pages at 1280, 390 and 320 px, with the menu open and closed.
- Next: owner checks the hosted sites after the Workers rebuild.

## 2026-12-27: Repository public; clean Cloudflare builds
- The judges' conformance check (`conformance/check_site.mjs`, official repo) passes on all four hosted sites (run by the owner). The repository history was scanned again (no keys or secret files), `main` was brought up to date, and the owner made the repository public.
- `.gitignore` now covers `.env`, `.env.*` and `.dev.vars`; each site's `.assetsignore` now leaves out `.wrangler/`, where wrangler writes temporary files while it deploys (two such files had been published).
- Failing builds explained: each push also ran a preview build. FireScan's preview root directory was empty (every FireScan preview failed since 10 Dec), and a push to `main` ran failing preview builds for all four. The owner turned preview builds off on all four Workers; production builds from `claude/magical-meitner-ewd5am` succeed.
- Next: Phase 6 submission (write-up, screenshots, video under 2 minutes with the owner's own narration) before 11 Jan 2027, 8:00 am PT.

## 2026-12-27: DevPost draft
- `docs/17_DEVPOST_SUBMISSION.md`: name, tagline, links, the write-up sections, built-with tags, the Otari answer, screenshots and a timed video script under 2 minutes. README intro corrected to the current flow (ShelterFind on a risk signal, FireWeather otherwise).
- Next: owner edits the text in their own words, records the video with their own narration, and submits before 11 Jan 2027, 8:00 am PT.

## 2026-12-29: Current official runtime (ADR-033)
- Runtime, scripts and templates re-pinned to official `b747a43`, unchanged, on all four sites. Connect with Otari signs in at api.otari.ai again; time on consent cards no longer counts against the 90 seconds.
- Each agent lists its website tools; the official `build_network.mjs --check` reports no errors. `check_partner.mjs` accepts ResilienceMesh, FireScan and ShelterFind (FireWeather is not reachable from this session).
- Checks: lint, build check, sync check, 162 unit, 48 browser tests; axe-core 0 violations.
- Next: owner re-runs `conformance/check_site.mjs` on the four hosted sites (with `CONFORMANCE_OTARI_API_KEY` for the one real model request) and `check_partner.mjs` on FireWeather.
