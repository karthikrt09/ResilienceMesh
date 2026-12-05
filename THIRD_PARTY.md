# Third-Party Register

| Provider | Resource | Website | Purpose | Terms/license URL | Attribution | Authentication/CORS | Reviewed |
|---|---|---|---|---|---|---|---|
| Cognizant AI Lab | Agentic Web MVP spec, examples, `skills/agentify-website` scripts/templates | All | Conformance/reference | Repository `LICENSE` (Apache License 2.0), https://github.com/cognizant-ai-labs/agentic-web | Keep Apache-2.0 notice for copied scripts/templates | Public; N/A | 2026-12-04: Approved (pinned ADR-001). Vendored unchanged in `tools/agentify-website/` with `LICENSE` and `UPSTREAM.md`; the official test helpers are copied into `apps/*/tests/`. |
| Cognizant AI Lab (nsdeploy) | Browser runtime (`skills/agentify-website/runtime/`, nsdeploy `53a787c` + agentic-web edits) | All | Runs agent networks in browser | `runtime/LICENSE.txt` (Apache 2.0) | Ship `runtime/LICENSE.txt` unchanged with each site | Public; N/A | 2026-12-04: Approved, copy unchanged |
| Mozilla.ai Otari | Hosted LLM router `https://api.otari.ai/api/v1` (BYOK default) | All | Optional real-model inference (visitor's key) | Verify https://otari.ai terms before submission | None required in UI beyond provider name | Visitor API key, browser CORS allowed (per official README) | Pending terms check |
| OpenRouter / other OpenAI-compatible providers | Visitor-selected router | All | Optional BYOK | Provider terms (visitor's own account) | – | Visitor key | N/A (visitor choice) |
| CAL FIRE | "California Evacuation Status Zones" public ArcGIS view (item `38ad4753…`) | FireScan (live) | Evacuation signal | No licence text on the item; public view | Source name, owner and item link in every result | Public; CORS `*` | 2026-12-05: Approved by owner (ADR-017); read live, not stored |
| Cal OES | "California Evacuation Aggregation Layer" (item `3ba86748…`) and "County Evacuation Inventory Public" | FireScan (live) | Evacuation signal; county coverage | "Public Use"; Cal OES does not verify or certify | Source name, link, Cal OES disclaimer in every result | Public; CORS `*` | 2026-12-05: Approved by owner (ADR-017) |
| NIFC (WFIGS) | "Current Wildland Fire Incident Locations" | FireScan (live) | Incident context only | NIFC disclaimer: not a legal document, no liability, data may change | Source name and NIFC notice in every result | Public; CORS `*` | 2026-12-05: Approved by owner (ADR-017) |
| CAL FIRE | Incidents API (`incidents.fire.ca.gov/umbraco/api/IncidentApi/List`) | – | Not used | Conditions page blocked to scripts | – | No CORS header | 2026-12-05: Not used (NIFC instead) |
| FEMA | ESF#6 Shelter System "Open Shelters" ArcGIS service (`gis.fema.gov/.../NSS/OpenShelters`) | ShelterFind | Published shelter info | Not yet read | Verify (possibly Red Cross data) | CORS unverified | Pending – not approved |
| Cal OES, CAL FIRE, Ready.gov | Plain links to official sites (no data, no logos) | ResilienceMesh | Official guidance links | – | Agency names as link text only | N/A | 2026-12-04: Links only |
| American Red Cross | Shelter map | – | Not used (no scraping) | – | – | – | Rejected |
| The Montserrat Project Authors | Montserrat 400/600/700/800 latin woff2, from npm `@fontsource/montserrat` 5.3.0 | All | Brand typeface (ADR-016) | SIL Open Font License 1.1 (`shared/fonts/OFL.txt`) | Ship `fonts/OFL.txt` with each site; credited in the footers | Self-hosted; no CDN | 2026-12-05: Approved |
| Icons/images | Own inline SVGs (logos, network graphic, icons) | All | UI | – | – | – | N/A |
| Map provider | Optional maps | FireScan/ShelterFind | Visualization | Add verified URL | Required as applicable | Verify | Deferred |
| Transit agencies | GTFS/GTFS-RT, stretch | MobilityHub | Route/service discovery | Add per-feed URLs | Verify | Verify | Deferred |

No live integration is approved merely because it is listed here. Official example sites' content (Marrow Point names, SVG art, Fredoka/Nunito fonts) must not be copied into our sites.
