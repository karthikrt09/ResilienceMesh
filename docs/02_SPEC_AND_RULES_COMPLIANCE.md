# Specification and Challenge Compliance

## Phase 0 gate

Claude Code must read the exact official MVP specification and populate `docs/12_SPEC_REQUIREMENTS_EXTRACT.md` with every normative MUST/SHOULD requirement, section reference, implementation mapping, and test evidence.

## Stage One essentials

- Working open agentic website built with standard open web technologies
- Exact conformance with the official Open Agentic Web specification
- Public access in a current browser
- Public conforming JSON describing agent network and capabilities
- Browser runtime file
- Interface for users or agents to interact with the network
- Network interaction with the website
- Inter-site behavior implemented only through mechanisms supported by the official specification

## Evidence matrix

| Requirement | Website(s) | Planned evidence | Status |
|---|---|---|---|
| Official specification revision pinned | All | ADR-001 (Profile 0.3, commit a0ceda3; repo HEAD ffae6f2) | Done |
| Requirements extract | All | docs/12_SPEC_REQUIREMENTS_EXTRACT.md | Done |
| Official example run locally | – | docs/14_PHASE0_REPORT.md (203 unit pass, 119 example pass, 25 Chrome linking pass) | Done |
| Conforming network JSON | RM, FS, SF | build_network.mjs --check (conformance test); check_partner.mjs OK on hosted RM, FS and SF (2026-12-06) | Done |
| Browser runtime | RM, FS, SF | Official runtime unchanged (sync --check); e2e; public URLs | Done |
| LLM/key configuration UI | RM, FS | Runtime ⚙ AI model settings panel (e2e) | Done |
| Consent before third-party contact | RM | E2E: card before first partner request; Decline sends nothing | Done |
| No `effect: "write"` (spec §3.1 gap) | All | Reads, plus ShelterFind's one `irreversible` hold confirmed in its own window (unit test) | Done |
| §6 negative checks (invalid network, cycle, budget, denied origin) | RM | Unit tests: invalid network, denied origin, cycle/depth; e2e: over-budget call shown in the activity feed | Done |
| Human interface | All three | E2E tests | Done |
| ResilienceMesh to FireScan | RM/FS | Interoperability E2E, fixture and live | Done |
| ResilienceMesh to ShelterFind | RM/SF | E2E: risk branch with a second card; no-risk/unknown never contact SF; decline; offline (ADR-023) | Done (fixture; hosted check 2026-12-06) |
| Website state-changing action | ShelterFind | ADR-024: Action Review on RM, confirmation in SF's window, idempotent simulated hold, audit; e2e approve, reject, cancel, closed window | Done (local e2e; hosted check pending deploy) |
| Public/no authentication | All | E2E in fresh browser contexts; hosted checks | Done |

Full check against the DevPost rules (2026-12-06): `docs/16_RULES_COMPLIANCE_CHECK.md`.

## Submission checklist

- Public project URL(s)
- Public required JSON URL(s)
- Public browser runtime URL(s)
- English description
- Public YouTube demo under two minutes
- Human entrant narration (not AI generated) and browser footage
- If Otari is used: Otari account email and one or two sentences of feedback
- Screenshots
- Testing instructions
- Third-party terms/attribution compliance
- Clear simulation disclosure
- Public source repository and optional reusable component
