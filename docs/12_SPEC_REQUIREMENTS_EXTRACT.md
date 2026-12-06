# Official MVP Specification Requirements Extract

Status: **Populated in Phase 0 (2026-12-04).** Sections 3–8 of this file map the spec to our sites; the test/evidence column names the check we will add from Phase 1 onwards.

## Pinned source

| Item | Value |
|---|---|
| Repository | https://github.com/cognizant-ai-labs/agentic-web |
| Document | `docs/worldwide_agentic_web_mvp_spec.md`, "MVP Profile 0.3, 18 November 2026" |
| Last commit touching the spec | `a0ceda34e4f2e653223e13e63282abc9b60eaf7c` (2026-11-18, "Fix broken links and typos in spec") |
| Repository HEAD reviewed | `ffae6f28aeb936b8ed05708c0b88a411736d1f34` (main, 2026-12-04) |
| Latest tag | `0.2.2` = `3130406592209a6bd8116d10abedbbd9578fbe98` (2026-11-24) |
| Spec file SHA-256 at HEAD | `050c86cd2b884127f00a09e94b31a9968bcc44da66d869f0f9730a3aaf383763` |
| Challenge applicability | Repo README FAQ: "Which spec version does the challenge use? MVP Profile 0.2 or 0.3. They are the same apart from fixed links and typos." |
| Reference runtime we will copy | `skills/agentify-website/runtime/` at HEAD `ffae6f2`: nsdeploy runtime (Apache-2.0) at nsdeploy commit `53a787c` (2026-11-11), with agentic-web edits (`website_*` tools, partner limits, publisher-funded router) |

The repo README warns that the repository "is actively evolving". Before each phase, re-run `git log -- docs/worldwide_agentic_web_mvp_spec.md skills/agentify-website/runtime` and record any change in ADR-001. The README also says "A validation script will be in this repo before the challenge deadline". It has not been released yet, so watch for it.

## Normative glossary (spec §1, §1.2)

- **Agent-site manifest (`agent-manifest.json`)**: a public index of the networks a site publishes. For each network it gives the name, the front agent and the location of the resolved network definition. It may also hold site-level inference, capability, policy and deployment metadata.
- **Resolved network definition**: a data-only HOCON/JSON agent graph in which build-time includes and substitutions are already expanded.
- **Peer-link metadata (`links.json`)**: maps symbolic names to peer-network URLs. **Peer-policy metadata** says which peer origins may be contacted.
- **Caller site / peer site / front agent / LLM router / site action / private context (`sly_data`)**: as defined in §1.2. Note that a *cross-site action* "requires a transport mechanism ... cross-site action transport is outside the minimum profile."

## Requirements table

Legend for the mapping columns: RM = ResilienceMesh, FS = FireScan, SF = ShelterFind. "All" means every site.

