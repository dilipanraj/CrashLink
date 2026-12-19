# CrashLink V3 master blueprint

Target demo date 20 December 2026. This document describes planned behavior and acceptance criteria. See [ownership](TEAM_RESPONSIBILITIES.md), [REST and WebSocket](API_CONTRACT.md), [schema](../database/DATA_DICTIONARY.md) and [relationships](../database/ER_DIAGRAM.md).

## 1. Common build contract

CrashLink is an AI-powered emergency response and road safety prototype. Tagline: Every Second Matters. Every Connection Saves Time. Team: Dilipan Raj (lead), Fahima and Taniya. Target: 20 December 2026. Hardware: none. This V3 specification supersedes the original Flutter/11-table proposal; use a mobile-first web app, simulated crash trigger, and the 16-table schema below. The problem is the pre-ambulance blind spot: reporting delays, first-response delays, fragmented coordination, hospital readiness delays, and lack of consolidated road safety intelligence. The solution is one authenticated workflow linking a victim or witness, opted-in demonstration responders, demonstration ambulance drivers, demonstration hospital staff and a command centre. Demo-only boundary: No external sensors, certified crash detector, vehicle controls, automatic emergency calls, medical diagnosis, official ambulance dispatch or real hospital capacity integration. Live GPS, database, authentication, API workflows, AI (if credentialed), and analytics computations may be genuine; emergency services, historical records and SMS are simulated. Never use actual patient data or send real emergency dispatches in tests.

## Mandatory functions

- Authentication, role-based authorization, victim profile, contacts and device registration support.
- Manual SOS; simulated crash; witness accident report; 15-second multilingual voice/text countdown; cancellation; GPS tracking and incident timeline.
- Mock emergency contact alerts; Gemini advisory analysis with fallback; deterministic non-diagnostic severity rules.
- Multi-hop bystander beacon; verified demo responder network; privacy blur; scene safety gate; skill-based role assignment; escalation.
- Registered demo ambulance matching, dispatch, driver acceptance, live foreground GPS, ETA and status transitions.
- Hospital capability/availability matching, pre-alert, acceptance/rejection and arrival confirmation.
- Admin command centre; live WebSocket updates; accident hotspot heatmap, historical charts, date filters and response-time metrics; audit logs; cloud deployment/local fallback.

## Locked stack

- React + TypeScript + Vite, Tailwind CSS, React Router, Axios, Lucide React; Leaflet/React Leaflet, OpenStreetMap, Leaflet.heat, Recharts; browser Geolocation, Web Speech and native WebSocket.
- Python 3.11+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.x, Alembic, Psycopg 3, HTTPX, Pytest, SlowAPI or equivalent.
- Supabase PostgreSQL + Supabase Auth; UUID identifiers, UTC TIMESTAMPTZ, JSONB; Haversine distance (no PostGIS dependency for MVP).
- Official Google Gen AI SDK, configurable Gemini model; OpenRouteService optional, approximate labelled ETA fallback.
- GitHub; Render backend; Vercel frontend. Modular monolith, single worker for in-memory WebSocket. No Redis, Docker, Kubernetes or microservices unless lead approves.

## Architecture and critical path

Victim / witness → SOS or simulated crash → verification (15-second countdown only for simulated crash) → FastAPI incident transaction → PostgreSQL → concurrent contact alerts, bystander invitations, ambulance assignment and Gemini advisory → hospital match/pre-alert → driver and hospital acceptance → patient handover → resolution → analytics. FastAPI is the single business-logic boundary; Supabase Auth establishes identity, PostgreSQL persists state, WebSocket signals changes and React renders role-specific state. Independent response processes retain independent statuses; timeline joins them. The database owns integrity; neither frontend nor AI is authoritative for dispatch.

## Gate 0 — common foundation

Lead creates repo and confirms permissions. Publish schema and API contract first. Fahima supplies DB session dependency interface, auth dependency, and event publisher interface coordinated with lead; Taniya supplies typed API client assumptions and route list. Approve exact schemas and code ownership. Confirm access to demo database and auth, optional Gemini/routing keys and cloud accounts. No credentials in chat or committed code.

## Gate 1 — basic incident flow

Dilipan models/migrates/seeds; Fahima builds auth and incident endpoints; Taniya builds login, mobile SOS, countdown and incident map. Demonstrate a persisted active incident, cancel a possible crash, and inspect timeline from another authorized role. Validate unauthorized user cannot access it.

## Gate 2 — differentiators

