# Shared Supabase cutover plan

The proposed correction keeps `ALLOW_UNKNOWN_INCIDENT_LOCATION=false` and `VITE_INCIDENT_LOCATION_V2=false` during initial release. The frontend always sends GPS or MANUAL provenance and capture time on incident creation and location updates. Both flags still gate reports without coordinates. Historical LEGACY rows stay readable and continue to contribute to analytics. They remain ineligible for new location-dependent assignments until a permitted confirmed update.

The corrected frontend assumes the Phase 6C incident contract. Release it with the compatible API after revision `0002_incident_location` is available. Do not point it at the older, coordinate-only backend.

## Reader and writer inventory

| Surface | Evidence | Cutover disposition |
| --- | --- | --- |
| Local integrated frontend and API | `127.0.0.1:5176` uses the API on `127.0.0.1:8016`. The API runs from the final-integration backend directory on the private Phase 6F database socket. Both running flags are off. | Isolated test readers and writers. Keep off the shared database. |
| Earlier local frontend | The process at `localhost:5173` runs from the published redesign worktree in preview mode. | Preview fixtures only. Retire or clearly label the older tab when accepting the cutover. |
| Other Git worktrees | Core, teammate and preview checkouts remain intact. No additional CrashLink listener was identified in the local process inventory. | Checkouts alone do not establish active use. Ask owners to confirm any background jobs, cached browser builds, or other machines. |
| Shared database sessions | Read-only snapshots found five idle client sessions without open transactions. Three carried the PostgREST, Supavisor and PostgreSQL exporter labels. Two were unlabeled and used `pgbouncer` and `supabase_admin`. No client session used `crashlink_runtime`. The migration ledger remained at `0001_crashlink`. | The observations suggest infrastructure connections. The database operator still needs to confirm the two unlabeled callers and identify any external application readers or writers. A point-in-time snapshot cannot establish who may reconnect during cutover. |
| Hosted deployments | GitHub returned zero repository environments and no deployments. The Pages endpoint returned 404. | External hosts, independent workers, automation, and clients on other machines could not be verified. Obtain the operator inventory, deployed build IDs and a way to pause each application writer before proceeding. |

The cutover regression passed in Chrome with both flags disabled. Both GPS and manual SOS retained their capture timestamps and triggered responder matching and ambulance reservation on disposable migrated PostgreSQL. The backend rejected unavailable-location creation while its flag was off. The populated migration regression preserved historical analytics and verified legacy rollback. Frontend validation passed 44 tests, TypeScript, ESLint, and the production build.

## Execution after separate approval

1. Approve and publish the correction separately. In a migrated staging environment, confirm the exact frontend and API releases, real Auth, role access, and flags-off GPS and MANUAL SOS through invitation and dispatch. Identify all shared readers and writers. Retire older clients or keep them out of the cutover.
2. Pause application writes and drain background matching, advisory work and other integrations. Hold old application traffic during the upgrade. Take a fresh encrypted application backup with the already rehearsed method and record the archive hash, baseline counts, six historical analytics responses, and recoverable key and Auth linkage. Check that the existing provider recovery path is available.
3. In the approved maintenance window, use the private migration-owner configuration for the authorized project. Verify the current revision is exactly `0001_crashlink`, compare the generated SQL to the approved copy, and run the revision-specific upgrade. Any unexpected ledger value, permissions drift, or lock timeout stops the cutover.

```sh
cd /Users/dilipanraj/Desktop/CrashLink/.worktrees/final-integration/backend
PYTHON=/Users/dilipanraj/Desktop/CrashLink/backend/.venv/bin/python
"$PYTHON" -m alembic current
"$PYTHON" -m alembic upgrade 0001_crashlink:0002_incident_location --sql
# Execute the next command only after separate shared-migration approval.
PGOPTIONS='-c lock_timeout=5s -c statement_timeout=60s' \
  "$PYTHON" -m alembic upgrade 0002_incident_location
"$PYTHON" -m alembic current
"$PYTHON" -m scripts.verify_schema
```

4. With writers still paused, set `BACKUP_DIR` to the fresh backup directory and compare the historical baseline. Check revision `0002_incident_location`, 16 application tables, 169 columns, 23 foreign keys, RLS, role permissions, both active-dispatch uniqueness indexes, and historical LEGACY classification.

```sh
PYTHONPATH="$PWD" "$PYTHON" \
  /Users/dilipanraj/Desktop/CrashLink/.worktrees/release-backups/verify_history.py \
  "$BACKUP_DIR/baseline.json"
```

5. Serve the corrected frontend and compatible API with both flags off and simulated notifications. Verify read-only smoke checks for all five roles and stop any stale writer. Reopen confirmed-location writes only after those checks pass. Leave unknown-location writes disabled until a separately approved pilot. Fresh confirmed records persist GPS or MANUAL provenance, so the loss-prevention rule can block rollback from the first confirmed write even while unknown-location submissions are disabled.

## Recovery

Keep writes paused on failure. After an upgrade error, recheck the ledger and the previous schema before restoring traffic. After a successful upgrade, use a forward fix if new location provenance exists. The guarded downgrade can be considered only with separate recovery approval and paused writers, while all location records remain LEGACY and the guard permits it. A refused downgrade leaves the newer schema and records intact. Any backup recovery should use a separate target for reconciliation and account for writes made after the snapshot. Use the previously verified backup rehearsal as evidence. No shared migration or deployment is part of this correction.
