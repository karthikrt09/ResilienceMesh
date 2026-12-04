# Data Sources and External Resources

Phase 0 status (2026-12-04): **no live source is approved.** This cloud environment's network policy blocked every official host (`www.fire.ca.gov`, `gis.fema.gov`, `www.fema.gov`, `data.ca.gov`, `gis.data.ca.gov`, `protect.genasys.com`, `www.redcross.org`, `*.devpost.com`). Direct curl got an HTTP 403 from the agent proxy, and the fetch tool failed with ENOTFOUND. The candidates below come from web-search results only. Each still needs the verification checklist before any code is written against it. Fixture mode (the judging default) does not depend on any of them.

## Required now

- Personal GitHub account/repository (have)
- Claude Code (have)
- Node.js 22+ (official skill requirement; this container has v22.23.5)
- Official agentic-web repository, pinned per ADR-001
- Chromium + Playwright for browser tests (preinstalled in the container)

## Required before deployment / submission

- A personal static-hosting account: Cloudflare (Pages) recommended, Netlify as the alternative (ADR-007).
- An LLM provider key for development and for the BYOK demo. Options:
  - Mozilla Otari: hackathon registrants can claim free credits (first 100), and it is the examples' default router (`https://api.otari.ai/api/v1`, model `alibaba/qwen3.8-flash`).
  - OpenRouter, or any OpenAI-compatible provider that allows browser CORS.
  - Use a key with a low spending limit.
- Optional, owner decision (ADR-008 option B): a provider key and a Cloudflare Worker for a publisher-funded, capped default router.
- DevPost registration and a YouTube account for the demo video.

## Verification checklist (per source, before Phase 2/3 code)

1. Fetch the exact endpoint and save one raw response as a test fixture, with its retrieval time.
2. Record the field list and the meaning of every status, capacity and timestamp field.
3. Record the update cadence and what each timestamp means: source-updated vs. service-refreshed.
4. Find the terms of use or licence, and the required attribution text.
5. Check CORS: `curl -H "Origin: https://example.org" -D - <url>` must return `Access-Control-Allow-Origin`. If it does not, the live adapter can't run in a static browser site without a proxy. That needs a decision, because a proxy is backend infrastructure.
6. List the failure modes (empty, 5xx, timeout, schema drift, stale data) and map each to `UNKNOWN`.

To unblock this, allow these hosts in the cloud environment's network settings (or run the checks on the owner's machine): `www.fire.ca.gov`, `gis.fema.gov`, `www.fema.gov`, `services.arcgis.com`, `gis.data.ca.gov`, `data.ca.gov`, `catalog.data.gov`, `cognizant-agenticweb.devpost.com`.

## FireScan candidate sources

### CAL FIRE incidents (context only; never sets risk status)
- Candidate endpoints (from search results; **unverified**): `https://www.fire.ca.gov/umbraco/api/IncidentApi/List?inactive=false` and `https://www.fire.ca.gov/umbraco/api/IncidentApi/GeoJsonList?inactive=false`.
- Search results say CAL FIRE's incidents page documents `year` (YYYY) and `inactive` (true/false) parameters, and that "CAL FIRE doesn't provide software development support at this time." A community report says `inactive` may not filter reliably.
- A CAL FIRE ArcGIS server at `egis.fire.ca.gov` was also cited (unverified).
- To verify: field names (incident name, started/updated times, county, acres, containment, lat/lon, active flag, URL), the meaning of "Updated", the conditions-of-use page, attribution, and CORS.
- Use in product: "Nearby incident context" with the source time. Proximity is never used as risk (ADR-006).

### California evacuation zones (Cal OES aggregation of county/Genasys zones): candidate authoritative risk signal
- Catalog records found: "California Evacuation Aggregation Layer" (data.ca.gov / catalog.data.gov) and "California Active Evacuation Zones". They are described as a Cal OES registered copy of a source layer hosted by the California Department of Technology, mirroring the Genasys (formerly Zonehaven) schema. Contact: Cal OES GIS support.
- Refresh: records conflict ("every 10 minutes" in one, "every 5 minutes" with a ~10 s rebuild gap in another). Verify against the live service metadata.
- Coverage: aggregates participating county sources, so it may not be statewide. A point outside coverage → `UNKNOWN`, never `NO_IDENTIFIED_RISK`.
- To verify: the FeatureServer URL, the status field and its vocabulary (e.g. Evacuation Order / Warning / Shelter in Place / Normal), zone ID, county, update-timestamp field, licence/terms and CORS. Check whether Genasys terms restrict reuse.
- Note: county static copies (e.g. Napa) remove zone status, so use the live Cal OES service, not county copies.

### Optional alternative for fire perimeters
- NIFC / WFIGS interagency perimeters (federal) are a possible substitute for incident geometry. They have not been researched yet and are not needed for the MVP.

## ShelterFind candidate sources

### FEMA ESF#6 Shelter System (formerly National Shelter System), "Open Shelters"
- Candidate endpoints (from search results; **unverified**): `https://gis.fema.gov/arcgis/rest/services/NSS/OpenShelters/MapServer/0` (and `/FeatureServer`), plus `https://gis.fema.gov/arcgis/rest/services/NSS/FEMA_NSS/FeatureServer` (layers for open/full/alert shelters).
- Search-result metadata: "displays data from the FEMA ESF6-SS database, which is synchronized every morning with the American Red Cross shelter database". It is refreshed daily, and FEMA GIS checks every 20 minutes for same-day updates.
- A field `shelter_status_code` (SHELTER_STATUS_CODE) appears in the FEMA_NSS "Shelter Locations" layer. Open Shelters' own field list (capacity, population, pets, ADA, last-update) is **not verified**.
- To verify: fields, the meaning of status and of capacity vs. population, freshness timestamps, FEMA terms and disclaimer (and whether Red Cross attribution is required), and CORS.
- Use in product: show "published status as of <time>" and treat missing capacity as Unknown. Never claim availability or reservation.

### American Red Cross shelter map
- Not a planned source. Do not scrape it. The FEMA feed already incorporates Red Cross data.

## MobilityHub stretch sources

Official GTFS/GTFS-Realtime feeds (e.g. Thousand Oaks, Simi Valley, Ventura County, LA Metro). These are only researched after the three-site MVP is stable.

## Not required for MVP

Database, authentication provider, SMS/push provider, custom domain, AWS, real booking/dispatch integration, geocoding API (the MVP uses a fixed list of synthetic demo locations), map tiles (optional later; needs licence review).

## Normalized source metadata

Every live or fixture result carries `source.name`, `source.recordId` (where permitted), `source.updatedAt`, `retrievedAt`, `mode` (`live` | `cached` | `fixture`), `freshness` (`fresh` | `stale` | `unknown`) and `note`. See `docs/15_RESULT_CONTRACTS.md`.
