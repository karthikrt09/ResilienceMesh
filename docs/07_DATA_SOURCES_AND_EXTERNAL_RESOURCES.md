# Data Sources and External Resources

## Required now

- Personal computer
- Personal GitHub account/repository
- Claude Code
- Node.js LTS/npm or tooling required by the official repository
- Official Cognizant AI Labs Agentic Web repository
- A personal public-hosting account when deployment starts

## Candidate FireScan sources

### CAL FIRE
Target use: active California incident/fire context.
Before coding, verify the exact official endpoint/feed, fields, update cadence, reuse terms, attribution, browser/CORS feasibility, and rate guidance.

### California OES
Target use: evacuation warning/order aggregation where available.
Verify authoritative layer, geometry/status vocabulary, timestamps, terms, and browser feasibility.

## Candidate ShelterFind source

### FEMA or another authorized official public shelter source
Verify exact endpoint, `open` definition, capacity meaning/freshness, licensing, attribution, and browser feasibility.

## MobilityHub stretch sources

Official GTFS/GTFS-Realtime feeds for relevant agencies such as Thousand Oaks, Simi Valley, Ventura, and Los Angeles area providers, only after verifying current availability and usage terms.

## Not required for MVP

- Database
- Authentication provider
- SMS/push provider
- Custom domain
- Production LLM API
- AWS environment
- Real booking/dispatch integration

## Normalized source metadata

Every live or fixture result should include:

- source name
- source record ID where permitted
- source-updated time
- retrieved time
- mode: live/cached/fixture
- uncertainty or freshness note
