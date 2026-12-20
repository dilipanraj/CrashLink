# CrashLink V3 API contract

REST base: /api/v1. All requests/responses JSON; authenticate with Authorization: Bearer `<Supabase access token>`. Use server-validated IDs and owner permissions. Only health and Supabase sign-in are public. All timestamps UTC ISO 8601; UUIDs serialized as strings. List endpoints use limit (20 default, 100 max), offset (0 default). Define all Pydantic schemas and TS interfaces together before wiring. API names below are locked; request fields not fully specified must be agreed in docs/API_CONTRACT.md and exported OpenAPI.

## Approved routes

Paths are relative to `/api/v1` except the WebSocket path.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | service + DB readiness; do not leak secrets.  |
| GET | `/users/me` | own profile (no role change). Supabase Auth handles login, registration, logout.  |
| PATCH | `/users/me` | own profile (no role change). Supabase Auth handles login, registration, logout.  |
| GET | `/devices` | Paginated self-only registered devices. |
| POST | `/devices` | Register a browser device for the authenticated user. |
| GET | `/contacts` | own emergency contacts.  |
| POST | `/contacts` | own emergency contacts.  |
| PATCH | `/contacts/{id}` | own emergency contacts.  |
| DELETE | `/contacts/{id}` | own emergency contacts.  |
| POST | `/incidents` | create/authorized list/detail.  |
| GET | `/incidents` | create/authorized list/detail.  |
| GET | `/incidents/{id}` | create/authorized list/detail.  |
| POST | `/incidents/{id}/confirm` | validated state transitions.  |
| POST | `/incidents/{id}/cancel` | validated state transitions.  |
| POST | `/incidents/{id}/resolve` | validated state transitions.  |
| PATCH | `/incidents/{id}/location` | Authorized incident location update. |
| GET | `/incidents/{id}/timeline` | Ordered events. |
| POST | `/incidents/{id}/ai-assess` | authorized trigger and latest validated result.  |
| GET | `/incidents/{id}/ai-assessment` | authorized trigger and latest validated result.  |
| GET | `/responders/me` | eligible responder profiles (privacy-filtered).  |
| PATCH | `/responders/me/availability` | eligible responder profiles (privacy-filtered).  |
| PATCH | `/responders/me/location` | eligible responder profiles (privacy-filtered).  |
| GET | `/responders/me/invitations` | eligible responder profiles (privacy-filtered).  |
| GET | `/responders/nearby` | eligible responder profiles (privacy-filtered).  |
| POST | `/responder-responses/{id}/accept` | assigned responder only.  |
| POST | `/responder-responses/{id}/decline` | assigned responder only.  |
| PATCH | `/responder-responses/{id}/status` | assigned responder only.  |
| POST | `/responder-responses/{id}/escalate` | assigned responder only.  |
| GET | `/ambulances/me` | matching and driver operations.  |
| GET | `/ambulances/nearby` | matching and driver operations.  |
| PATCH | `/ambulances/me/availability` | matching and driver operations.  |
| PATCH | `/ambulances/me/location` | matching and driver operations.  |
| POST | `/ambulances/dispatch` | reservation, authorized driver assignment, tracking and transitions.  |
| GET | `/dispatches/me` | reservation, authorized driver assignment, tracking and transitions.  |
| GET | `/dispatches/{id}` | reservation, authorized driver assignment, tracking and transitions.  |
| PATCH | `/dispatches/{id}/status` | reservation, authorized driver assignment, tracking and transitions.  |
| GET | `/hospitals` | directory/matching/staff resources.  |
| GET | `/hospitals/nearby` | directory/matching/staff resources.  |
| GET | `/hospitals/me` | directory/matching/staff resources.  |
| PATCH | `/hospitals/me/availability` | directory/matching/staff resources.  |
| POST | `/hospitals/prealert` | staff acceptance and arrival.  |
| GET | `/hospital-prealerts/me` | staff acceptance and arrival.  |
| PATCH | `/hospital-prealerts/{id}/status` | staff acceptance and arrival.  |
| GET | `/alerts/me` | own or incident-authorized alert status.  |
| GET | `/incidents/{id}/alerts` | own or incident-authorized alert status.  |
| GET | `/analytics/summary` | authorized aggregated data.  |
| GET | `/analytics/hotspots` | authorized aggregated data.  |
| GET | `/analytics/hourly` | authorized aggregated data.  |
| GET | `/analytics/daily` | authorized aggregated data.  |
| GET | `/analytics/locations` | authorized aggregated data.  |
| GET | `/analytics/response-times` | authorized aggregated data.  |
| GET | `/admin/overview` | ADMIN only.  |
| GET | `/admin/users` | ADMIN only.  |
| PATCH | `/admin/responders/{id}/verification` | ADMIN only.  |
| PATCH | `/admin/incidents/{incident_id}/status` | ADMIN only, audited demo transition. |
| GET | `/admin/audit-logs` | ADMIN only.  |
| WS | `/ws/incidents` | authenticated, assignment-filtered events; outside REST prefix. |

