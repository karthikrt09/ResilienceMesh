> **Phase 1 note (ADR-014):** the implemented contract is `contracts/fire-risk-result.schema.json` (FireRiskResult/v1). Optional fields are omitted, never `null`, because the runtime's schema subset has no null type. ResilienceMesh adds its own UNKNOWN reasons when FireScan gives no usable result: `CONSENT_DECLINED`, `SOURCE_UNAVAILABLE`, `MALFORMED_RESPONSE`, `NOT_CONSULTED` and `ASSISTANT_ERROR` (ADR-013).

# Result Contracts: FireRiskResult and ShelterResult

Phase 0 concepts. In Phase 1 these become JSON Schemas under `contracts/`. Each owning site's bridge read returns these shapes, which satisfies spec §2.1: "Structured outputs SHOULD also declare schemas". The shapes preserve source semantics: the site never rewrites an official status into a stronger claim.

## Shared: `SourceRef`

```json
{
  "name": "Fixture: Demo Evacuation Zones",
  "kind": "evacuation_zones | incidents | shelters",
  "recordId": "zone-VEN-1234 | null",
  "url": "https://… | null",
  "updatedAt": "2026-12-04T17:05:00Z | null",
  "retrievedAt": "2026-12-04T17:06:12Z",
  "mode": "fixture | live | cached",
  "freshness": "fresh | stale | unknown",
  "attribution": "text required by the source terms | null",
  "note": "free-text caveat | null"
}
```

`updatedAt` is the time the *source* says its record changed. `retrievedAt` is when FireScan or ShelterFind read it. Fixtures use clearly synthetic times and `mode: "fixture"`.

## `FireRiskResult` (owned by FireScan; `check_location_risk`)

```json
{
  "schema": "firescan.FireRiskResult/v1",
  "status": "RISK_SIGNAL_PRESENT | NO_IDENTIFIED_RISK | UNKNOWN",
  "location": { "label": "Demo: Ojai (synthetic)", "lat": 34.448, "lon": -119.243, "locationId": "demo-ojai" },
  "signals": [
    {
      "type": "EVACUATION_ORDER | EVACUATION_WARNING | SHELTER_IN_PLACE | OTHER_OFFICIAL",
      "officialLabel": "exact status text from the source",
      "zoneId": "…", "zoneName": "…", "county": "…",
      "source": { "…": "SourceRef" }
    }
  ],
  "context": {
    "nearbyIncidents": [
      { "name": "…", "distanceKm": 12.4, "acres": 1200, "containmentPct": 30, "lat": 36.06, "lon": -118.98, "source": { "…": "SourceRef" } }
    ],
    "note": "Incident proximity is context, not an evacuation determination."
  },
  "unknownReasons": ["SOURCE_UNAVAILABLE | SOURCE_STALE | OUT_OF_COVERAGE | MALFORMED_RESPONSE | TIMEOUT | LOCATION_UNRESOLVED"],
  "sources": [ { "…": "SourceRef" } ],
  "disclaimer": "Demonstration only. Not an official warning service. Follow official alerts; call 911 in immediate danger.",
  "generatedAt": "…"
}
```

Rules:
- `RISK_SIGNAL_PRESENT` requires at least one entry in `signals`, taken from an authoritative zone source or from a fixture that represents one.
- `NO_IDENTIFIED_RISK` requires that every required source responded, is fresh, and covers the location, and that `signals` is empty. Consumers must render it as "no identified risk from these sources at <time>", never as "safe".
- `UNKNOWN` requires a non-empty `unknownReasons`. Consumers must never render `UNKNOWN` as safe.
- `context.nearbyIncidents` never changes `status`. Live incidents carry optional `lat`/`lon` (ADR-020) for maps; zone shapes are never in the result.
- The machine-readable contract is `contracts/fire-risk-result.schema.json`; the sketch above is illustrative.