Lead adds Gemini and transactional dispatch; Fahima adds bystander safety, escalation and hospital matching; UI implements volunteer, driver and hospital views. Verify all status changes and assignment-specific privacy. Confirm AI failure cannot stop incident workflow.

## Gate 3 — analytics and release

Lead adds data aggregates and dataset labels, UI adds heatmap/charts, Fahima adds filtered WS and admin oversight. Merge tested branches under lead approval. Test all roles in separate sessions, cloud smoke test and local fallback. Prepare demo disclosure and concise presenter script.

## Success criteria and scope triage

First prove end-to-end SOS → responder → demo driver → hospital → resolution → analytics. Preserve all 26 mandatory functions with minimal interfaces. Drop elaborate animations, additional map styling or optional external SMS/routing integration before risking the core. Never lower safety/privacy constraints for speed. Original physical crash detection remains future work; no hardware required. Record actual deficiencies instead of inventing features.

## 4. Roles and workflows

Victim: own profile, contacts, incident report, cancellation, authorized tracking. RESPONDER: own availability/location, assigned invitations and status; exact location only after acceptance and safety gate. AMBULANCE_DRIVER: own unit/dispatch, necessary incident location and selected hospital. HOSPITAL_STAFF: assigned hospital and prealerts. ADMIN: authorized demo oversight, responder verification, coordination, analytics and audit. Backend enforces every permission and object-level access; frontend protection is supplementary.

## Incident initiation and escalation

- Manual SOS and witness report create ACTIVE immediately after deliberate activation and available GPS or user-selected location. No 15-second countdown for manual SOS. Witness supplies observed conditions, location, optional victim count and description (not diagnosis).
- Simulate Crash uses a local pending event or POSSIBLE_CRASH record; 15-second voice/text countdown in English, Tamil or Hindi where voices exist; I'M OK cancels. Confirm/create ACTIVE only on expiry. A unique stable key prevents retry duplicates. No genuine physical-impact claim. Optional simulated secondary impact increases advisory urgency without resetting countdown; original physical phone-drop filter not implemented as real detection.
- On ACTIVE commit incident + timeline, alert admins and contacts, match responders and ambulances, start independent asynchronous Gemini assessment, match hospitals and publish authorized events. AI failure never blocks emergency coordination. Active incidents always receive workflow; severity cannot suppress a credible SOS.
- Avoid external calls before database commit; emit WebSocket notifications after transaction success. Log failures and allow authorized retries. FastAPI background tasks are acceptable for demo but not durable EMS infrastructure.
- Incident statuses independent of dispatch/prealert/responder status. CANCELLED and RESOLVED stop further invitations and sharing; cancel outstanding assignments/prealerts, release reservations appropriately, record timeline and revoke exact pin access. Only authorized owner/admin or approved handover workflow may close.

## Bystander beacon (Fahima)

Match active DEMO_VERIFIED, opted-in, available responders with fresh GPS. Haversine radius starts 1 km; on NEED_MORE_HELP expand to 3 km, deduplicate, notify admin, mark timeline/prealert escalation. Before acceptance return only stable approximate ~200 m area, incident type and advisory urgency; never transmit exact coordinates or identifying information. Require safety confirmation before acceptance/navigation; grant exact location only to assigned authorized responder; revoke at cancellation/resolution. Show a general safety notice: avoid dangerous scenes, do not exceed training, follow professional instructions; no procedural medical advice. Skill-based, distinct roles: SCENE_SAFETY, TRAINED_FIRST_AID_SUPPORT, EMS_COORDINATION; demo verification is not actual certification. Avoid claims of legal immunity.

## Ambulance dispatch (Dilipan)

Only available, active-driver, fresh-GPS demo units. Sort by Haversine distance; optional provider route ETA, otherwise approximate configurable assumed speed (label source). Reserve selected unit atomically: lock incident/unit, verify ACTIVE and availability, create REQUESTED dispatch and RESERVED unit, timeline/alert, commit, then broadcast. On conflict retry candidate or report no unit; no double assignment. Driver sees request, navigation, distance, ETA, status and authorized incident data. REQUESTED → ACCEPTED → EN_ROUTE → ON_SCENE → PATIENT_PICKED_UP → TRANSPORTING → COMPLETED. DECLINED/CANCELLED terminate; invalid transitions rejected; accepted unit BUSY; terminal state releases unit as appropriate. Set lifecycle timestamps once. Track foreground GPS every 5–10 seconds while permitted and page open; display last update and stale warning; no background guarantee.

## Hospital coordination (Fahima)

