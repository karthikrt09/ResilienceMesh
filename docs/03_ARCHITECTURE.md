# Architecture

Updated after Phase 0 (2026-12-04). Decisions: ADR-002, 003, 007, 008, 009, 010 and 011 in `docs/10_DECISIONS.md`.

## Mechanism (official spec §3.2, reference runtime)

ResilienceMesh does **not** call FireScan or ShelterFind as APIs. Its coordinator agent lists their published network URLs as tools. When the coordinator calls one, the official browser runtime does the following:
1. Asks the visitor on a consent card that names the partner, its host and the request.
2. Fetches the partner's `agent-manifest.json`, network JSON and `links.json` (CORS), and validates them.
3. Loads the partner's `bridge/action-bridge.html` in a hidden iframe on the partner's origin. The bridge offers only the actions the partner chose to share with this caller origin.
4. Runs the partner's front agent **in the visitor's browser**, on ResilienceMesh's active router and limits, with only the request text: no chat history and no `sly_data`.
5. Returns the partner's answer through the normal tool-result path.

Partner data comes only from the partner's own code running on the partner's origin (bridge reads). Partner writes open the partner's own window, where the visitor confirms.

## Logical flow (hub topology)

```text
User
  |
  v
ResilienceMesh page + official runtime (router: browser://mock default | BYOK)
  |
  |-- [consent] peer network https://<fs>/firescan --> FireScan bridge read
  |                                                     check_location_risk
  |                                                       +--> fixture adapter (default)
  |                                                       +--> live adapters (optional, Phase 2, after validation)
  |<-------------- FireRiskResult (via partner answer) --|
  |
  |-- if RISK_SIGNAL_PRESENT --[consent]--> https://<sf>/shelterfind --> ShelterFind bridge reads
  |                                                                      find_open_shelters / get_shelter_details
  |<------------------------------- ShelterResult ----------------------|
  |
  v
Consolidated response -> Action Review (RM) -> hold_demo_space (SF bridge write,
                                                opens SF window, visitor confirms)
                                                -> DemoHoldReceipt; SF page shows hold + audit
```

## Sites

| Site | Human UI | Published network | Shared with other agent sites |
|---|---|---|---|
| ResilienceMesh | Location + question, consolidated answer, Action Review, Agent activity, conformance page | Coordinator (front) + helper agent; tools = local reads + FS/SF network URLs | Its own network (callable by others; no writes shared) |
| FireScan | Location search, risk status, incident context, source/freshness | FireScan front agent with `website_*` reads | Reads: `check_location_risk`, `find_nearby_incidents`, `get_incident_details` |
| ShelterFind | Shelter search, filters, published status/capacity, simulated holds + audit, reset | ShelterFind front agent with `website_*` reads (+ local irreversible hold) | Reads: `find_open_shelters`, `get_shelter_details`; Write: `hold_demo_space` (exact RM origin only) |

## Repository layout (ADR-011)

```text
apps/
  resiliencemesh/   index.html, site.js, site-actions.js, <net>.hocon, <net>.network.json (built),
                    agent-manifest.json, links.json, _headers, runtime/ (official copy), bridge/, tests/
  firescan/         same shape + data/fixtures + adapters/
  shelterfind/      same shape + data/fixtures + bridge/write-window.js (hold)
  mobilityhub/      stretch only
contracts/          JSON Schemas (FireRiskResult, ShelterResult, DemoHoldReceipt), copied into apps
tools/              runtime sync/verify, pinned copies of official build/serve/check scripts
e2e/                Playwright cross-origin tests (three local host names)
docs/ prompts/
```

ResilienceMesh never imports FireScan or ShelterFind code. Shared contracts are copied JSON Schemas, not runtime imports.

## Data adapter model

Each specialist site has:
- a deterministic fixture adapter (the default);
- optional live adapters, approved only after `docs/07` validation;
- normalized results (`docs/15_RESULT_CONTRACTS.md`) with `SourceRef` provenance;
- explicit `UNKNOWN` handling for failure, staleness and coverage gaps.

## Inference (ADR-008)

- Default router: `browser://mock`, the reference runtime's keyless deterministic mock, labelled "MOCK LLM" in the UI.
- BYOK router: hosted Otari by default. The visitor can pick OpenRouter or any OpenAI-compatible provider that allows CORS.
- Peers always run on ResilienceMesh's router. The visitor's key never reaches FireScan or ShelterFind.
- Optional, owner decision: a publisher-funded capped proxy.

## Hosting (ADR-007)

Three static HTTPS origins (Cloudflare Pages recommended). Each site's `_headers` file sets:
- `Access-Control-Allow-Origin: *` on the public agent files;
- a CSP on `runtime/sandbox-worker.js`;
- no frame blocking on `bridge/`;
- a page CSP that allows the LLM routers and partner origins.

## Database

None. ShelterFind's simulated holds live in ShelterFind-origin localStorage with a reset control.