### Live mode (`check_live_location_risk`, ADR-017)
- Same schema and statuses; `mode` and every source's `mode` are `"live"`; `scenarioTime` equals `generatedAt` (the read time).
- Each signal may carry `updatedAt` (the zone record's own update time), `freshness` and `note`. A signal older than 7 days stays a signal, with `freshness: "stale"` and a note to confirm with the county.
- Signals come from two zone sources (CAL FIRE statewide zones, Cal OES aggregation). Each source's records are listed under its own `sourceName`; the same zone can appear once per source.
- `NO_IDENTIFIED_RISK` needs: the Cal OES county inventory says the county's evacuation data is in use, both zone sources answered, and neither lists an active zone at the point. Otherwise, with no signal, the result is `UNKNOWN`.
- Advisory maps to `OTHER_OFFICIAL`; any status other than Order, Warning, Shelter in Place, Advisory or Normal is `UNRECOGNIZED_STATUS`.
- A query naming no live place or coordinates returns `UNKNOWN` (`LOCATION_UNRESOLVED`) without any request; a point outside California returns `OUT_OF_COVERAGE` without any request.
- Places (ADR-018): any California Census place (every city and census-designated community) by name, "name, county", label or `live-…` id, plus a few featured towns without a Census boundary, and coordinates. A shared name resolves to its one incorporated city, else `LOCATION_AMBIGUOUS` until the county is given. A request naming a `demo-…` id is never a live place.
- Area checked: a Census place's official boundary, read live from the California Department of Technology layer and simplified to about 200 m; coordinates and featured towns without a boundary are checked at their point. If the boundary cannot be read, the result is `UNKNOWN` and no zone service is queried. Any active zone touching the boundary is a signal; the boundary source's note says a zone may cover only part of the place. Coverage needs every county the area touches to be in use.
- Sources: two zone sources, the county inventory, the place boundary (`kind: "place_boundaries"`, only for a boundary check) and the incident feed. `location.label` says which area was checked: "(real place, official city boundary)", "(… community boundary)" or "(… town centre)".

## `ShelterResult` (owned by ShelterFind; `find_open_shelters`, `get_shelter_details`)

Source of truth: `contracts/shelter-result.schema.json` (ADR-023). The runtime's schema subset has no `null`, so optional fields are omitted.

```json
{
  "schema": "shelterfind.ShelterResult/v1",
  "outcome": "RESULTS | NO_PUBLISHED_MATCH | UNKNOWN",
  "mode": "fixture",
  "query": { "text": "Cedar Hollow (demo-cedar-hollow)", "maxDistanceKm": 40, "needs": { "pets": "ANY | REQUIRED", "accessible": "ANY | REQUIRED" } },
  "location": { "resolved": true, "locationId": "demo-cedar-hollow", "label": "…", "county": "Ventura", "lat": 34.47, "lon": -119.2 },
  "shelters": [
    {
      "shelterId": "SF-VEN-01",
      "name": "…",
      "address": "…",
      "lat": 34.35, "lon": -119.08,
      "distanceKm": 17.3,
      "publishedStatus": "exact source status text (e.g. Open)",
      "statusUpdatedAt": "…",
      "capacity": { "state": "KNOWN | UNKNOWN | STALE", "published": 250, "population": 112, "asOf": "…", "note": "…" },
      "pets": "YES | NO | UNKNOWN",
      "accessible": "YES | NO | UNKNOWN",
      "operator": "…",
      "sourceName": "…"
    }
  ],
  "note": "optional plain-language note",
  "unknownReasons": [],
  "sources": [ { "…": "SourceRef, kind \"shelters\"" } ],
  "scenarioTime": "2026-08-15T18:00:00Z",
  "disclaimer": "…",
  "generatedAt": "…"
}
```

Rules:
- Missing capacity is shown as `capacity.state: "UNKNOWN"`. It is never shown as zero or as full. A figure older than 6 hours is `STALE` and keeps its time.
- `NO_PUBLISHED_MATCH` means "no suitable published shelter found". It does not mean "there are no shelters".
- `unknownReasons`: `LOCATION_UNRESOLVED`, `LOCATION_AMBIGUOUS`, `OUT_OF_COVERAGE`, `SOURCE_STALE` (list older than 2 hours), `SOURCE_UNAVAILABLE`, `MALFORMED_RESPONSE`, `LIVE_SOURCE_NOT_ENABLED` (a real place; no live source is approved), `SHELTER_NOT_FOUND` (details by id).
- A REQUIRED need removes only shelters that publish `NO`; `UNKNOWN` stays.
- `distanceKm` is omitted for details by id. Closed shelters are never listed by `find_open_shelters`.
- The shape has no reservation field. `demoHold` (optional) is synthetic and always has `simulated: true`; it is used from Phase 4.

## `CapacityCheck` (owned by ShelterFind; `check_published_capacity`)

Source of truth: `contracts/capacity-check.schema.json`. `{schema: "shelterfind.CapacityCheck/v1", shelterId, found, mode, name?, publishedStatus?, capacity {state, published?, population?, asOf?, note?}, unknownReasons (SHELTER_NOT_FOUND, SOURCE_STALE, SOURCE_UNAVAILABLE), sources, scenarioTime, disclaimer, generatedAt}`. A stale list gives `capacity.state: "UNKNOWN"`. Published capacity is not a reservation.

## `DemoHoldReceipt` (owned by ShelterFind; `hold_demo_space`, irreversible bridge write)

```json
{
  "schema": "shelterfind.DemoHoldReceipt/v1",
  "outcome": "HELD | ALREADY_HELD | REJECTED | UNKNOWN",
  "holdRef": "DEMO-HOLD-7F3K",
  "shelterId": "…",
  "requestId": "idempotency key from the Action Review proposal",
  "simulated": true,
  "message": "Simulated hold only. No real reservation was made."
}
```

A repeat call with the same `requestId` returns `ALREADY_HELD` and does not decrement anything again. If the window closes or times out after the hold started, the outcome is `UNKNOWN`, and the hold is not retried automatically (spec §3.1).
