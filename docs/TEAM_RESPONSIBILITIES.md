# Team responsibilities

Dilipan (approximately 45%) — feature/core: architecture, repository, Supabase, database models/migrations/seed, Gemini, ambulance dispatch + routing, analytics, integration, deployment and presentation lead.

Fahima (approximately 27%) — feature/backend: FastAPI/config/auth, schemas, contacts/users, incidents/SOS, alerts, responders, hospitals, WebSocket and emergency workflow tests.

Taniya (approximately 28%) — feature/frontend: entire frontend, all role portals, design, maps, countdown, GPS, analytics visualization, auth and API integration.

## File ownership

Dilipan owns database/, docs/, database.py, models/, migrations/, alembic.ini, routes/{ai,ambulances,analytics}.py, services/{ai_service,ambulance_service,analytics_service,routing_service}.py, utils/seed_demo.py and corresponding tests.

Fahima owns main.py, config.py, dependencies.py, schemas/, routes/{users,contacts,incidents,responders,hospitals,alerts,websocket}.py, services/{incident_service,severity_engine,alert_service,responder_service,hospital_service}.py, utils/{geo,security}.py and corresponding tests. Assign admin/dispatch/prealert route registration consistently with these owners; coordinate shared requirements and configuration with Dilipan.

Taniya owns frontend/ exclusively. No direct browser writes to application tables unless expressly agreed and secured.

## Interfaces to agree before wiring

| Boundary | Coordination |
| --- | --- |
| Database session | Dilipan defines the session factory and transaction lifecycle in `database.py`. Fahima coordinates FastAPI dependency injection and cleanup with him. |
| Current user | Fahima resolves the authenticated, active profile in `dependencies.py`. Core routes also check assignment and ownership. |
| Events | Fahima provides the publisher interface. Dilipan publishes committed changes through it. Agree on audience filtering and event payload types. |
| Routers | Fahima registers routers in `main.py`. Dilipan supplies AI, ambulance, dispatch and analytics routers. Fahima handles hospital prealerts and coordinates destination updates with Dilipan. Confirm admin registration together. |
| Payloads | Fahima and Dilipan agree Pydantic schemas with Taniya before she binds TypeScript types. Review the proposed defaults in [the API contract](API_CONTRACT.md). |

## Git integration sequence

- Lead creates main and initial skeleton, .gitignore and docs; invites collaborators. Each member clones and branches from the same commit. No force-push to main.
- Publish model interfaces and initial migration early; Fahima and Dilipan agree schemas, router dependencies and event publishing interface; wire core routes via Fahima's main.py after approval.
- Publish API_CONTRACT.md with request/response examples before frontend integration. Frontend may use isolated typed fixtures for development, but all production/demo actions must use real APIs.
- Commit small changes after approval, open PRs, review tests, merge foundation first, then services and UI. Rebase or merge main into feature branches with approval. Lead reviews and merges.
- Keep .env, tokens, local databases and private data out of Git. Provide .env.example only.

## Database configuration for Fahima and Dilipan

- Fahima should include `-r requirements-db.txt` in the backend requirements and use `app.database.get_db` for requests. Services own commit boundaries. Keep Supabase Auth token and assignment checks in the backend. The shared runtime login can read across application users.
- Only the restricted session pooler URL belongs in the backend's `DATABASE_URL`. The runtime must authenticate as `crashlink_runtime`. Never deploy the migration environment file to FastAPI.
- Dilipan maintains `backend/.env.migrations` using `backend/migrations/.env.example` as the template. Only Alembic reads `MIGRATION_DATABASE_URL`. Keep the privileged URL out of the application environment and frontend.
