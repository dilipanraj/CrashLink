# Phase 6B integration handoff

Revision `0002_incident_location` follows `0001_crashlink`. It changes only the CrashLink incident schema and the Alembic revision. Review the generated [upgrade SQL](upgrade.sql) and [guarded rollback SQL](rollback.sql). The database defaults omitted `location_source` to `LEGACY` during the transition so old coordinate-required writers still work. New API writers must set it explicitly. Once null pins exist, all readers must support them.

## Fahima · backend

- Extend incident creation and reads to support nullable paired coordinates. Add `location_source` and expose `location_recorded_at` as `recorded_at` in the API. Accept `UNAVAILABLE`, `GPS` and `MANUAL` on creation. `LEGACY` is response-only. Keep the current incident `source` enum and idempotency key.
- For `UNAVAILABLE`, accept omitted or null coordinates, accuracy and capture time. Persist the incident without a location sample. Keep manual SOS and witness reports active and simulated crashes pending confirmation. Keep advisory and simulated alerts independent of location.
- Require a coordinate pair and timezone-aware `recorded_at` for `GPS` and `MANUAL`. Creation uses `gps_accuracy` and the location PATCH uses `accuracy`. Accuracy is optional and measured for GPS and null for manual pins. Validate freshness when accepting GPS. Reject older updates that would replace a newer pin. Update the incident and append its valid sample atomically. Preserve existing authorization and closed-incident rules.
- Keep matching idempotent after confirmed activation or after the first confirmed pin for an active incident. Use `confirmed_scene` in the core ambulance service as the eligibility rule for location-dependent responder and hospital operations, alongside each operation's existing access and status checks. Return HTTP 409 `LOCATION_REQUIRED` after authorization when a requested operation needs a confirmed pin. Keep nearby GET operations read-only. Never calculate distance from a null pin or expose exact coordinates to an unauthorized role.
- Exercise null-safe incident and assignment reads, AI fallback with no pin, cancellation, event privacy, and automatic responder matching using the real API serializers. Preserve authorized historical views and existing assignment transitions.

## Taniya · frontend

- Update incident types to allow null coordinates and timestamps. On permission denial or timeout, send `location_source: "UNAVAILABLE"` with a stable idempotency key. Do not wait for a pin before showing server-confirmed incident creation.
- For GPS send browser capture time as `recorded_at` with measured accuracy if available. For manual pins send only explicitly confirmed coordinates and confirmation time. Send an authorized PATCH when a later fix becomes available. Do not move a witness-reported accident as the witness travels. Responder and ambulance position updates retain their existing `location_updated_at` field.
- Keep the map center separate from the incident pin. Hide pins and emergency preview links for null locations. Explain `LOCATION_REQUIRED` and offer location recovery without implying that an assignment or notification occurred. Keep historical LEGACY pins in authorized views and avoid confirmation prompts on resolved incidents. Preserve the published design and demo labels.

## Rollout boundary

Complete and test null-safe readers and authorized location writes before enabling reports with null pins. Review the separate retirement of the temporary `LEGACY` default after old writers are retired. The rollback guard refuses to remove any non-LEGACY source or capture timestamp. Once such rows exist, keep compatible readers available and use a forward correction if necessary. Supabase execution requires separate approval.
