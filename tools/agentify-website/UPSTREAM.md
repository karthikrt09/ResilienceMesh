# Vendored official skill: agentify-website

- Source: https://github.com/cognizant-ai-labs/agentic-web, folder `skills/agentify-website/`.
- Pinned commit: `b747a436d67a61ba09849e582977e732480575fd` (2026-12-29; earlier `ffae6f2`, 2026-12-04; ADR-001, ADR-033).
- Copied unchanged: `runtime/`, `scripts/` (`build_network.mjs`, `serve_site.mjs`, `check_partner.mjs`), `templates/` and `LICENSE` (Apache-2.0).
- `tools/sync.mjs` copies `runtime/` and the official test helpers in `templates/tests/` into each app. `node tools/sync.mjs --check` (and `tests/conformance.test.mjs`) fails if any copy differs.
- Do not edit these files. To upgrade, replace the folder from a new pinned commit, record it in ADR-001, and run `npm test`.
