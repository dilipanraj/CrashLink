# Phase 3 advisory integration

## Verification status

One synthetic request to `gemini-3.1-flash-lite` returned HTTP 200 in 1.26 seconds.
The service validated the structured decision and assembled English, Tamil and
Hindi summaries locally. This was a standalone check. The shared FastAPI router
registration and PostgreSQL-backed AI persistence still require integration
verification, including delivery of the post-commit event. Offline tests use
mocked provider responses and an isolated SQLite database.

## Local setup for Dilipan

From `backend/` with the existing database environment

```sh
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/configure_gemini.py
```

Paste the server-only key at the hidden terminal prompt. The utility writes
only GEMINI_API_KEY in the ignored backend environment file. Never pass a key
in a command, screenshot, browser bundle or chat. The optional GEMINI_MODEL
defaults to `gemini-3.1-flash-lite`. GEMINI_TIMEOUT_SECONDS accepts 0.1 through 30
seconds and defaults to 20. The SDK deadline is at least 10 seconds even when
the local cancellation timer is shorter. Process variables take priority. Restart the app
after changing these settings.

After authorizing a live request, run the following from the same directory.
The standalone check defaults to 60 seconds (override with `--timeout 10` through `--timeout 60`). One synthetic request may incur usage charges. The test does not use PostgreSQL.
It exits unsuccessfully for fallback and never prints the response or key.

```sh
.venv/bin/python -m scripts.check_gemini --live
```

For offline tests use

```sh
DATABASE_URL=postgresql://localhost/offline .venv/bin/python -W error -m unittest discover -s tests -v
```

## Backend integration for Fahima

The shared requirements already include the AI dependencies. Apply the shared
Supabase authentication, error normalization and per-user rate limits. Supply a
dependency that returns the verified application user or raises 401 and an async
publisher that filters by incident and role. Example names are placeholders.

```python
from app.routes.ai import create_ai_router
from app.services.ai_service import run_assessment

app.include_router(create_ai_router(get_current_user, publish_incident_event), prefix="/api/v1")
```

If the parent router already supplies `/api/v1`, omit the extra prefix. When
an incident first becomes ACTIVE, commit it and independently schedule this
task once alongside other response work. Pass UUIDs and the async callback.
Never await assessment from SOS or pass a request session to the task.

```python
background_tasks.add_task(run_assessment, incident.id, incident.reported_by, publish_incident_event)
```

The worker rechecks access and state before contacting Gemini and again
under a row lock before writing. It holds no DB session during inference. A
closed incident, revoked access or changed input discards the result. The
assessment and event share one short transaction. A failed write rolls back
both. Notification failure leaves the committed result readable. Log messages
are sanitized. In-process tasks may be lost on worker restart. The explicit
POST is a retry and can append another assessment. Do not auto-trigger from
the UI on each refresh.

Only demo incidents are eligible. All tests and the optional smoke check use
synthetic fixtures. The provider receives only allowlisted incident type,
source and an optional count from 1 to 100 with a fixed instruction. Witness text,
locations, notes, sensors and identifiers stay local. The model selects
advisory urgency and allowlisted capabilities. The service assembles the
reviewed translations locally and validates the full result. Free-form clinical text and unapproved fields cause fallback. This is
deliberately narrower than open-ended translation. No tools, alert changes,
dispatch actions or updates to incident severity are available to the model.

## Client integration for Taniya

Use the [AI contract](API_CONTRACT.md#ai-advisories). Display a demo advisory
label, status, uncertainty and localized summary with English as the default.
COMPLETED means validated provider output. FALLBACK uses UNKNOWN and no
capabilities because the supplied facts cannot establish clinical urgency.
FAILED remains a recognized database status for an unavailable result. Provider
errors produce FALLBACK. A persistence failure cannot reliably store FAILED.
Keep all SOS, map and dispatch controls usable in every state.

The queue acknowledgement is not a result. GET can initially show an older
result or no assessment. Refetch after the filtered event or use bounded
polling with backoff. Do not infer medical clearance from UNKNOWN or an empty
capability list. Only expose controls to the roles in the contract.

## Provider references

- [Google Gemini Flash model](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite)
- [Google structured output guide](https://ai.google.dev/gemini-api/docs/structured-output)