Use backend internal service calls for automatic alert/dispatch/invitation actions, not unauthenticated HTTP loops. Device registration and administrative incident control are described below.

HTTP 200 success; 201 created; 400 invalid request; 401 unauthenticated; 403 forbidden; 404 not found; 409 conflict; 422 validation; 429 rate limit; 500 internal error. Normalize FastAPI exceptions where practical. Avoid leaking resource existence or private data.

## Examples

IDs below are placeholders.

### POST /api/v1/incidents (simulated crash with a GPS fix)

A simulated crash starts as POSSIBLE_CRASH. Use the authorized confirm endpoint to activate it.

```json
{
  "incident_type": "ROAD_ACCIDENT",
  "source": "SIMULATED_CRASH",
  "location_source": "GPS",
  "recorded_at": "2026-12-20T01:40:00Z",
  "latitude": 13.01,
  "longitude": 80.185,
  "gps_accuracy": 15,
  "description": "Demonstration vehicle collision",
  "reported_victim_count": 1,
  "demo_mode": true,
  "idempotency_key": "client-generated-unique-uuid"
}
```

### Success envelope

```json
{
  "success": true,
  "message": "Incident created",
  "data": {
    "id": "incident-uuid",
    "incident_code": "CL-2026-0001",
    "status": "POSSIBLE_CRASH",
    "demo_mode": true
  }
}
```

### Error envelope (example)

```json
{
  "success": false,
  "message": "No available ambulance",
  "error_code": "AMBULANCE_UNAVAILABLE"
}
```

### PATCH /incidents/{id}/location

```json
{
  "latitude": 13.01,
  "longitude": 80.185,
  "accuracy": 12,
  "location_source": "GPS",
  "recorded_at": "2026-12-20T01:40:00Z"
}
```

### POST /ambulances/dispatch

```json
{
  "incident_id": "incident-uuid",
  "ambulance_id": "ambulance-uuid"
}
```

### PATCH /dispatches/{id}/status

```json
{
  "status": "EN_ROUTE"
}
```

### POST /responder-responses/{id}/accept

```json
{
  "safety_checklist_confirmed": true
}
```

### POST /hospitals/prealert

```json
{
  "incident_id": "incident-uuid",
  "hospital_id": "hospital-uuid"
}
```

### PATCH /hospital-prealerts/{id}/status

```json
{
  "status": "ACCEPTED"
}
```

### GET /analytics/hotspots (response)

```json
{
  "success": true,
  "data": {
    "dataset": "SYNTHETIC_DEMO",
    "points": [
      {
        "latitude": 13.01,
        "longitude": 80.185,
        "weight": 5
      }
    ]
  }
}
```

## Contract details to agree early (proposed consistent defaults)

- Nearby queries accept incident_id; server retrieves authorized incident location; do not reveal other users' precise coordinates. Availability updates use is_available for responders, status for ambulances, and availability table names for hospitals.
- /incidents lists and timeline return data.items plus total/limit/offset where paginated; /me endpoints return data object. Use same envelope except WebSocket events. Errors remain readable and machine-identifiable.
- Analytics requests share start_at, end_at, dataset (SYNTHETIC_DEMO, LIVE_DEMO, ALL_DEMO); return labelled dataset, sample sizes, metric units and ordered chart series. Define exact response keys with Taniya in docs; avoid client-side guesses.
- For invalid transition, duplicate-key mismatch or unavailable assigned resource return a stable conflict error. Distinguish unknown/no result from zero.

## WebSocket contract

