# Data Sources and External Resources

Phase 0 status (2026-12-04): **no live source is approved.** This cloud environment's network policy blocked every official host (`www.fire.ca.gov`, `gis.fema.gov`, `www.fema.gov`, `data.ca.gov`, `gis.data.ca.gov`, `protect.genasys.com`, `www.redcross.org`, `*.devpost.com`). Direct curl got an HTTP 403 from the agent proxy, and the fetch tool failed with ENOTFOUND. The candidates below come from web-search results only. Each still needs the verification checklist before any code is written against it. Fixture mode (the judging default) does not depend on any of them.

## Phase 2 verification (2026-12-05)

The new "ResilienceMesh" cloud environment allows the official hosts, so the checks were run against the live services. **Status: S1–S4 approved by the owner and in use in FireScan live mode (ADR-017). S5 is not used.**

| # | Source | Endpoint | Fields used | Browser CORS | Terms | Finding |
|---|---|---|---|---|---|---|
| S1 | CAL FIRE "California Evacuation Status Zones" (owner `ITS.CALFIRE`, item `38ad47533c2f41e2a7b65d2934b47d6b`) | `https://services5.arcgis.com/bz1uwWPKUInZBK94/arcgis/rest/services/California_Combined_Statewide_Evacuation_Public_View/FeatureServer/0` | `zone_id`, `zone_status`, `zone_status_reason`, `county_name`, `known_as`, `last_updated`, `data_source_name`, `url` | `Access-Control-Allow-Origin: *` | Item has no licence text; public view | Holds **only zones with an active status** (12 today: 4 `Advisory`, updated 2026-11-25, from Genasys Protect; 8 `Evacuation Order` in Tulare, last updated 2023-09-20). Point-in-zone query works server-side. |
| S2 | Cal OES "California Evacuation Aggregation Layer" (owner `CalOESLaw_DM`, item `3ba86748155e4582954d6a0c217ecd3c`) | `https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/CA_EVACUATIONS_CalOESHosted_view/FeatureServer/0` | `STATUS`, `ZONE_ID`, `ZONE_NAME`, `COUNTY`, `EDIT_DATE` | `*` | "Public Use … compiled from various local, state, and federal agencies … Cal OES does not verify or certify the information" | Documented refresh: every 5 minutes. Today it holds only the same 8 Tulare 2023 orders, so it looks thinner than S1. Status vocabulary: Evacuation Order, Evacuation Warning, Shelter in Place, Normal (plus Genasys `Advisory`). |
| S3 | Cal OES "County Evacuation Inventory Public" | `https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/County_Evacuation_Inventory_Public/FeatureServer/0` | `CountyName`, `DataInUse`, `DataAcqStatus`, `Source`, `Reference_App` | `*` | as S2 | 58 county polygons. **This is the coverage map.** `DataInUse=No` for Alpine, Imperial, Kings, Merced, Sacramento, San Francisco and Stanislaus; Tuolumne and Tulare need care. A point outside coverage → `UNKNOWN`. |
| S4 | NIFC WFIGS "Current Wildland Fire Incident Locations" | `https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0` | `IncidentName`, `IncidentTypeCategory` (WF/RX), `IncidentSize`, `PercentContained`, `ModifiedOnDateTime_dt`, `POOCounty`, `InitialLatitude/Longitude` | `*` | NIFC disclaimer (no liability; data not a legal document; dynamic) | 56 current CA wildfires and 25 prescribed fires today. **Incident context only.** |
| S5 | CAL FIRE incidents API | `https://incidents.fire.ca.gov/umbraco/api/IncidentApi/List?inactive=false` (`www.fire.ca.gov` now redirects here) | `Name`, `Updated`, `County`, `AcresBurned`, `PercentContained`, `Latitude/Longitude`, `IsActive`, `Url` | **No CORS header**: a static page on another site cannot read it | fire.ca.gov conditions page is behind Akamai (HTTP 403 to scripts) | Active list is empty today; 569 inactive records for 2026. Needs a relay to use from the browser, so S4 is preferred. |

## FireWeather verification (2026-12-09): NWS fire-weather alerts (candidate S6)

**Status: verified and in use (ADR-030, accepted 2026-12-10).** FireWeather reads it in live mode for real California places. `api.weather.gov` and `www.weather.gov` were added to the "ResilienceMesh" cloud environment for these checks; tests use saved responses in `tests/fixtures/nws/`.

| Check | Finding |
|---|---|
| Endpoint | `GET https://api.weather.gov/alerts/active?point={lat},{lon}&event=Red%20Flag%20Warning,Fire%20Weather%20Watch`. The point is matched server-side against each alert's zones; no distance is computed. There is also a statewide form, `?area=CA&event=…`. |
| Format | GeoJSON `FeatureCollection` (`application/geo+json`) with `title` and `updated`. Fire-weather alerts are issued by **fire weather zone** (`affectedZones` such as `…/zones/fire/CAZ277`; `geocode.UGC`) and usually have `geometry: null`, so map drawing needs the zone shapes (`/zones/fire/{id}`). |
| Fields used | `event` ("Red Flag Warning" / "Fire Weather Watch"), `headline`, `parameters.NWSheadline`, `areaDesc`, `affectedZones`, `senderName`, `sent`, `effective`, `onset`, `expires`, `ends`, `status` (use only `Actual`), `messageType` (`Alert`/`Update`/`Cancel`), `severity`, `certainty`, `urgency`, `instruction`, `id`. |
| Meaning | A **Red Flag Warning** means "critical fire weather conditions are either occurring now or will shortly" (wind, low humidity, heat). A **Fire Weather Watch** means such conditions are possible soon (`certainty: Possible`, `urgency: Future`). **Neither one is a fire, an evacuation order or an evacuation warning.** They must never set or raise an evacuation status (ADR-006). |
| Freshness | `cache-control: public, max-age=5`. The collection's `updated` is the service time. Each alert has `sent` (issued), `effective`, `onset`, `expires` (when this message stops being valid) and `ends` (when the hazard ends). `/alerts/active` already leaves out expired alerts. Show `sent` as the source time and the fetch time as the retrieval time. |
| CORS | `access-control-allow-origin: *`. The preflight allows `GET` with headers `API-Key, User-Agent`. A static page can read it directly. |
| User-Agent | The docs say "A User Agent is required to identify your application" (it "will be replaced with an API key in the future"). A request with an empty User-Agent gets **403**. A browser's own User-Agent gets 200; browsers do not let a page set its own. Server-side tools (tests, scripts) must send `(ResilienceMesh demo, <repo URL>)`. |
| Terms | "All of the information presented via the API is intended to be open data, free to use for any purpose." No fee. There are rate limits, but the docs don't publish them; when exceeded, retry after about 5 s. US-government work, so no licence is needed. Attribution shown anyway: "National Weather Service (api.weather.gov)". |
| Coverage | All of California has NWS fire weather zones. A point outside the US gets 400/404 → `UNKNOWN`. |
| Today | `area=CA`: 0 active Red Flag Warnings or Fire Weather Watches; `/alerts` (last 7 days) has none for CA. Paradise point → 0. Nationwide examples (Maui Red Flag Warning, Guam Fire Weather Watch) confirmed the fields above. |
| Failure modes → `UNKNOWN` | 403 (no UA), 429/5xx, timeout, not JSON, missing `features`, an alert with `status ≠ Actual` (ignored), `messageType: Cancel` (ignored), an alert past `expires` (ignored). An empty `features` from a good answer is `NO_IDENTIFIED_RISK` **for fire weather only**, scoped as "no active Red Flag Warning or Fire Weather Watch". |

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
