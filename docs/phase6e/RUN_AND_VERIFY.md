# Run CrashLink and verify staging

## Disposable full-stack browser run

Run from the integration checkout with Python 3.13, Node 24, local PostgreSQL tools, and Google Chrome available. Install dependencies once.

```sh
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
PLAYWRIGHT_DIR="$(mktemp -d /private/tmp/crashlink-playwright.XXXXXX)"
npm install --prefix "$PLAYWRIGHT_DIR" --no-save playwright-core
export CRASHLINK_PLAYWRIGHT_MODULE="$PLAYWRIGHT_DIR/node_modules/playwright-core/index.mjs"
```

Run the two Chrome scenarios on a fresh socket-only cluster. To include live map rendering, set `CRASHLINK_MAPS_ENV_FILE` to an ignored local frontend environment file with the browser-restricted `VITE_GOOGLE_MAPS_API_KEY`. Otherwise the Maps scenario skips and the emergency workflow still exercises Leaflet. No Supabase or Gemini credential is needed.

```sh
(
  set -e
  cd backend
  SOCKET_DIR="$(mktemp -d /private/tmp/cldispatch.XXXXXX)"
  initdb -D "$SOCKET_DIR/pg" -A trust --no-locale -E UTF8
  pg_ctl -D "$SOCKET_DIR/pg" -l "$SOCKET_DIR/postgres.log" \
    -o "-k $SOCKET_DIR -p 55472 -c listen_addresses=''" -w start
  trap 'pg_ctl -D "$SOCKET_DIR/pg" -m fast -w stop' EXIT
  env -i PATH="$PATH" DATABASE_URL=postgresql://localhost:1/offline \
    CRASHLINK_TEST_SOCKET="$SOCKET_DIR" \
    CRASHLINK_PLAYWRIGHT_MODULE="$CRASHLINK_PLAYWRIGHT_MODULE" \
    CRASHLINK_MAPS_ENV_FILE="${CRASHLINK_MAPS_ENV_FILE:-}" \
    .venv/bin/python -m pytest -qs --tb=short
)
```

The harness applies both migrations, seeds the disposable database, starts the frontend and backend on loopback, and shuts them down after the tests. Add `tests/test_phase6e_browser.py` to the pytest command for just the browser scenarios. The synthetic sign-in only exists inside this harness.

## Run the application against approved staging

Use a separate, authorized staging Supabase project whose schema and demo accounts have already been provisioned under separate approval. Verify revision `0002_incident_location` before starting this backend. Never point this procedure at the shared project as a substitute. Copy the environment templates to ignored local files if those files are absent, then populate the placeholders privately.

| File | Settings |
| --- | --- |
| `backend/.env` | Use the staging Session pooler URL for `crashlink_runtime` as `DATABASE_URL`. Set `SUPABASE_URL` to the staging project URL, `SUPABASE_JWT_ISSUER` to that URL plus `/auth/v1`, `SUPABASE_JWT_AUDIENCE=authenticated`, and `SUPABASE_JWKS_URL` to the issuer plus `/.well-known/jwks.json`. Set `FRONTEND_URL=http://localhost:5173` and `CORS_ORIGINS=["http://localhost:5173"]` for the loopback browser. Keep `DEMO_MODE=true`, `MOCK_SMS_ENABLED=true`, and `ALLOW_UNKNOWN_INCIDENT_LOCATION=false`. Use a server-only Gemini key only for a separately authorized staging provider run. |
| `frontend/.env.local` | Set `VITE_API_BASE_URL=http://localhost:8000/api/v1`, `VITE_WS_URL=ws://localhost:8000/ws/incidents`, `VITE_SUPABASE_URL` to the same staging project URL, and `VITE_SUPABASE_ANON_KEY` to its public publishable or anon key. Set `VITE_UI_PREVIEW=false`, `VITE_DEMO_MODE=true`, and `VITE_INCIDENT_LOCATION_V2=false`. Use the origin-restricted browser Maps key if required. |

Keep the migration-owner URL separate in ignored `backend/.env.migrations`. Keep service-role keys, signing secrets, database passwords, and Gemini credentials out of all frontend variables. For a browser on another device, use an approved HTTPS staging origin and WSS, put that frontend origin in the backend allowlist, and rebuild the frontend with the staging addresses. The commands below are for a loopback browser.

In the backend terminal:

```sh
cd backend
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1
```

In a second terminal from the checkout root:

```sh
cd frontend
npm run dev -- --host localhost --port 5173 --strictPort
```

Open `http://localhost:5173`. Confirm `http://localhost:8000/api/v1/health` reports database readiness. Use only approved synthetic staging accounts and keep emergency delivery simulated.

## Remaining live checks

1. Sign in with each of the five provisioned staging roles. Verify that actual Supabase-issued tokens pass JWKS verification and map to the matching active application profile. Reload, refresh the session, sign out, and verify the browser clears private state. Check denied access with an unrelated staging account and verify the authorized incident socket reconnects after token renewal.
2. With both nullable-location flags off, verify all five portals load existing historical records. On a physical device over HTTPS, verify permission denial, measured accuracy, capture timestamp, stale states, and watcher cleanup. Listen to the 15-second countdown in English, Tamil, and Hindi on a device with the relevant voices installed.
3. With separate authorization for a synthetic provider request, run an assessment through the shared staging API. Verify PostgreSQL persistence, the completion event, and translated summaries. Verify deterministic fallback with the key removed in an isolated worker. Keep the incident and dispatch flows independent of the assessment.
4. After separately approving the coordinated rollout, verify a single synthetic no-GPS incident and location recovery in migrated staging. Enable the backend flag before the compatible frontend build flag and turn both off again if verification fails. Follow the shared migration and rollback gates in [Integration and rollout](INTEGRATION.md) before any shared database change.
