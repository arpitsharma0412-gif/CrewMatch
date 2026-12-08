# CrewMatch 5.1 — Netlify + Neon PostgreSQL

Full-stack student/faculty collaboration prototype. The existing Emerald & Teal HTML/CSS/JS frontend calls same-origin `/api/*` endpoints implemented in a Netlify Node.js function. The function connects to hosted PostgreSQL through `pg` with a pooled TLS connection. No Render, Python server, SQLite production database, or always-on computer is required.

## Deploy (start here)

See [NETLIFY_DEPLOYMENT.md](NETLIFY_DEPLOYMENT.md) for exact steps. You need a Neon database and a Netlify site deployed from GitHub. **Do not drag and drop the static folder**: that would omit the backend. The schema must be created once using the Neon SQL Editor. The optional demo SQL inserts ten fictional profiles which cannot log in or receive invitations/messages. All other users register with their own credentials.

## Technical details

- `static/`: existing website and client-side rule-based skill matching.
- `netlify/functions/api.mjs`: HTTP API, cookie authentication, input validation and persistent rate limits.
- `backend/service.mjs`: application logic, salted PBKDF2-SHA256 password hashes compatible with the old edition, hashed session tokens, privacy and access controls.
- `backend/db.mjs`: pooled PostgreSQL connections, transactions, mutation serialization.
- `database/schema.sql`: six application tables plus indexes, rate limits and schema marker.
- `database/demo_profiles.sql`: optional fictional profiles; no shared login credentials.
- `backend/help.mjs`: built-in support chatbot; no generative AI or paid AI API in this edition.
- `tools/import.mjs`: optional one-time SQLite migration to a fresh PostgreSQL database.

## Testing

Node.js 22 is required. Run `npm run build` and `npm test`. Tests use Node's SQLite in-memory test adapter to exercise application routes and constraints with compatible SQL syntax. This is not the production database and does not prove PostgreSQL compatibility or live Netlify deployment. The authoring environment could not reach npm or a real PostgreSQL server; `pg` install and deployment have not been verified there.

After `npm install`, create a separate disposable Neon branch or project and run `database/schema.sql` there. Set `DATABASE_URL` to that test database's pooled connection URL and `CREWMATCH_TEST_DATABASE=YES`, then run `npm run test:postgres`. This executes the same integration workflow on actual PostgreSQL. Never use the live production database for the integration test. Delete the temporary test branch when done. `npm run dev` can serve a local preview with the configured PostgreSQL database; bind is loopback only. Use a test database for development, not the live database.

## Limitations

Free tiers have storage, execution and network quotas and may suspend on exhaustion; verify current limits. The database persists across redeploys, not forever regardless of provider terms. Free plan recovery windows may be limited; maintain your own encrypted offsite backups. No email verification, password recovery, push messaging, generative AI, or automated external backups in this edition. College names are self-reported. Data deletion affects the active database, not independent backups. Prototype uses a global advisory lock for mutations and full-state reads; for campus-wide growth add pagination, finer-grained transaction locks, monitoring, verified identities, moderation and a production security audit. Existing local data is not uploaded automatically.
