# CrashLink

*Every Second Matters. Every Connection Saves Time.*

CrashLink V3 is a mobile-first road safety prototype. A victim or witness can request help in a demo scenario. The planned workflow connects emergency contacts, nearby volunteers, ambulance drivers and hospital staff through a shared incident timeline. Gemini provides advisory summaries. The command centre shows response times and accident hotspots.

**Phase 1 covers the repository and shared contracts.** The applications and database are pending implementation.

## Demo limits

Demo-only boundary: No external sensors, certified crash detector, vehicle controls, automatic emergency calls, medical diagnosis, official ambulance dispatch or real hospital capacity integration. Live GPS, database, authentication, API workflows, AI (if credentialed), and analytics computations may be genuine; emergency services, historical records and SMS are simulated. Never use actual patient data or send real emergency dispatches in tests.

## Technology stack

- React + TypeScript + Vite, Tailwind CSS, React Router, Axios, Lucide React; Leaflet/React Leaflet, OpenStreetMap, Leaflet.heat, Recharts; browser Geolocation, Web Speech and native WebSocket.
- Python 3.11+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.x, Alembic, Psycopg 3, HTTPX, Pytest, SlowAPI or equivalent.
- Supabase PostgreSQL + Supabase Auth; UUID identifiers, UTC TIMESTAMPTZ, JSONB; Haversine distance (no PostGIS dependency for MVP).
- Official Google Gen AI SDK, configurable Gemini model; OpenRouteService optional, approximate labelled ETA fallback.
- GitHub; Render backend; Vercel frontend. Modular monolith, single worker for in-memory WebSocket. No Redis, Docker, Kubernetes or microservices unless lead approves.

## Team and branches

| Developer | Branch | Responsibilities |
| --- | --- | --- |
| Dilipan Raj (lead) | `feature/core` | Architecture, database, Gemini, ambulance dispatch, routing, analytics, integration and deployment |
| Fahima | `feature/backend` | FastAPI, authentication, incidents, alerts, responders, hospitals and WebSocket |
| Taniya | `feature/frontend` | React application, role portals, GPS, maps, countdown, charts and API integration |

The lead reviews changes before integration into `main`. Keep local secrets out of Git. Only public client configuration belongs in `frontend/.env.example`. Server configuration is listed in `backend/.env.example`.

## Shared specifications

- [Master blueprint](docs/MASTER_BLUEPRINT.md) describes workflows and release checks.
- [Team responsibilities](docs/TEAM_RESPONSIBILITIES.md) defines file ownership and integration points.
- [API contract](docs/API_CONTRACT.md) lists REST routes, payloads and WebSocket events.
- [Data dictionary](database/DATA_DICTIONARY.md) and [ER diagram](database/ER_DIAGRAM.md) define the 16 application tables.
