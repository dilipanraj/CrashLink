# CrashLink V3 API contract

REST base: /api/v1. All requests/responses JSON; authenticate with Authorization: Bearer `<Supabase access token>`. Use server-validated IDs and owner permissions. Only health and Supabase sign-in are public. All timestamps UTC ISO 8601; UUIDs serialized as strings. List endpoints use limit (20 default, 100 max), offset (0 default). Define all Pydantic schemas and TS interfaces together before wiring. API names below are locked; request fields not fully specified must be agreed in docs/API_CONTRACT.md and exported OpenAPI.

## Approved routes

Paths are relative to `/api/v1` except the WebSocket path.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | service + DB readiness; do not leak secrets.  |
| GET | `/users/me` | own profile (no role change). Supabase Auth handles login, registration, logout.  |
| PATCH | `/users/me` | own profile (no role change). Supabase Auth handles login, registration, logout.  |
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
| PATCH | `/incidents/{id}/location` | Authorized GPS update. |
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
| GET | `/admin/audit-logs` | ADMIN only.  |
| WS | `/ws/incidents` | authenticated, assignment-filtered events; outside REST prefix. |

Use backend internal service calls for automatic alert/dispatch/invitation actions, not unauthenticated HTTP loops. Document optional device management or administrative provisioning separately; do not invent conflicting routes.

HTTP 200 success; 201 created; 400 invalid request; 401 unauthenticated; 403 forbidden; 404 not found; 409 conflict; 422 validation; 429 rate limit; 500 internal error. Normalize FastAPI exceptions where practical. Avoid leaking resource existence or private data.

## Examples

IDs below are placeholders.

### POST /api/v1/incidents (example for confirmed simulated crash; agree how pending confirmation is represented, e.g. create POSSIBLE_CRASH then /confirm).

```json
{
  "incident_type": "ROAD_ACCIDENT",
  "source": "SIMULATED_CRASH",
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
    "status": "ACTIVE",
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
  "accuracy": 12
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