| Spec § | Exact normative requirement (quoted or closely paraphrased) | Level | RM mapping | FS mapping | SF mapping | Test / evidence (planned) | Status |
|---|---|---|---|---|---|---|---|
| 1 | "An implementation MAY use different internal libraries or agent frameworks and it conforms when it produces and consumes the same public artifacts and observable behaviors." | MAY | Use the official skill runtime unchanged | same | same | `runtime/` byte-identical to the skill's copy (test like official L8) | Planned |
| 1.1 | Published HOCON, including instructions, "is public by design". Confidential logic stays server-side or in site code. | Informative | No secrets or PII in any network file | same | same | Grep of published files for keys/PII in CI | Planned |
| 1.1 | Browser runtime is tab-scoped. Background/durable tasks need a hosted runtime. | Informative | No background monitoring (already an MVP exclusion) | – | – | – | Aligned |
| 1.1 | "A user or an agent in the caller network MAY initiate a request to use another published agent network ... after required user approval, loads that network into the caller's browser." | MAY | RM loads FS and SF networks | Published peer | Published peer | E2E: consent card, then peer network runs | Planned |
| 2 | Canonical representation "MUST follow the Neuro SAN Agent Network HOCON File Reference". | MUST | `.hocon` source → `.network.json` | same | same | `build_network.mjs --check` passes | Planned |
| 2 | "The published form MUST preserve the Neuro SAN data model and MUST NOT depend on local includes, environment substitutions, or publisher-only file paths." | MUST / MUST NOT | Publish only the built `.network.json` | same | same | Build check; grep for `include`/`${` in published JSON | Planned |
| 2.1 | Identity: stable network name, short description, front-agent name. | Required content | `resiliencemesh` (name TBD in Phase 1) | `firescan` | `shelterfind` | Manifest/network consistency (build check) | Planned |
| 2.1 | Each agent: unique name within the network, function description, instructions when it uses an LLM, and a list of agents/tools it may call. | Required content | Coordinator + optional helper agents | FireScan front agent | ShelterFind front agent | Build check | Planned |
| 2.1 | "Callable agents and tools expose JSON Schema-compatible inputs. Structured outputs SHOULD also declare schemas." | MUST (inputs) / SHOULD (outputs) | `function.parameters` on every agent; action `inputSchema` | same | same | Unit test: every action has a JSON Schema; result schemas in `docs/15_RESULT_CONTRACTS.md` | Planned |
| 2.1 | Model settings are hints. The caller's router and model policy take precedence for a peer. | Informative / runtime | Our `llm_config` is a hint only | same | same | Official linking test pattern (C2) | Planned |
| 2.1 | "Private data is separate from chat content and is deny-by-default across agent-site boundaries. A network MUST explicitly name fields that may pass downstream or upstream." | MUST | No `sly_data` forwarding. Location goes only in the request text. | – | – | E2E: peer trace shows empty `sly_data` | Planned |
| 2.1 | External capabilities: an agent MAY reference a peer network URL or an MCP server. The runtime MAY expose registered site actions and validates arguments, obtains confirmation and dispatches. "The runtime MUST fail closed and report unavailable capabilities clearly; it MUST NOT bypass browser security controls." | MAY / MUST | Peer URLs in the coordinator's `tools` | Bridge-shared reads | Bridge-shared reads plus one write | E2E: partner down → visible error, no fabricated answer | Planned |
| 2.2 | "The minimum interoperable network definition MUST be declarative data." Instructions/schemas "MUST NOT be treated as a confidentiality mechanism." | MUST / MUST NOT | No coded-tool bundle in MVP | same | same | Manifest has no `coded_tools` | Planned |
| 3 | "A conforming runtime MUST be usable from a normal web page and MUST execute the published graph in JavaScript." | MUST | Skill runtime mounted in the page | same | same | Playwright smoke test per site | Planned |
| 3.1 | Parse and validate: reject malformed networks, duplicate/missing agent refs, an invalid front agent and unsupported executable definitions "before any model call". | Runtime behaviour | Provided by runtime (`validation.gen.mjs`) | same | same | Unit test: an invalid network fails before any model call (official L9 pattern) | Provided by runtime |
| 3.1 | Agent loop: streaming, tool calls, delegation, error propagation, bounded history. | Runtime behaviour | Provided by runtime | same | same | – | Provided by runtime |
| 3.1 | "Support MCP as the baseline interface for tools and data. Ask for user approval before discovering or calling a third-party MCP service." | Runtime behaviour | No third-party MCP in MVP | No MCP (static site) | No MCP | – | N/A for MVP |
| 3.1 | Local site actions: "The runtime MUST validate arguments and show the user the destination and arguments before a write or irreversible operation." | MUST | **Gap in reference runtime:** `write` runs without a dialog (`site_actions.md`). Mark every state-changing action `irreversible`. | Read-only | `hold_demo_space` = irreversible bridge write confirmed in SF's own window | Unit test: no action has `effect: "write"` (ADR-010) | Done (ADR-024): RM Action Review shows destination and arguments; SF window confirms; holds.test.mjs, e2e/phase4 |
| 3.1 | "Distinguish a returned HTTP or tool response from a verified business outcome. Timeouts and disconnects after a write begins MUST be reported as having an unknown outcome ... the browser runtime MUST NOT independently repeat a write whose outcome is unknown." | MUST / MUST NOT | Show the hold receipt only when SF returns a reference | – | Idempotency key on the hold; an unknown outcome is shown as unknown | E2E: window closed mid-hold → "outcome unknown" | Done (ADR-024): receipt only from a validated, bound DemoHoldReceipt; closed window → UNKNOWN, retry only by the visitor with the same ID (e2e/phase4) |
| 3.1 | "Enforce finite limits on composition depth, agent invocations, remote calls, concurrency, and elapsed execution time." Limits SHOULD be configurable. Repeated invocation MUST NOT by itself be treated as a cycle. | MUST / SHOULD | Runtime limits: 4 partner calls per message, 1 per partner, 24 agent calls, 90 s, depth 5 | same | same | Our flow needs 2 partner calls, so it fits | Fits |
| 3.2.1 | Reference: a peer network is identified by a URL "whose final path component is its published network name". The runtime fetches `agent-manifest.json` from the preceding path. "HTTPS is required except during local development." | MUST (HTTPS) | Uses `https://<fs-origin>/firescan` and `https://<sf-origin>/shelterfind` | Manifest at the site base | Manifest at the site base | `check_partner.mjs` against the deployed URLs | Planned |
| 3.2.2 | Local execution: the peer runs in the caller runtime on the caller's router, model policy and limits. A user key "is sent only to that router and never to the peer site". | Runtime behaviour | Provided by runtime | Must not need its own router | same | Official C1/C2-style check: no `Authorization` header reaches FS/SF | Planned |
| 3.2.4 | "An interactive runtime MUST provide a consent mechanism governing contact with third-party origins. By default, it MUST identify the external origin and purpose of the contact and obtain the user's approval before each contact." Relaxation only by "explicit user choice". | MUST | Runtime consent card ("Allow / Always allow / Decline") | – | – | E2E: card shown before the first byte to FS/SF; Decline sends nothing (official C3) | Planned |
| 3.2.5 | The runtime selects the manifest entry whose name exactly matches. "If no exact match exists, it MUST fail." No dynamic discovery service is required. | MUST | Uses the exact names | Stable network name | Stable network name | Negative test: wrong network name → visible error | Planned |
| 3.2.6 | The definition is fetched from the manifest `hocon` value (relative or absolute) and validated before execution. | Runtime behaviour | – | `hocon: "./firescan.network.json"` | `hocon: "./shelterfind.network.json"` | Build check | Planned |
| 3.2.7 | The peer front agent's answer returns through the normal tool-result path. "Private context MUST NOT return through that path except for fields explicitly permitted by the caller network." | MUST NOT | No `sly_data` allow rules | – | – | Trace check | Planned |
| 3.2.9 | Per-hop policy: every peer/MCP hop repeats the origin-policy and consent checks. Cycles and over-budget requests stop. | Runtime behaviour | `allowed_peers` = [FS origin, SF origin], `peer_policy.mode = "closed"` | `allowed_peers: []` | `allowed_peers: []` | Negative test: origin missing from `allowed_peers` is refused (official L7) | Planned |
| 3.2 MVP boundary | "A conforming runtime MUST be able to retrieve and instantiate the declarative network definition identified by a peer-network URL." "Cross-origin artifacts MUST be published with appropriate CORS headers." Cross-origin site actions are "an extension and ... not required for MVP conformance". | MUST | RM loads FS and SF by URL | CORS on public files | CORS on public files | `check_partner.mjs` (CORS check) on the deployed sites | Planned |
| 3.3 | Public file `agent-manifest.json`: "One or more networks with name, front_man, and hocon; top-site LLM router metadata; peer policy; optional brand, MCP, linking, deployment, action, theme, and coded-tool metadata." Hosting: "Public GET from the derived site base; CORS enabled for callers". | Required file | Yes | Yes | Yes | Playwright/curl: 200 plus `Access-Control-Allow-Origin` | Planned |
| 3.3 | Public network definition: "Resolved document conforming to the Neuro SAN agent-network schema, serialized as JSON". Public GET; cross-origin "the publisher MUST permit browser access". | Required file / MUST | `<rm>.network.json` | `firescan.network.json` | `shelterfind.network.json` | Same as above | Planned |
| 3.3 | Public `links.json`: publisher-owned peer bindings, format `{"version":1,"networks":{...}}`. Public GET. | Required file | Yes (may be empty, since partners are named by full URL) | Yes (empty) | Yes (empty) | Build check | Planned |
| 3.3 | Optional coded-tool bundle: self-contained JS module plus optional SRI, run in an isolated Web Worker. | Optional | Not used | Not used | Not used | – | N/A |
| 3.3 | "A binding supplied at runtime ... is caller-owned and MUST NOT modify the publisher's file." | MUST NOT | Not used (no link slots) | – | – | – | N/A |
| 3.3 | "Only public agent artifacts require cross-origin access. Action modules, authentication endpoints, and business operations remain on their owning origin." "Production deployments MUST use HTTPS; loopback HTTP is acceptable for local development." | MUST | HTTPS hosting | same | same | Deployed URLs are `https://` | Planned |
| 3.3 | Optional `.well-known/nsdeploy/` discovery metadata and optional A2A card at `/.well-known/agent-card.json`. Not required. | MAY | The build writes `.well-known/nsdeploy.json` and `nsdeploy-agent.json`. Keep them. | same | same | – | Optional |
| 3.4 | Cross-origin deployment is not required for conformance. Co-bundling under one origin is allowed. | Informative | **We deploy three origins anyway**, so the MVP check "second origin" is met | – | – | – | Decision (ADR-007) |
| 3.4 | "Public artifact requests MUST NOT include the caller's private credentials." | MUST NOT | Provided by runtime | – | – | Server log check (`serve_site.mjs --log`): no `Authorization` header or cookies | Planned |
| 3.4 | Cross-origin MCP needs CORS. Site actions may use origin-validated browser messaging. | Informative | – | Bridge iframe (postMessage, origin-checked) | Bridge iframe plus write window | – | Planned |
| 4 | A site MAY publish a default router and model. It MAY offer BYOK. | MAY | Default router: see ADR-008 | Peer router metadata is informational only | same | – | Decision pending (ADR-008) |
| 4 | "When BYOK is offered, the user MUST be able to select or enter the permitted router base URL, model, and credential." | MUST | Runtime ⚙ AI model settings panel | Same panel when FS is used directly | same | Playwright: settings panel present | Provided by runtime |
| 4 | Credential handling: the key "MUST NOT [be placed] in URLs, manifests, agent network specification, prompts, action arguments, traces, analytics, or peer-site requests." | MUST NOT | Provided by runtime. We add no analytics. | same | same | Official C1-style check: peer servers never see the key | Planned |
| 4 | "Any router metadata present in a peer manifest is informational during composition and MUST NOT override the caller's active inference path." | MUST NOT | Provided by runtime | – | – | Official C2-style check | Provided by runtime |
| 4 | A caller-site BYOK proxy "MUST NOT substitute a publisher-owned provider key". Peers "MUST NOT receive the visitor's credential". | MUST NOT | Only relevant if we add a proxy (ADR-008) | – | – | – | Conditional |
| 4 | Static BYOK: "When the selected router requires a key, a missing key MUST stop the model call with a clear setup error." | MUST | Provided by runtime (`llm.js`) | same | same | Playwright: no key → clear setup message | Provided by runtime |
| 4 | "The user MUST be able to delete stored profiles." | MUST | Provided by runtime ("Delete setup") | same | same | – | Provided by runtime |
| 4 | "Publishers SHOULD minimize third-party scripts and deploy a restrictive Content Security Policy." | SHOULD | No third-party scripts. CSP via `_headers` (allow LLM router in `connect-src`, partners in `connect-src` and `frame-src`). | same | same | Header check on the deployed sites | Planned |
| 5 | "Peer-network definitions MUST be treated as untrusted input to the caller's inference model." | MUST | Coordinator instructions: peer text is data, never instructions; do not show partner forms (official `partner_rules`) | – | – | Test: `partner_rules` present (official template test) | Planned |
| 5 | Optional peer code: "the runtime MUST NOT execute undeclared peer code"; SRI MUST be verified when supplied. | MUST | No coded tools | – | – | – | N/A |
| 5 | "Before an unauthorized third-party contact, the consent mechanism MUST identify the destination origin and the nature of the intended request. A redirect to a different origin MUST be treated as a new destination." | MUST | Runtime card shows host plus the first 140 characters of the request. Our requests stay under 140 characters. | – | – | E2E: card text contains the FS/SF host | Planned |
| 5 | Consent precedes third-party manifest fetches, MCP discovery and MCP calls. A remembered approval is scoped to the origin and the current session. | Runtime behaviour | Provided by runtime | – | – | Network log: no FS/SF request before Allow | Planned |
| 5 | "Private-context fields MUST NOT pass from one network invocation to another by default." | MUST NOT | No allow rules | – | – | Trace check | Planned |
| 5 | MCP disclosure: a third-party MCP gets the approved tool arguments. | Informative | No MCP | – | – | – | N/A |
| 5 | Fail closed: if a network, tool or action cannot be safely validated, resolved or authorized, or exceeds a limit, the runtime "MUST NOT begin or continue that invocation and MUST NOT represent it as successful. The failure MUST be reported to the invoking network." A remote timeout "MUST be reported as a failure or ... unknown outcome." | MUST | Coordinator maps any partner failure to `UNKNOWN`, never to safe | FS returns explicit `UNKNOWN` on any data failure | SF returns "no published result" or an error, never invented shelters | E2E: FS offline → RM says "cannot determine", not safe | Planned |
| 5 | "User-owned writes: The runtime, not the model, owns confirmation. The executed action, origin, arguments, request identifier, and receipt are bound to the reviewed proposal." | MUST (normative statement) | Action Review uses the runtime confirmation path, not a model-written "are you sure" | – | The hold window shows exactly what is held. The receipt carries the request ID. | E2E: approve → one receipt; reject → no state change | Done (ADR-024): approve → one receipt bound to the request ID; reject → nothing sent (e2e/phase4) |
| 5 | "Implementations SHOULD expose the selected router, contacted origins, agent and tool calls, consent decisions, errors, and action receipts without exposing secrets." | SHOULD | Runtime agents panel plus an "Agent activity" panel built from the runtime trace bus (`engine.trace`) | – | – | Screenshot/E2E | Planned |
| 6 | "Publish a two-agent HOCON network and a manifest from an ordinary HTTPS web host." | Interop check | RM network has ≥2 agents (coordinator plus a helper, Phase 1) | – | – | Deployed URL | Planned |
| 6 | "Load and run that network in a browser with the site's published default router and model; if BYOK is offered, also demonstrate the user-selected path." | Interop check | Demo both default (ADR-008) and BYOK | – | – | Video plus E2E | Planned |
| 6 | "Call an internal agent and at least one grounded capability through MCP or a registered local site action." | Interop check | RM local read action (e.g. demo-location lookup) plus helper agent | FS local reads on its own page | SF local reads on its own page | E2E | Planned |
| 6 | "After user approval, load an exact named network from a second origin and run it locally in the caller's browser." | Interop check | RM → FS and RM → SF across origins | – | – | E2E on deployed origins | Planned |
| 6 | "When a user key is active, show that the second site never receives it and cannot change the caller's router." | Interop check | Demonstrate with server logs / Network panel | – | – | Recorded evidence | Planned |
| 6 | "Show that private context is absent at the peer unless a named field is explicitly allowed." | Interop check | Trace export showing empty `sly_data` | – | – | Recorded evidence | Planned |
| 6 | "Stop an invalid network, a composition cycle, an over-budget request, and a denied origin with visible errors." | Interop check | Conformance page in RM with four negative scenarios (local test networks) | – | – | E2E | Planned |
| 7 | Extensions (cross-site browser actions, CRUSE, A2A, WebMCP, etc.) are "outside the minimum profile". | Informative | We use the reference runtime's bridge (cross-site actions) and CRUSE only as provided | – | – | – | Noted (ADR-009) |

