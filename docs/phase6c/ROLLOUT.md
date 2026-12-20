# Phase 6C review and rollout

The integration combines Fahima's `c26de04` and core `7875f54` in one merge commit, preserving the complete Phase 6B history.

## What was verified offline

The backend tests use a disposable PostgreSQL cluster and the synthetic dataset. They verify the 56-operation OpenAPI inventory, the unauthenticated behavior of each REST operation, and authorized workflows for location, devices, responders, hospitals, admin overrides, analytics, simulated alerts and persisted AI fallback. The WebSocket tests use the Phase 6D two-step exchange and exercise heartbeat, unauthorized incidents, incident switching and profile deactivation. Tests use synthetic JWT signing and exercise authorization without connecting to Supabase.

The completed implementation passed 102 backend tests and 197 subtests on disposable PostgreSQL. Dependency compatibility, whitespace checks, and focused Ruff checks passed. The broader Ruff ruleset still reports findings across the backend, including import ordering, FastAPI dependency defaults, and existing style rules. Those are outside the focused lint pass.

## Integrated acceptance gates

- Run the published Phase 6D browser build against this backend and a migrated test database with compatible settings. Device ownership and the WebSocket message shapes have backend coverage. Browser reconnection, real Supabase JWKS authentication and live provider behavior require integrated verification.
- The in-process matcher retries through another authorized activation or location request. It relies on the existing invitation unique constraint and the incident row lock. Discovery still uses REST polling. Multi-worker WebSocket delivery and guaranteed job replay after process failure would require shared infrastructure.
- The backend accepts coordinate-only requests from the old client as LEGACY. Those pins cannot start new location-dependent work. Use explicit GPS or MANUAL provenance with the compatible client for the operational demo. Enable the coordinated feature flags only after all readers handle nulls.
- Keep external messaging outside the demo. The alert records represent in-app or simulated delivery states.

## Sequence

1. Review the published integration branch with both parents before any main-branch integration.
2. Validate the Phase 6C backend and the published Phase 6D frontend together on an isolated migrated database. Check all role portals, socket reconnection and access loss, simulated alert labeling and the emergency workflow with and without a confirmed pin.
3. Take a read-only inventory and review rollback conditions before seeking separate approval for the shared migration. Coordinate the rollout because the Phase 6C ORM expects the new columns.
4. After migration and reader verification, enable unknown-location submissions only through explicit backend and frontend configuration in the approved environment. A downgrade cannot discard a new location state or its provenance.