Connect /ws/incidents over WSS deployed; authenticate before delivering events (e.g., first message with access token, then acknowledgment; short auth timeout; never URL token). WebSocket and REST both enforce role/assignment access; no broad public broadcast. Establish heartbeat/reconnect with backoff and REST refetch/polling fallback. After reconnect fetch canonical state. Use single worker; in-memory hub is demo-only. Publish after database commit.

Events: INCIDENT_CREATED, INCIDENT_CONFIRMED, INCIDENT_CANCELLED, INCIDENT_RESOLVED, VICTIM_LOCATION_UPDATED, AI_ASSESSMENT_COMPLETED, RESPONDER_INVITED, RESPONDER_ACCEPTED, RESPONDER_ON_SCENE, RESPONDER_ESCALATED, AMBULANCE_DISPATCHED, AMBULANCE_ACCEPTED, AMBULANCE_LOCATION_UPDATED, AMBULANCE_STATUS_UPDATED, HOSPITAL_PREALERT_CREATED, HOSPITAL_ACCEPTED, HOSPITAL_REJECTED, PATIENT_ARRIVED.

### Event example

```json
{
  "event": "AMBULANCE_STATUS_UPDATED",
  "incident_id": "incident-uuid",
  "timestamp": "2026-12-19T12:00:00Z",
  "data": {
    "dispatch_id": "dispatch-uuid",
    "status": "EN_ROUTE"
  }
}
```

Event data must be independently minimized per audience. Use event as signal to refetch when unsure. Do not send hidden coordinates in event payloads.

## AI advisories

The paths above are approved. The response fields and access defaults below are
the Phase 3 implementation for integration review.

POST `/api/v1/incidents/{id}/ai-assess` takes no body. A successful trigger
returns HTTP 200 with a queue acknowledgement. It does not wait for inference.

```json
{"success":true,"message":"Demo assessment queued","data":{"incident_id":"00000000-0000-4000-8000-000000000001","queued":true}}
```

GET `/api/v1/incidents/{id}/ai-assessment` returns the latest committed advisory.
Example with the provider disabled

```json
{
  "success": true,
  "message": "Latest demo advisory",
  "data": {
    "id": "00000000-0000-4000-8000-000000000002",
    "incident_id": "00000000-0000-4000-8000-000000000001",
    "created_at": "2026-12-19T12:00:00Z",
    "urgency_level": "UNKNOWN",
    "incident_summary": "Demo: simulated road accident. Reported people affected: 1.",
    "suggested_capabilities": [],
    "uncertainty_notes": "Local fallback (Gemini is not configured). Unverified demo report. No clinical findings are available.",
    "translated_summary": {
      "en": "Demo: simulated road accident. Reported people affected: 1.",
      "ta": "செயல்விளக்கம்: உருவகப்படுத்தப்பட்ட சாலை விபத்து. பாதிக்கப்பட்டதாகக் கூறப்படும் நபர்கள்: 1.",
      "hi": "प्रदर्शन: काल्पनिक सड़क दुर्घटना। बताए गए प्रभावित लोगों की संख्या: 1।"
    },
    "status": "FALLBACK",
    "model_name": "local-v1"
  }
}
```

Both routes require an active authenticated profile. Access defaults to ADMIN or
the VICTIM reporter or linked victim of that demo incident. POST additionally
requires ACTIVE status. Unrelated and inaccessible incidents return 404
`INCIDENT_UNAVAILABLE`. An accessible incident without an assessment returns
404 `ASSESSMENT_UNAVAILABLE`. Authentication failures use the shared 401 handler.
No raw provider output, prompt or private contact data is returned.

The post-commit `AI_ASSESSMENT_COMPLETED` signal includes only `assessment_id`
and `status` in its data object. Re-fetch the authorized GET on receipt. The
signal also covers a saved FALLBACK. See [integration notes](AI_INTEGRATION.md).

## Phase 4 demo dispatch integration

The following payload details are proposed for shared registration and frontend binding. Mount `create_ambulance_router(current_user, publish)` from `app.routes.ambulances` once under `/api/v1`. Inject an authenticated profile and an async audience-filtered `publish(event)`. Use shared validation error handling, authentication, rate limits and private response cache controls.