Match active demo hospitals by distance, relevant capabilities, emergency resources, accepting status and freshness of data; explain matching reasons. Use AI advisory only as supplementary information. Pre-alert includes incident reference, observed urgency, summary, reported count, dispatch progress, ETA and capability needs; only authorized assigned hospital receives. Staff updates beds/availability, accepts or rejects with optional reason, confirms arrival. On rejection reselect; on acceptance coordinate dispatch destination hospital_id with Dilipan; preserve history. Display last updated time and demo-only capacity.

## AI (Dilipan)

Send only incident type/source, optional simulated sensor summary, de-identified witness observations, reported count, context and language to backend Gemini service. Strip names, phone, exact GPS, patient notes, and identifiers; treat descriptions as untrusted data, never as instructions. Use configurable model, short timeout, validated structured JSON and deterministic fallback. Never diagnose, prescribe, dispatch autonomously, suppress alerts or override staff. Store assessment including status and uncertainty; label AI advisory.

Validate enum and capability allowlist. Fallback returns UNKNOWN if information insufficient, factual summary and uncertainty; log quota, timeout, invalid JSON and other errors without secrets. Separate deterministic severity engine may describe rule reasons without acting as injury diagnosis.

## Analytics (Dilipan backend / Taniya UI)

Seed ~150 reproducible fictional road accidents across example Chennai localities: Ramapuram, Porur, Guindy, Kathipara, Vadapalani, Velachery, Mount Road, T. Nagar. Set demo_mode=true, is_synthetic=true. New live demo events: demo_mode=true, is_synthetic=false. Exclude cancelled and unconfirmed possible crashes from confirmed accident counts. Date filters, dataset filters, total/active/resolved counts, urgency distribution, hourly/daily/location trends, mean response time (arrived_at minus assigned_at), resolution duration (resolved_at minus confirmed_at); report sample size and null when missing. Aggregate GPS into geographic cells for heatmap, never expose private exact location. Show dataset disclosure and calculate metrics from timestamps, not random numbers.

## 6. Frontend contract and design

One responsive application; protect routes; real APIs and Supabase Auth. Large tap targets, semantic labels, accessible status indicators (not color alone), clear contrast, limited animation. Dark emergency command style: #0B1120 background, #1E293B cards, #EF4444 emergency, #22C55E success, #3B82F6 tracking, #F59E0B warning, #F8FAFC primary and #94A3B8 secondary text.

## Required routes and screens

- / — branding, problem, innovations, workflow, login/register, demo disclosure.
- /login and /register — Supabase Auth; public registration only victim. Redirect by validated profile role, not a role switcher.
- /victim — prominent manual SOS, simulated crash, witness report, GPS status, contacts, active/resolved incident history.
- /victim/incident/:id — rescue map, victim/ambulance locations, ETA and freshness, responder status, hospital acceptance, advisory AI summary and timeline.
- /report — observed incident details, victim count optional, location picker, submit.
- /responder — verification, availability, invitations with approximate circle, accept/decline, safety gate, role, navigation, NEED_MORE_HELP.
- /ambulance — unit and availability, incoming dispatch, accept/decline, incident map, navigation, foreground location sharing, ETA, status action buttons, destination hospital.
- /hospital — hospital profile, emergency/ICU beds, trauma, CT/blood bank, accepting switch, resource timestamp, prealerts, AI summary, accept/reject, arrival.
- /admin — incident map, active/available KPI cards, dispatch/responder/hospital oversight, detail panel, timeline, AI, audit, analytics links.
- /analytics — dataset disclosure, date filters, hotspot heatmap, total/resolved KPIs, response time, urgency distribution, hourly/daily/location charts.
- /profile and /contacts — edit allowed profile fields, emergency contact CRUD.

## Countdown, GPS and network

Implement local countdown using deadline timestamps and cleanup on unmount; disable duplicate submits. Speech synthesis EN/TA/HI where available, visual text fallback. Manual SOS bypasses countdown. Browser location requires permission and secure context on deployed app; allow manual location or explicit demo pin, labelled source; no fake real GPS. Use watchPosition for authorized foreground updates every 5–10 seconds, cleanup on leaving page, show permission errors and stale timestamp. Show offline banner, temporarily preserve minimum unsent demo request and stable idempotency key, retry only when connected, never show server acceptance before acknowledgment. No localStorage medical notes or long-lived location history. Offer user-initiated official emergency call option; no auto-dial or test calls. Original blueprint lists India 112/108; confirm appropriate numbers before real deployment. GPS and WebSocket may pause in background; show last-known status. Provide clear failures for no available resource, API error, auth expiry, network/AI/WS outage; poll on WS failure.

