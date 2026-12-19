# CrashLink V3 demonstration seed

Run from `backend/` using the project's virtual environment. The target is the
authorized development Session pooler, using only the restricted runtime login.
The script checks the configured project, development environment, demo flag,
mock SMS flag and database identity. Keep the application on revision
`0001_crashlink` for this dataset.

## Read-only preview

```sh
.venv/bin/python -m app.utils.seed_demo --dry-run
.venv/bin/python -W error -m unittest discover -s tests -v
```

The preview reads the application tables in a read-only transaction. It uses
placeholder UUIDs for Auth identities and makes no Auth calls. The preview does
not verify the admin secret or the availability of the proposed email addresses
in Auth. Application profile IDs are checked against actual Auth IDs on apply.

## Dataset

The generator uses a fixed UTC baseline, seed 20261220 and versioned UUIDs.
Historical examples cover September 1 through December 9, 2026. All 150
fictional accidents are resolved with completed dispatches and seven timeline
entries each. They are labelled with both demo and synthetic flags. The
illustrative locality distribution and severity scores have no statistical or
medical significance. Demo resources have no fabricated fresh GPS. Responders
and drivers must update availability and location for live matching. Hospital
staff should refresh historical capacity before a live exercise.

## Auth provisioning after explicit approval

Use a private terminal on the team lead's computer. In the authorized Supabase
project, open Settings → API Keys and create a dedicated server-side secret key
for this operation. Do not use a publishable key or expose a secret to the
frontend. Keep the key in a password manager. Never put it in a shell command,
chat, source file, or shared application environment.

Only after approving the preview, run
`.venv/bin/python -m app.utils.seed_demo --apply`. Enter the secret key at the
hidden prompt. The program calls the project Auth admin API over HTTPS. It
creates confirmed demo accounts using reserved example.com addresses without
sending invitations. Only existing identities with the matching server-side
seed marker are eligible for reuse. Roles are assigned in the application
profiles. The script generates a unique random password for each new account
and stores credentials in the local owner-only, Git-ignored
`backend/.env.seed-passwords` file. Protect this plaintext file and move the
credentials into a secure password manager after successful provisioning.
Revoke the dedicated API key when finished.

Application inserts share one transaction and never overwrite existing rows.
Auth API calls cannot participate in that transaction. If interrupted, preserve
the password file, investigate the error and rerun only after review. The
script can resume from marked accounts and rejects unmarked email collisions.
A rerun leaves existing credentials unchanged. There is no automatic account
deletion or password reset. Do not use the empty-database integrity utility
after seeding.