| Method and path | Access and payload |
| --- | --- |
| GET /ambulances/me | Driver's own unit, status, online flag, last fix and stale flag |
| PATCH /ambulances/me/availability | Driver sets status AVAILABLE or OFFLINE only while unassigned. Going offline clears the fix. |
| PATCH /ambulances/me/location | Online driver supplies latitude, longitude, accuracy in metres and preferably location_updated_at in UTC. Omission uses receipt time for a fresh fix only. Never queue offline fixes without their capture time. |
| GET /ambulances/nearby | ADMIN provides incident_id. Returns paginated ambulance IDs and estimates without precise pins. |
| POST /ambulances/dispatch | ADMIN provides incident_id and optionally ambulance_id. Omit the unit for nearest eligible matching. Send an Idempotency-Key UUID per deliberate attempt and reuse it for retries. |
| GET /dispatches/me | Driver history, newest assignment first. Both list routes take limit and offset. |
| GET /dispatches/{id} | Assigned driver, ADMIN or linked victim. For non-witness reports without a linked victim, the reporting victim can track. |
| PATCH /dispatches/{id}/status | Assigned driver supplies the next status. Only ADMIN can request CANCELLED here. |

Dispatch responses include id, incident_id, ambulance_id, status, lifecycle times and assignment-time estimates. Detail adds location_updated_at and stale during active accepted assignments. Render ambulance_location only when supplied. Only driver and admin can receive incident_location. Destination contains demo hospital details once linked. Clear pins on missing fields, closure, access loss or logout. Send permitted foreground fixes every 5–10 seconds. Accuracy is validated but there is no accuracy column on ambulances.

Use GPS_STALE_SECONDS (default 60) and AMBULANCE_SPEED_KMH (default 30). HAVERSINE_ASSUMED_SPEED means straight-line kilometres and approximate minutes at assumed speed, without road or traffic information. Online means any unit status except OFFLINE. Only AVAILABLE with fresh GPS can match. Show AMBULANCE_UNAVAILABLE on 409 and keep SOS active. A retry without a header uses the original incident and unit choice as its key. Use a new UUID for reassignment after decline or cancellation.

### Backend coordination

- After ACTIVE commits, independently call `AmbulanceService(db, incident.reported_by).reserve(incident.id, automatic=True)` in a new transaction. Pass the same stale_seconds and speed settings as the router. Use the trusted persisted reporter. Roll back dispatch errors separately from SOS and Gemini.
- For shared workflows, lock the incident first. After flushing a staff-authorized ACCEPTED prealert, call `service.attach_destination(dispatch_id, hospital_id)` as the assigned staff or admin before commit. Fahima handles capability matching, resource freshness, rejection and reselection. Admin can replace a destination before transport. With no linked destination, transport requires a single accepted match. Staff confirm PATIENT_ARRIVED for the selected facility before driver completion. Capacity is demonstration data only.
- Driver progression is REQUESTED → ACCEPTED → EN_ROUTE → ON_SCENE → PATIENT_PICKED_UP → TRANSPORTING → COMPLETED. DECLINED is available only from REQUESTED. After flushing an authorized CANCELLED or RESOLVED incident, call `service.cancel_for_closure(incident_id)` as owner or admin in that transaction. The incident service closes remaining prealerts and invitations. Dispatch completion alone does not close the incident.
- For each internal transaction use a fresh service and publish its events only after successful commit. Discard on rollback. HTTP routes schedule this automatically. Route AMBULANCE_DISPATCHED, AMBULANCE_ACCEPTED, AMBULANCE_LOCATION_UPDATED and AMBULANCE_STATUS_UPDATED only to currently authorized subscribers. Resolve driver from dispatch_id, recheck role and ownership, and revoke subscriptions on closure. Events carry status and dispatch_id without coordinates. Refetch detail after signals or reconnect and poll during outages.

### Reproducing the PostgreSQL tests

From backend with local PostgreSQL tools installed, use a fresh private directory and a socket-only disposable cluster. The database cases skip without CRASHLINK_TEST_SOCKET. The cluster contains synthetic fixtures only and can be discarded after shutdown.

```sh
(
  set -e
  d=$(mktemp -d /tmp/cldispatch.XXXXXX)
  initdb --no-locale -E UTF8 -D "$d/pg" -A trust
  pg_ctl -D "$d/pg" -o "-k $d -h '' -p 55472" -l "$d/log" start
  trap 'pg_ctl -D "$d/pg" stop -m fast' EXIT
  DATABASE_URL=postgresql://localhost/offline CRASHLINK_TEST_SOCKET="$d" .venv/bin/python -m pytest -q
)
```

