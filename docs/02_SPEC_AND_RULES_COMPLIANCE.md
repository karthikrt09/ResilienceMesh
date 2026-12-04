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
| Official specification revision pinned | All | ADR and repository commit | Pending |
| Conforming network JSON | Each required site | Validator and public URL | Pending |
| Browser runtime | Each required site | Browser smoke test and public URL | Pending |
| Human interface | All three | E2E tests | Pending |
| ResilienceMesh to FireScan | RM/FS | Interoperability E2E | Pending |
| ResilienceMesh to ShelterFind | RM/SF | Interoperability E2E | Pending |
| Website state-changing action | ShelterFind | Approval E2E | Pending |
| Public/no authentication | All | Incognito test | Pending |

## Submission checklist

- Public project URL(s)
- Public required JSON URL(s)
- Public browser runtime URL(s)
- English description
- Public YouTube demo under two minutes
- Human entrant narration and browser footage
- Screenshots
- Testing instructions
- Third-party terms/attribution compliance
- Clear simulation disclosure
- Public source repository and optional reusable component
