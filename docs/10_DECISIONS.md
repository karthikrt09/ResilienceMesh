# Architecture Decision Log

Statuses: **Accepted** (in force), **Proposed** (recommended, awaiting owner confirmation or a Phase 1 spike), **Pending** (blocked on information), **Superseded**.

## ADR-001: Official specification version
Status: Accepted (2026-12-04)
Revision/tag/hash: MVP Profile 0.3 (`docs/worldwide_agentic_web_mvp_spec.md`). Last changed at commit `a0ceda34e4f2e653223e13e63282abc9b60eaf7c` (2026-11-18). Repository HEAD reviewed: `ffae6f28aeb936b8ed05708c0b88a411736d1f34` (2026-12-04). Latest tag: `0.2.2` (`3130406592209a6bd8116d10abedbbd9578fbe98`). Spec SHA-256: `050c86cd…3763`.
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

## ADR-008: Inference (LLM router) and the "no mandatory LLM" rule
Status: Proposed. **Owner decision required on the paid option.**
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

## ADR-009: Cross-site data transport (bridge actions)
Status: Accepted (2026-12-04)
Finding: in the reference runtime, a peer network running in the caller's browser can reach the peer's live data only through actions the peer shares in `bridge/bridge-actions.js` (a hidden iframe on the peer's origin, with origin-checked messaging). Spec §1.2 and §3.2 call cross-site action transport an extension that is not required for MVP conformance. It is still the official example mechanism, and it is consistent with spec §3.4 ("origin-validated browser messaging").
Decision:
- FireScan shares read-only `check_location_risk` (plus incident-context reads).
- ShelterFind shares read-only `find_open_shelters` and `get_shelter_details`.
- ShelterFind shares one write, `hold_demo_space`: `effect: "irreversible"`, `confirmsInWindow: true`, `callerOrigins` = the exact ResilienceMesh origin (never `"*"`). It opens ShelterFind's own window, which shows the simulated-hold review.
Reads that expose only public published information may use `"*"`, so any agent site can reuse them. That decision is recorded per action in Phase 1 and Phase 3.
MCP is not used, because a static site cannot host an MCP server, and a hosted MCP facade conflicts with "no complicated backend".

## ADR-010: Effects and human approval
Status: Accepted (2026-12-04)
Finding: the patched reference runtime runs `effect: "write"` actions without a dialog, which falls short of spec §3.1 ("MUST ... show the user the destination and arguments before a write").
Decision: no action in any of our sites uses `effect: "write"`. Every state change is `irreversible` (runtime dialog), or a bridge write confirmed in the owner's window. A unit test enforces this. ResilienceMesh's Action Review shows destination origin, action, arguments, simulation label and request ID before the runtime dispatches.

## ADR-011: Repository layout
Status: Proposed (2026-12-04)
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
