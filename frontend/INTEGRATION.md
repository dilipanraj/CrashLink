# CrashLink frontend handoff

Use Node 24 and npm ci in frontend. Run npm run dev from this worktree. Set the public settings in a Git-ignored .env.local using .env.example as a template. VITE_SUPABASE_ANON_KEY accepts the project's public browser key only. Anything under VITE_ can be read by a visitor. Never supply a service role, secret key, Gemini key or database URL. Set VITE_DEMO_MODE=true and VITE_UI_PREVIEW=false for integration. Development-only preview uses fictional accounts and separate screens. Production builds exclude that entry point.

## Shared app checks

- Register the profile, contacts, incident, responder, ambulance, hospital, AI and analytics routers under /api/v1. Verify the Supabase access token, active profile, role and ownership for every request. Permit the frontend origin through CORS, including Authorization, Content-Type and Idempotency-Key. Use HTTPS and WSS outside localhost.
- Confirm device list and registration via GET and POST /devices. This adapter is provisional. No removal route is assumed. Contacts use the approved CRUD routes. Device and contact ownership must come from the token.
- Return incident lists as items, total, limit and offset. Include dispatch_id in authorized incident detail or timeline metadata for tracking. Return incident_code, id, status and demo_mode on creation. Simulations submit after the local countdown. A POSSIBLE_CRASH response then triggers confirm. Preserve idempotency_key across uncertain retries. Never share real patient information.
- Confirm the responder invitation and hospital prealert shapes in src/services/api/types.ts. Only send approximate_area before acceptance and safety confirmation. After authorization provide incident_location to the assigned responder. Include the availability snapshot on hospitals/me. Keep private data out of general lists.
- The socket sends an auth frame with access_token, expects type authenticated, and uses ping every 25 seconds. Respond with pong. Scope subscriptions on the server by authenticated user, incident and current assignment. No client room membership is trusted. The client reconciles through REST on authentication, events and reconnect, with 20-second polling as backup.
- Test one browser session per demo role. Check revoked access, expired login, denied GPS, simulated cancellation, staff arrival before completion, no available driver, and analytics filters. Keep map pins fictional for the demo. Leaflet uses online OpenStreetMap tiles. The heatmap summarizes observed counts and cannot forecast road safety.

Run npm run typecheck, npm run lint, npm test and npm run build. Vitest uses synthetic responses. A passing build alone cannot establish live integration.
