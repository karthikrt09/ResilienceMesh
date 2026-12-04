# Vendored official skill: agentify-website

- Source: https://github.com/cognizant-ai-labs/agentic-web, folder `skills/agentify-website/`.
- Pinned commit: `ffae6f28aeb936b8ed05708c0b88a411736d1f34` (spec commit `a0ceda3`, Profile 0.3; ADR-001).
- Copied unchanged: `runtime/`, `scripts/` (`build_network.mjs`, `serve_site.mjs`, `check_partner.mjs`), `templates/` and `LICENSE` (Apache-2.0).
- `tools/sync.mjs` copies `runtime/` and the official test helpers in `templates/tests/` into each app. `node tools/sync.mjs --check` (and `tests/conformance.test.mjs`) fails if any copy differs.
- Do not edit these files. To upgrade, replace the folder from a new pinned commit, record it in ADR-001, and run `npm test`.
