# Phase 0 Report: Specification, Examples, Architecture and Data Validation

Date: 2026-12-04. Scope: Phase 0 only. No product code was written.

## 1. What was read

- The official MVP specification in full: `docs/worldwide_agentic_web_mvp_spec.md`, Profile 0.3, pinned in ADR-001.
- The official repository README (challenge framing and FAQ), `docs/quickstart.md`, `docs/providers/*`, `docs/agentic_websites.md` and `SECURITY.md`.
- The `skills/agentify-website` skill: SKILL.md, all five references, the templates, the scripts and the runtime README. We also read the runtime source for routing, mock, consent and trace behaviour.
- Three agentified examples and the linking-test fixtures.

## 2. What was run (commands and results)

All commands were run from a clone of `cognizant-ai-labs/agentic-web` at `ffae6f2`, with Node v22.23.5 and Chromium 1243 (Playwright build).

| Command | Result |
|---|---|
| `node --test "tests/**/*.test.mjs"` | 206 tests: **203 pass, 0 fail, 3 skipped** |
| `node --test "examples/guesthouse_agentified/tests/*.test.mjs"` (and the same for harbor tours and pizza) | 34/34, 54/54, 31/31 **pass** |
| `node skills/agentify-website/scripts/build_network.mjs examples/harbor_tours_agentified/marrow_point_harbor_tours.hocon --manifest examples/harbor_tours_agentified/agent-manifest.json --check` | **OK**, all published files up to date |
| `node tests/linking/chrome/run_linking_check.mjs --chrome <no-sandbox wrapper> --direction caller-to-gh` | **7 passed**, 0 failed |
| the same with `--direction gh-to-tours` | **10 passed**, 0 failed. Includes C9 (partner bridge read), C10 (partner write booked in the partner's own window) and C11 (partner write cancelled) |
| the same with `--direction tours-to-gh` | **8 passed**, 0 failed |
| Full run with all directions | Could not start the pizza site on `[::1]`: this container has no IPv6 (`EAFNOSUPPORT`). This is an environment limit, not a spec issue. |
| Manual probe: copies of harbor tours and guesthouse with `llm_router.base_url = "browser://mock"`, served by `serve_site.mjs` on `localhost:8081` and `127.0.0.1:8080`, driven in Playwright | The keyless mock worked. The consent card ("Contact Tidewhistle Guesthouse on your behalf? 127.0.0.1:8080 · est. ~166 tokens (~$0.00 (mock))") appeared before any request to the partner. After Allow, the partner manifest, network, `links.json` and bridge loaded cross-origin, and the partner's real `get_guesthouse_state` data came back to the caller. The mock also tried every other tool (including a third partner), and the answer was raw JSON prefixed "(mock summary)". |
| `build_network.mjs --check` on the mock-router manifest | **OK**: the official build accepts `mock: true` |

Note: headless Chrome must run with `--no-sandbox` as root in this container (wrapper script in the session scratchpad). In CI, use Playwright's bundled launcher, which handles this.

## 3. What the specification requires (summary)

The full table is in `docs/12_SPEC_REQUIREMENTS_EXTRACT.md`.

1. **Portable network (Tenet 1).** Each site publishes a data-only Neuro SAN network (HOCON source, resolved JSON for browsers), with:
   - a network name, description and front agent;
   - for each agent: a unique name, a description, instructions, a JSON Schema for inputs and a list of tools;
   - explicit `sly_data` allow rules, with deny as the default.
2. **Browser execution (Tenet 2).** A JavaScript runtime in a normal page:
   - validates the network before any model call;
   - runs the agent loop and dispatches tools;
   - validates action arguments, and shows destination and arguments before any write;
   - reports unknown outcomes and never retries them;
   - enforces execution limits.
3. **Peer loading.** A peer network is addressed as `https://site-base/<network_name>`, and the runtime:
   - fetches `agent-manifest.json`, matches the name exactly (or fails), and validates the network;
   - runs the peer in the caller's browser on the caller's router;
   - asks for consent before each third-party origin (showing origin and purpose);
   - enforces `allowed_peers` per hop.
4. **Minimum public files.** `agent-manifest.json`, the resolved network JSON and `links.json`. The public agent artifacts need CORS, and production must use HTTPS.
5. **Pluggable inference (Tenet 3).** A default router is optional, and BYOK is optional. When BYOK is offered, the user can set the router, model and key. The key never reaches peers, URLs, prompts or traces. A missing key stops with a clear error, and stored profiles can be deleted.
6. **Security.** Peer instructions are untrusted. Execution fails closed. Confirmation is owned by the runtime and bound to the reviewed proposal. Execution is observable.
7. **Interop checks (§6).** A two-agent network on HTTPS. It runs with the default router (and BYOK if offered). It calls an internal agent plus a grounded capability. It loads a named network from a second origin after approval. It shows that the key and `sly_data` don't leak. It stops an invalid network, a cycle, an over-budget request and a denied origin, with visible errors.
8. **Challenge README.** Each site must also offer "an interface that allows users to configure the LLM and keys to use".

## 4. Does our architecture comply?

Yes, with changes. Three independently hosted agent sites, where ResilienceMesh loads FireScan's and ShelterFind's published networks by URL after consent, is exactly the spec's §3.2 peer-loading protocol. The official examples (three linked Marrow Point sites) demonstrate the same pattern, and their checks pass here.

## 5. Required changes

1. **Topology: hub, not chain** (ADR-003). ResilienceMesh calls FireScan, then calls ShelterFind only on a risk signal. FireScan does not call ShelterFind.
2. **Data crosses sites through bridge-shared actions** (ADR-009). A peer's network runs in *our* browser and can reach the peer's data only through reads the peer shares in `bridge/bridge-actions.js`. FireScan and ShelterFind must share their reads, with schemas, using the result contracts in `docs/15_RESULT_CONTRACTS.md`.
3. **Simulated hold = ShelterFind bridge write** (ADR-009, ADR-010). The hold is irreversible and confirmed in ShelterFind's own window. It is stored in ShelterFind's origin storage, so ShelterFind's page shows the change. No `effect: "write"` is used anywhere, which closes the reference runtime's §3.1 gap.
4. **An LLM router is required** (ADR-008). This conflicts with our "no mandatory LLM" rule, and the spec wins. Mitigation: the default router is the reference runtime's keyless `browser://mock`, with BYOK for real models. Facts still come only from deterministic site actions. An optional capped publisher-funded proxy needs the owner's approval.
5. **Every site needs the runtime chat, the AI-settings panel and the published files.** FireScan and ShelterFind each also get their own human UI and their own assistant, so each site stands alone.
6. **Repository layout** (ADR-011): `apps/*` static sites with a copied official runtime. Contracts are copied, and fixtures are owned per site (no shared fixture package).
7. **Hosting** (ADR-007): three HTTPS origins on Cloudflare Pages (or Netlify), with a `_headers` file for CORS and CSP.
8. **Docs updated to match**: architecture, capabilities, flow and compliance matrix.

## 6. Final recommended technical architecture

```text
Visitor browser (one tab on ResilienceMesh origin)
 ├─ ResilienceMesh page (human UI: demo location + question, results, Action Review, Agent activity)
 │   └─ official runtime (copied) ── router: browser://mock (default) | BYOK router (Otari/OpenRouter/…)
 │       └─ RM network: coordinator (front) + helper agent
 │            tools: website_<rm local reads>, https://firescan.<host>/firescan, https://shelterfind.<host>/shelterfind
 │
 ├─[consent card]→ FireScan public files (CORS): agent-manifest.json, firescan.network.json, links.json
 │      └─ hidden iframe: firescan bridge/action-bridge.html → bridge-actions.js
 │            reads: check_location_risk → FireRiskResult (fixture | optional live adapter)
 │
 └─[consent card, only on RISK_SIGNAL_PRESENT in LLM mode]→ ShelterFind public files (CORS)
        └─ hidden iframe: bridge reads find_open_shelters, get_shelter_details → ShelterResult
        └─ ShelterFind window (on Approve): hold_demo_space (irreversible, confirmsInWindow) → DemoHoldReceipt
              state in ShelterFind localStorage → visible on ShelterFind page + audit log
```

- Each site is a static, framework-free bundle on its own HTTPS origin.
- FireScan and ShelterFind each have a full human UI, plus their own assistant using the same reads as page-local actions.
- No database, no login, no backend. The only optional server is a capped LLM proxy (owner decision).

## 7. External services and accounts

| Need | When | Cost |
|---|---|---|
| GitHub (have) | now | free |
| Cloudflare account for Pages (or Netlify) | before first deploy (Phase 1 end) | free tier |
| LLM key for BYOK testing: Otari (free hackathon credits for the first 100 registrants) or OpenRouter | Phase 1 (live LLM check) | free credits / small |
| Optional: provider key plus a Cloudflare Worker for a publisher-funded default router | before submission, only if approved | paid, capped |
| DevPost registration | before submission (deadline reported by Cognizant's blog: before 11 January 2027; verify on DevPost) | free |
| YouTube account for the demo video | Phase 6 | free |
| Data sources (CAL FIRE, Cal OES zones, FEMA shelters) | Phase 2/3 | expected to need no account (public); unverified |

## 8. Risks and blockers

| # | Risk / blocker | Impact | Mitigation |
|---|---|---|---|
| B1 | Official data hosts and DevPost were unreachable from this environment | Live sources and challenge rules are unverified | Allow the hosts listed in `docs/07` in the environment's network settings, or verify on the owner's machine. Fixture mode is not blocked. |
| B2 | (Resolved 2026-12-06, see docs/16) DevPost rules and judging criteria not read | Possible unknown submission requirements | The owner pastes or links the rules, or the host is allowed. Re-check before Phase 6. |
| R1 | The mock router calls every tool unconditionally | Keyless mode can't show conditional branching, and would propose any write tool | Phase 1 spike: mock-friendly coordinator design; the hold is started by Action Review; optional publisher-funded router |
| R2 | Judges may perceive a mock as "not really agentic" | Lower scores | Demo video uses a real model (BYOK). The mock is clearly labelled as the keyless fallback. Consider option B. |
| R3 | The official repo and runtime change often, and the validation script is not out yet | Conformance drift | ADR-001 re-check each phase; adopt the validator immediately |
| R4 | Patched runtime runs `write` without a dialog | §3.1 non-conformance | ADR-010: never use `write` |
| R5 | No timeout on partner file fetches | A hanging partner freezes the chat | Reliable static hosting; FS/SF on the same CDN; document it |
| R6 | Live sources may lack CORS | Live mode needs a proxy (backend) | Keep live optional; decide per source in Phase 2 |
| R7 | Evacuation-zone coverage may be partial | Could imply false safety | Out of coverage → `UNKNOWN` (ADR-006) |
| R8 | No IPv6 in the container | Can't run the official 3-host test as-is | Use a third loopback name (ADR-011) |
| R9 | BYOK key on loopback is shared via cookie across local ports | Key exposure during local tests | Separate host names, low-limit key, delete the setup after use |

## 9. Exact next prompt for Phase 1

See `docs/11_PROGRESS.md` → "Next action".