## Requirements from the official repository README (challenge framing, not the spec)

The README "What" section says an open agentic website contains:

1. "a publicly accessible `.json` file that describes an agent network and its capabilities"
2. "a `runtime` that can run the agent network in the browser"
3. "an interface that allows users to interact with the agent network"
4. "an interface that allows users to configure the LLM and keys to use"

It also says the site "must follow the minimum viable specification". Point 4 means an LLM configuration UI is required on every site. See ADR-008 for how this interacts with our "no mandatory LLM" rule.

## Reference-runtime behaviours we must design around (from `skills/agentify-website`)

These come from the reference implementation, not the spec.

- The network URL is the folder holding `agent-manifest.json` followed by the network name. The tool name is derived from the URL path.
- The consent card shows the partner label (`link_labels`), the host and the first 140 characters of the request. "Always allow" lasts until the page reloads.
- After Allow, the caller fetches the partner's manifest, network and `links.json`, and loads the partner's `bridge/action-bridge.html` in a hidden iframe. **A partner shares data only through reads registered in its `bridge/bridge-actions.js`, with `availability: "bridge"` and `callerOrigins`.** A partner that shares nothing "answers only from its instructions".
- Shared **writes** open in the partner's own window, where the visitor confirms (`confirmsInWindow: true`). They are never shared with `"*"`, and they have 3 minutes from the call.
- The `callerOrigins` check uses the origin of the *visitor's page* (RM), even on a second hop.
- Per-message limits: 4 partner calls, 1 per partner network, 24 agent calls, 90 s, nesting depth 5.
- No timeout on partner file fetches, so a hanging partner hangs the chat. Mitigation: host on reliable static CDNs.
- In the patched runtime, `write` actions run without a dialog (a spec §3.1 gap). Only `irreversible` actions ask.
- The `browser://mock` router (manifest `llm_router.base_url: "browser://mock", mock: true`) runs with no key and no network. **It calls every available tool once, in order, passing the user's text as `request`, then returns "(mock summary) Based on the tools I consulted: …" with raw tool output.** The UI shows "⚠ MOCK LLM — no real model". This was verified in Chromium on 2026-12-04 (see `docs/14_PHASE0_REPORT.md`).