## Phase 5 analytics integration

Fahima registers `app.include_router(create_analytics_router(current_user), prefix="/api/v1")` from `app.routes.analytics`. Inject the verified Supabase profile dependency. Each request rechecks active ADMIN membership in PostgreSQL. Return 403 for denied access and 422 for invalid filters. Use shared validation error handling. Responses are private and marked no-store.

All six GET routes share the following query parameters.

- `dataset` defaults to SYNTHETIC_DEMO. LIVE_DEMO selects non-synthetic demo incidents. ALL_DEMO combines both. Only demo_mode=true rows qualify. The source SIMULATED_CRASH is independent of dataset.
- `start_at` inclusive and `end_at` exclusive select incident detected_at, including for dispatch statistics. Use ISO 8601 timestamps with timezone offsets. For a local date send midnight in Asia/Kolkata through the following midnight, encoding the plus sign in +05:30. Omit either bound for an open interval.
- Optional `severity`, `incident_type`, `source` and `status` use the incident dictionary enums. Missing severity groups under UNKNOWN. Counts include ACTIVE and RESOLVED only. CANCELLED and POSSIBLE_CRASH filters yield empty results. Select ROAD_ACCIDENT to restrict a chart to road accidents.
- For lists, `total` counts groups before pagination. Use `limit` (default 20, maximum 100) and `offset` (default 0). Fetch every page before rendering a complete heatmap or chart. Only populated buckets are returned. Summary total counts incidents.

Every data object includes dataset, disclosure and timezone. Taniya should display the disclosure with every chart and avoid combining pages from different filter selections.

| GET under /api/v1/analytics | Data fields and ordering |
| --- | --- |
| /summary | total, active, resolved, by_status, by_severity, by_type, by_source, by_dataset. Distributions map observed labels to counts. |
| /hotspots | grid_degrees and points with latitude, longitude, count, weight and by_severity. Largest count first, then ascending latitude and longitude. |
| /hourly | items with hour (0–23 local time across dates) and count in ascending hour order |
| /daily | items with day (YYYY-MM-DD local date) and count in ascending date order |
| /locations | items with location and count, descending count then name. Only the eight demo locality labels are allowed. Everything else groups under Other / unknown. |
| /response-times | unit, dispatches, by_dispatch_status, response and resolution. Each time metric has sample_size, mean, min and max. |

Hotspots use the incident pin once per incident. Tracking samples and timeline events never multiply counts. PostgreSQL skips invalid or missing pins and groups by floor of each coordinate times cells_per_degree. The default 100 gives 0.01° cells. Server choices 10, 20, 50 and 100 are fixed at router registration. World upper edges belong to the final cell. Only centers leave the API. Weight equals observed frequency. Cell size varies geographically, nearby points can cross boundaries and sparse cells can reveal approximate areas. Keep admin access restricted. These demonstration results cannot predict crashes or establish real-world road danger.

Dispatch totals count all assignments including retries that created new dispatches. Response measures seconds from assigned_at to arrived_at for ON_SCENE, PATIENT_PICKED_UP, TRANSPORTING or COMPLETED, excluding reversed lifecycle timestamps. Missing intermediate stages do not invalidate an otherwise observed arrival. Resolution measures seconds from confirmed_at to resolved_at once per RESOLVED incident with chronological detection, confirmation and resolution. Each metric requires both endpoints and reports its own denominator. Render null as unavailable when sample_size is zero.

Example response for GET /analytics/response-times?dataset=SYNTHETIC_DEMO

```json
{
  "success": true,
  "message": "Demonstration analytics",
  "data": {
    "dataset": "SYNTHETIC_DEMO",
    "disclosure": "Synthetic historical demonstration data",
    "timezone": "Asia/Kolkata",
    "unit": "seconds",
    "dispatches": 150,
    "by_dispatch_status": {"COMPLETED": 150},
    "response": {"sample_size": 150, "mean": 634.4, "min": 240, "max": 1080},
    "resolution": {"sample_size": 150, "mean": 2159.2733333333335, "min": 1190, "max": 3179}
  }
}
```

Example synthetic points entry for Leaflet