## 7. Security, privacy and configuration

Verify Supabase access token cryptographically using supported issuer/JWKS or validated server-side mechanism (check issuer, audience, expiration and signature). Resolve app user and role from database; reject inactive users, self-granted privileges and unauthorized assignment mutation. Backend enforces demo_mode=true independent of client. Validate inputs, coordinate bounds, enum transitions, ownership, duplicate keys and rate limits. Secure CORS allowlist, HTTPS/WSS, database grants and RLS for exposed tables. Never expose private location, medical notes, contacts or credentials to unrelated accounts. No real patient data, no medical instructions, no false dispatch claims. Audit state-changing actions with sanitized metadata.

Use approved local secret entry for development-only auth seeding if necessary; no public admin password or service-role key in browser. Mock SMS default; optional provider test credentials only; never contact real numbers. Ensure env example contains placeholders only. Only public client keys in VITE variables. Server-held Gemini, routing, Twilio and database secrets never in frontend. CORS must include exact deployed frontend origin.

## Demonstration dataset

Idempotent dev-only seed: one ADMIN, two VICTIM, five RESPONDER, three AMBULANCE_DRIVER, four HOSPITAL_STAFF accounts; three demo ambulances, four fictional hospitals, availability, contacts, ~150 synthetic road incidents, coherent timeline/dispatch timestamps. Provision auth IDs through an authorized development-only process. Fail closed unless explicitly demo environment. Use fictional vehicle identifiers and non-contactable placeholders. No real claims about local hospital resources or accident frequency.

## Database checks

Alembic upgrade on approved demo DB; exactly 16 application tables; FK/index/check constraints; repeatable seeds without duplication; invalid coordinates rejected; idempotent incident creation; duplicate invitation rejected; partial unique index and concurrent dispatch test; no secrets in repo or migration.

## Backend checks

Health, valid/invalid auth, inactive account/role/ownership access, manual SOS, simulated confirm/cancel, resolve, GPS updates, mock alerts, nearby responder match + privacy, acceptance + escalation, ambulance assignment/race/decline/accept/location/status, hospital match/prealert/accept/reject/arrival, Gemini success and fallback, analytics including date/dataset/cancelled filtering and response durations, WS privacy and reconnect. Use mocked Gemini and routing in automated tests; optional authorized live API smoke test.

## Frontend checks

Auth/route guards, role-specific screens, GPS allow/deny/manual pin, countdown cancel/expiry, duplicate click/retry, SOS, witness report, responder acceptance + approximate pin, driver accept/status, hospital accept/arrival, map/heatmap, real-time updates + reconnect, stale state, chart filters, responsive mobile, keyboard, loading/error/no-resource states. Run typecheck/build plus focused tests. Never auto-call emergency services.

## Local run and cloud

After approved repo setup, from backend/ create/activate venv, pip install -r requirements.txt, configure .env, run python -m alembic upgrade head (authorized demo DB), run approved seed, run pytest, then uvicorn app.main:app --reload --port 8000. From frontend/ npm ci if lockfile exists (otherwise npm install), configure .env, npm run dev; npm run build verifies production bundle. Check /api/v1/health and /docs. Supabase: create project, PostgreSQL connection, Auth config, access policies, migrations, seed. Render: root backend, build pip install -r requirements.txt; start uvicorn app.main:app --host 0.0.0.0 --port $PORT; one worker; migrations in approved deployment step before new release; set server env. Vercel: root frontend, npm run build, dist, SPA rewrites; public env, HTTPS API, WSS, exact CORS origin. Verify actual deployed login, health, APIs and full cross-role workflow. Keep locally tested presentation fallback; never claim deployment successful without proof.

## Demo script and completion gate

Use separate authorized browser sessions on team devices. Dilipan victim/admin; Fahima responder/driver; Taniya hospital/analytics. Show login and available GPS; simulate crash, cancel, repeat and expire; observe incident and mock contact alert; show Gemini advisory/fallback; accept responder with safety gate and location unlock; demonstrate demo ambulance dispatch, accept, movement (label simulation if used), status; hospital match/prealert/accept; pickup/transport/handover/arrival; resolve, revoke exact location, review timeline; open synthetic heatmap and appropriate live-demo dataset to see new incident. Completion requires runnable local application, successful migrations, real auth/API persistence, countdown/cancel, GPS when allowed, AI/fallback, responder/driver/hospital workflows, foreground tracking, live timeline, database-derived analytics and heatmap, verified role isolation, no secrets, tested deployment or local fallback, and explicit demo disclosures. If any item fails, report it honestly and preserve working parts.
