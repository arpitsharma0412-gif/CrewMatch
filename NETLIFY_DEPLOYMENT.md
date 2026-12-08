# CrewMatch v5.1 — Free-tier deployment guide

## 1. Create Neon PostgreSQL

1. Visit https://console.neon.tech/ and create an account on the free plan. Review its current quotas at https://neon.com/pricing. Do not enter payment details unless you intentionally choose a paid plan.
2. Create a project named `CrewMatch`. Use the default PostgreSQL database (often `neondb`) or create a dedicated database. Choose a region near your audience if offered.
3. Open **SQL Editor**. Select the new project's main branch and database. Open `database/schema.sql` from this ZIP, copy its complete contents into the SQL Editor, and Run. It creates all required tables and indexes; it is safe to rerun on a compatible database.
4. Optional: run `database/demo_profiles.sql` the same way to populate ten read-only fictional profiles. **Skip this step if importing your existing SQLite data.** Demo profiles do not log in or respond.
5. Click **Connect**, select the correct branch, database and role, turn on **Connection pooling**, and copy the full PostgreSQL connection string (usually contains `-pooler` and `sslmode=require`). Keep it private. The server uses TLS with full certificate verification. Do not paste this into app.js, a GitHub repository, a chat, or the SQL Editor.

## 2. Upload the full project to GitHub

1. Extract the ZIP and open the `CrewMatch` folder. Create a new repository at https://github.com/new (private recommended).
2. Upload the contents of that folder, not a nested folder called CrewMatch. The repository root must contain `package.json`, `netlify.toml`, `static/`, `backend/`, `database/`, and `netlify/functions/api.mjs`.
3. Include the hidden `.gitignore` if possible. Never upload connection strings, `.env` files, old SQLite databases, backup files or node_modules.

## 3. Deploy Netlify

1. Go to https://app.netlify.com/ and choose **Add new project → Import an existing project** (wording may vary).
2. Connect GitHub and select the new CrewMatch repository. Use branch `main` (or your actual branch), base directory blank, build command `npm run build`, publish directory `static`, functions directory `netlify/functions`. `netlify.toml` includes these settings and Node.js 22. Netlify installs the package dependency `pg` from package.json during the build. Do not use manual drag-and-drop static hosting.
3. Before deploying, add an environment variable named **DATABASE_URL** with the full pooled Neon connection string. If already deployed, open **Project configuration → Environment variables**, add it, then redeploy. Scope must include **Functions** (or all scopes), and the production deploy context must have the value. Do not expose it to the browser. If using preview deploys, use a separate test database or omit the variable there.
4. Deploy. Read the build log and confirm the `api` function was bundled. Open the assigned `.netlify.app` URL. You may change the site's name if available.
5. You do NOT need Render, a gateway secret, `CREWMATCH_API_URL`, a persistent disk, a Python process or an Ollama installation. Cancel any unfinished Render deployment. If you previously created a paid service, delete it separately only after verifying it holds no needed data.

## 4. Verify before sharing

- Visit `https://YOUR-SITE.netlify.app/api/health`. Expected JSON: `{"ok":true,"service":"CrewMatch","database":"PostgreSQL","schema":"5.1"}`.
- Register a new student account. Registration intentionally requires a separate login.
- Open a second private browser window or another device and register a different account. Edit both profiles with different skills and colleges.
- Create a recruiting project, send an invitation, accept it in the second account, send a private message, refresh, and verify the message appears.
- Sign out and back in; verify records remain. Redeploy the same site and verify data still exists.
- If schema is missing, run the schema in the correct Neon database. If health returns 503, check DATABASE_URL, Neon availability/quotas, and Netlify function logs. If health returns HTML/404, check build log, repository layout and function routing. If a build fails installing pg, retry and inspect package installation logs. Do not publish a database password in screenshots.

## 5. Optional old SQLite import (only if needed)

If you already have real data in a v4.9/v5.0 SQLite database, keep the original backed up. Stop the old server, take a proper SQLite backup using its storage backup command, and use the backup file as the source. Create schema in a NEW Neon database, do NOT run demo seed, and ensure no users have registered. Install Node.js 22, open this project in VS Code terminal, and run `npm install`. Set DATABASE_URL to your new database connection privately in your terminal (prefer direct connection for migration). On PowerShell:

```powershell
$env:DATABASE_URL = Read-Host 'Paste private Neon connection URL'
npm run import:sqlite -- 'C:\path\to\skillsync.db' --confirm-empty-target
Remove-Item Env:DATABASE_URL
```

The migration imports compatible users, password hashes, projects, team memberships, invitations and messages in a transaction. It does not import sessions or OAuth data; old demo logins are disabled. Social-only real accounts require setting passwords in their previous edition before import. Older schemas without the v4.9 columns need to be upgraded in the old app first. The importer requires an empty target and refuses to overwrite existing records. It has not been run against actual PostgreSQL in the authoring environment: test with a disposable Neon database first, compare counts and sign-in, then migrate a verified copy. Treat backups as sensitive.

## 6. Long-term backup and costs

Both Netlify and Neon have free tiers with usage and storage limits. Check https://www.netlify.com/pricing/ and https://neon.com/pricing before deployment. Within their free limits, this architecture does not require paid Render compute or disk. No guarantee of unlimited free service, uptime, or retention is implied. Cold starts and quota pauses can affect availability.

Neon stores data separately from your website deployment. Its recovery window depends on plan. For independent long-term backups, use PostgreSQL `pg_dump` with a private direct (non-pooled) connection string, ideally weekly and before schema changes, and store encrypted backups away from your laptop. Restore into a separate test database with `pg_restore` and validate before changing the production connection. The app does NOT claim to run scheduled cloud backups. Do not use the old SQLite backup tools for Neon.

## 7. Optional local preview or actual PostgreSQL test

Install Node.js 22; run `npm install`. Set DATABASE_URL to a disposable test database where schema.sql was applied. `npm run dev` opens a loopback HTTP preview at http://localhost:8000. For PostgreSQL integration tests, set `$env:CREWMATCH_TEST_DATABASE='YES'` and run `npm run test:postgres`. Use only a disposable test branch; test creates and deletes records. `npm test` runs the six local adapter test groups without needing a database or package install. `npm run build` checks JS syntax. Production HTTPS cookies are mandatory; the local runner disables Secure only for loopback preview.