```json
{"latitude":13.005,"longitude":80.215,"weight":14,"count":14,"by_severity":{"UNKNOWN":0,"LOW":5,"MEDIUM":3,"HIGH":4,"CRITICAL":2}}
```

Use the disposable PostgreSQL instructions above for the full suite. The tests use generated fixtures and never require live data.


## Phase 6B incident location contract

These shapes apply once the compatible backend and frontend readers are in place and revision `0002_incident_location` has been approved and applied. Keep unknown-location writes disabled until that rollout. See the [integration handoff](phase6b/INTEGRATION.md) and [migration SQL](phase6b/upgrade.sql).

| `location_source` | Coordinates | `recorded_at` | Accuracy |
| --- | --- | --- | --- |
| `UNAVAILABLE` | Both omitted or null | Omitted or null | Omitted or null |
| `GPS` | Both required | Device capture time with timezone | Optional measured metres |
| `MANUAL` | Both required | Explicit confirmation time with timezone | Omitted or null |
| `LEGACY` | Preserved historical pair | Null | Existing value or null |

- POST /incidents accepts UNAVAILABLE, GPS and MANUAL. LEGACY is response-only. Keep the source and idempotency key independent from the location source. Create UNAVAILABLE reports without placeholder coordinates or a location-history row.
- PATCH /incidents/{id}/location accepts GPS and MANUAL for authorized, open incidents only. Use `gps_accuracy` on creation and `accuracy` on PATCH. Validate finite coordinates in range, nonnegative finite accuracy and timezone-aware capture times. Check GPS freshness at ingestion and reject out-of-order fixes. A failed refresh may leave an existing confirmed pin in place.
- Incident reads retain existing fields. Latitude and longitude are nullable as a pair. Include `location_source` and nullable `recorded_at` from `location_recorded_at`. Keep existing location privacy and assignment filters. Clients render no marker or map link for a missing pin.
- After authorization and state checks, return HTTP 409 with `error_code: "LOCATION_REQUIRED"` when a new location-dependent dispatch or match has no GPS or manually confirmed pin. Preserve permitted existing assignment reads and transitions. Trigger responder matching idempotently after an eligible activation or first confirmed pin.
- Preserve historical LEGACY pins, completed dispatches and analytics. Eligible incidents without coordinates still contribute to incident totals. Hotspots require valid coordinates. Keep emergency notification delivery simulated.

Example request for an immediate SOS without a GPS fix.

```json
{
  "incident_type": "ROAD_ACCIDENT",
  "source": "MANUAL_SOS",
  "location_source": "UNAVAILABLE",
  "demo_mode": true,
  "idempotency_key": "client-generated-unique-uuid"
}
```


## Phase 6C integration details

GET /devices accepts limit (default 20, maximum 100) and offset. Both the list and total are scoped to the authenticated profile. POST /devices accepts a trimmed device_name of 1–120 characters and platform WEB. It returns 201 with id, device_name, platform and last_seen_at. The server assigns ownership and timestamps. Owner fields, timestamps and push tokens are outside the write contract.

PATCH /admin/incidents/{incident_id}/status accepts status and an optional reason up to 500 characters. Only an active ADMIN profile can invoke it. The demo transitions are POSSIBLE_CRASH to ACTIVE or CANCELLED, and ACTIVE to RESOLVED or CANCELLED. Same-state requests are idempotent. Closed incidents cannot reopen. Transitions append an audit entry and closure releases active reservations. Historical synthetic incidents remain read-only through this override.

WS /ws/incidents accepts auth with access_token and returns AUTHENTICATED with role. Send subscribe with incident_id next. The second AUTHENTICATED carries role and incident_id. The one-step auth with incident_id remains supported. Send ping for pong and open a fresh connection when changing incident or access token. Expired authorization closes with 4401 and forbidden access closes with 4403. Use authorized REST polling to discover new incident assignments.

Keep ALLOW_UNKNOWN_INCIDENT_LOCATION and VITE_INCIDENT_LOCATION_V2 disabled until the coordinated rollout. The backend flag controls UNAVAILABLE creation. Existing clients can omit location_source for coordinate-required creation, which preserves the pin as LEGACY until confirmed. On updates, confirmed pins and witness reports require explicit provenance. Newly accepted or recovered scene coordinates can trigger idempotent responder invitations after commit. GET /responders/nearby is read-only. The mock alert channel records SIMULATED without a delivery timestamp.
