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
      { "name": "…", "distanceKm": 12.4, "acres": 1200, "containmentPct": 30, "source": { "…": "SourceRef" } }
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
- `context.nearbyIncidents` never changes `status`.

## `ShelterResult` (owned by ShelterFind; `find_open_shelters`)

```json
{
  "schema": "shelterfind.ShelterResult/v1",
  "query": { "locationId": "demo-ojai", "lat": 34.448, "lon": -119.243, "maxDistanceKm": 60, "needs": { "pets": null, "accessible": null } },
  "outcome": "RESULTS | NO_PUBLISHED_MATCH | UNKNOWN",
  "shelters": [
    {
      "shelterId": "…",
      "name": "…",
      "address": "…",
      "distanceKm": 18.2,
      "publishedStatus": "exact source status text (e.g. OPEN)",
      "capacity": { "published": 250, "population": 120, "asOf": "…", "state": "KNOWN | UNKNOWN | STALE" },
      "pets": "YES | NO | UNKNOWN",
      "accessible": "YES | NO | UNKNOWN",
      "operator": "…",
      "demoHold": { "heldSpaces": 0, "simulated": true },
      "source": { "…": "SourceRef" }
    }
  ],
  "unknownReasons": [],
  "sources": [ { "…": "SourceRef" } ],
  "disclaimer": "Published shelter information can change. Call ahead or follow local officials. Holds are simulated.",
  "generatedAt": "…"
}
```

Rules:
- Missing capacity is shown as `capacity.state: "UNKNOWN"`. It is never shown as zero or as full.
- `NO_PUBLISHED_MATCH` means "no suitable published shelter found". It does not mean "there are no shelters".
- The shape has no reservation field. `demoHold` is synthetic and always has `simulated: true`.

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
