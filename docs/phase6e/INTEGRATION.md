# Phase 6E local integration and rollout

The persistent `feature/final-integration` worktree combines backend `34fead8162c6e2b8375d9c7a9cf0c33937de1fa7` and frontend `9bfee9e34d841cdd3f14d672e0ea328d75850c40` in a pending local merge. The backend already contains core `7875f54e97098d9dc4a9ecbbe4cd85a4bb812957`. The integration worktree is excluded from the parent checkout using the local Git exclude file.

## Reproduce the browser test

The optional browser test uses the existing disposable PostgreSQL socket fixture. From the integration backend directory, run the backend suite with `CRASHLINK_TEST_SOCKET` pointing at a dedicated socket-only test cluster prepared for the existing tests. Set `CRASHLINK_PLAYWRIGHT_MODULE` to the absolute path to the Playwright Core ESM module and install Chrome and the existing frontend dependencies. Then run:

```sh
python -m pytest -qs --tb=short
```

For a focused browser rerun, add `tests/test_phase6e_browser.py`. The harness applies both Alembic migrations and the deterministic dataset in a fresh database, binds FastAPI and Vite to loopback on ephemeral ports, and connects the API under the disposable `crashlink_runtime` role. It uses a local test-only login endpoint with synthetic identities, HMAC test tokens, mocked GPS permission and time cases, and no configured Gemini key. The real backend validates the issued tokens and serves REST and WebSocket responses. No frontend API responses are mocked.

Optional `CRASHLINK_MAPS_ENV_FILE` points to an ignored local frontend environment file containing the existing restricted browser Maps key. The harness loads only that setting and leaves the key out of test reports. External services besides map assets are blocked in the browser test. The harness disables preview mode and enables both nullable-location flags only in the disposable stack. Published templates remain disabled.

## Approved-environment configuration

- Use the authorized project's public URL and public publishable or anonymous key in the frontend. Keep database connections, migration ownership, Gemini credentials and any legacy signing secret on the server. Restrict the browser Maps key to approved origins and the Maps JavaScript API.
- Use the project issuer ending in `/auth/v1`, the project's JWKS endpoint and the authenticated audience. Check real user tokens and server-side profile roles on the actual project. Keep browser origins explicit in CORS and in the WebSocket origin checks. Configure HTTPS REST and WSS at the published frontend URL.
- Use `crashlink_runtime` for the app connection. Keep `MIGRATION_DATABASE_URL` separate and private. Use one backend worker for the current process-local event hub. Keep emergency delivery simulated.

## Coordinated rollout

1. Review the pending local merge and the browser results. Approve publication separately. Confirm the target project's current revision, migration owner, current inventory and recoverable backup before scheduling a shared migration.
2. Rehearse the tested `0001_crashlink` to `0002_incident_location` upgrade and rollback policy in a migrated staging environment. Validate real Supabase Auth and JWKS, WSS, Maps restrictions and browser GPS permissions with test accounts. Keep both nullable-location flags off outside migrated test environments.
3. In a separately approved maintenance window, pause writes and deploy the compatible readers in coordination with the schema change. Apply only `0002_incident_location` with the approved migration owner. Verify schema, legacy history, analytics, RLS and runtime permissions before resuming application traffic. The Phase 6C ORM expects the new columns.
4. Verify all five portals with both flags still off. Then enable the backend flag only after all active readers accept null coordinates. Enable the matching frontend build flag after the backend confirms the new contract. Run a controlled demonstration incident with external emergency notifications disabled.
5. If the pilot fails, turn both flags off and keep nullable-aware readers online. Use a forward correction if records contain new location sources or capture times. The guarded downgrade permits legacy-only data.

For the separate migration approval, generate SQL with `python -m alembic upgrade 0001_crashlink:0002_incident_location --sql`. After approval and with the migration-owner environment loaded, check `python -m alembic current`, apply the explicitly targeted revision with `python -m alembic upgrade 0002_incident_location`, then run `python -m alembic current` and `python -m scripts.verify_schema`. Review the read-only catalog and historical checks before enabling either flag.

## Verification results

- Disposable PostgreSQL and backend suite passed 104 tests and 197 subtests. Two tests drove real Chrome sessions against loopback FastAPI under the restricted runtime role.
- The five-role browser workflow passed login, role redirects, device ownership, session restoration, foreground location, unknown-location SOS, manual and GPS recovery, simulated alerts, automatic responder invitations, ambulance reservation and acceptance, hospital handover, resolution, WebSocket-driven refresh, analytics updates, and logout. The 15-second simulated countdown expired once after canceling the other runs.
- Google Maps rendered in the separate browser test with roadmap, satellite and hybrid controls. Chrome recorded a successful Google tile request and switched to Leaflet. Browser geolocation was emulated. The test verified that the API received the exact emulated capture timestamp and that a deliberately stale fix produced a warning.
- The preference and advisory selectors exercised English, Tamil and Hindi. The test recorded the requested speech language and text in Chrome. Audible speech output, physical-device GPS, and full interface localization remain outside this test.
- Frontend validation passed 42 tests, TypeScript, ESLint and production build. The workflow verified deterministic Gemini fallback against the database with the provider key absent. Live Supabase and live Gemini remain pending.
