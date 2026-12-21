# Setup and Configuration

| Field            | Value                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System           | `bootcamp-api` (`apiNodeJS`) — DevCamper REST API                                                                                                                      |
| Document version | 4.0                                                                                                                                                                    |
| Status           | Verified against modular `src/` production codebase                                                                                                                    |
| Owner            | SOURAV ROY                                                                                                                                                             |
| Last updated     | 2026-12-21                                                                                                                                                             |
| Companion docs   | [ARCHITECTURE.md](../ARCHITECTURE.md) · [DEPENDENCIES.md](./DEPENDENCIES.md) · [API_REFERENCE.md](./API_REFERENCE.md) · [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md) |

This guide covers local setup, environment variables, database seeding, Vitest testing, GitHub Actions CI, Vercel deployment, and troubleshooting for `bootcamp-api`.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Local Installation](#2-local-installation)
3. [Environment Variables](#3-environment-variables)
4. [Other Configuration Files](#4-other-configuration-files)
5. [npm Scripts](#5-npm-scripts)
6. [Database Seeding](#6-database-seeding)
7. [Running & Smoke Testing](#7-running--smoke-testing)
8. [Testing (Vitest)](#8-testing)
9. [GitHub Actions CI & Vercel Deployment](#9-deployment-configuration-vercel)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Prerequisites

| Tool                              | Required version                                  | Notes                                                                                                                                                       |
| --------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js**                       | `>=22.18.0`                                       | Matches `engines.node` in `package.json` and `.nvmrc` (`22.18.0`); required by `helmet` 9                                                                   |
| **npm**                           | `>=10.2.4`                                        | Matches `engines.npm` in `package.json`                                                                                                                     |
| **MongoDB**                       | Local `mongod`, Atlas, or `mongodb-memory-server` | Production/dev requires `MONGO_URI`. Vitest falls back to `mongodb-memory-server` automatically when `MONGO_URI_TEST` is unset; CI uses `services: mongo:8` |
| **Geocoder API key** _(optional)_ | LocationIQ (or any `node-geocoder` provider)      | Needed only for live geocoding on bootcamp create/update and `GET /api/v1/bootcamps/radius/:zipcode/:distance`; seeding with `--test` stubs it              |
| **SMTP account** _(optional)_     | Mailtrap or any SMTP relay                        | Needed only for `POST /api/v1/auth/forgotpassword` email delivery                                                                                           |

---

## 2. Local Installation

1. **Clone the repository**

   ```bash
   git clone <repository-url>
   cd apiNodeJS
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Create the root `.env` file**

   ```bash
   # macOS / Linux / Git Bash
   cp .env.example .env

   # PowerShell
   Copy-Item .env.example .env
   ```

   > **Important:**
   >
   > - `src/config/env.js` (loaded by `src/app.js`) and `scripts/seeder.js` load **`.env` in the repository root** via `dotenv.config({ quiet: true })` (no dotenv v18 banner).
   > - **Never commit `.env`.** It is listed in `.gitignore`.
   > - `.env.example` holds only safe `<...>` placeholder values and is ready to commit as a template.

4. **Upload directory (`public/uploads`)**

   `public/` is gitignored, and `controllers/bootcampsController.js` now creates `FILE_UPLOAD_PATH` (default `./public/uploads`) automatically with `fs.promises.mkdir(..., { recursive: true })` on upload. You do not need to create it manually for local development. (On serverless platforms like Vercel, local disk remains ephemeral — use object storage for persistent production uploads.)

5. **Select Node.js `22.18.0+`** (if using `nvm`, run `nvm use` to pick up `.nvmrc`). Edit `.env` with your local values (§3), then optionally seed fixture data (§6) and start the server (§7).

---

## 3. Environment Variables

### 3.1 Example `.env` template

```env
NODE_ENV=development
PORT=4444

# Database
MONGO_URI=mongodb://127.0.0.1:27017/bnodeapi
MONGO_URI_TEST=mongodb://127.0.0.1:27017/bnodeapi_test
# Optional: force connect-mongo session store during tests
# TEST_USE_MONGO_STORE=true

# CORS & Reset URLs
CORS_ORIGIN=http://localhost:3000
APP_URL=http://localhost:4444

# Geocoder (node-geocoder provider)
GEOCODER_PROVIDER=locationiq
GEOCODER_API_KEY=<your_geocoder_api_key>

# File uploads
FILE_UPLOAD_PATH=./public/uploads
MAX_FILE_UPLOAD=1000000

# Authentication & cookies
JWT_SECRET=<replace_with_32+_random_bytes>
JWT_EXPIRE=30d
JWT_COOKIE_EXPIRE=30

# Session & CSRF state
SESSION_SECRET=<replace_with_32+_random_bytes>

# Outbound email (SMTP)
SMTP_HOST=sandbox.smtp.mailtrap.io
SMTP_PORT=2525
SMTP_EMAIL=<your_smtp_username>
SMTP_PASSWORD=<your_smtp_password>
FROM_EMAIL=noreply@example.com
FROM_NAME=DevCamper
```

Generate strong random secrets locally with Node:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3.2 Variable reference

| Variable               | Required in prod           | Default / fallback in code                                                                               | Purpose                                                                                                                                                                                                                                                         |
| ---------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`             | Recommended (`production`) | _(unset)_                                                                                                | Gates `morgan`, `lusca.csrf()`, DB auto-connect, `MongoStore`, cookie `secure`, and secret enforcement (see §3.3)                                                                                                                                               |
| `PORT`                 | No                         | `5000` (`README.md` / `.env.example` use `4444`)                                                         | HTTP port for `app.listen` when started via `node index.js`                                                                                                                                                                                                     |
| `MONGO_URI`            | **Yes**                    | None (throws in prod)                                                                                    | Primary MongoDB URI for dev/prod and `connect-mongo` sessions                                                                                                                                                                                                   |
| `MONGO_URI_TEST`       | No                         | `mongodb://127.0.0.1:27017/bnodeapi_test` (in `db/db.js`); `MongoMemoryServer` (in `vitest` globalSetup) | MongoDB URI used when `NODE_ENV=test` or when running `seeder.js` with `--test` / `-t`. In Vitest, leave unset to use `mongodb-memory-server` automatically                                                                                                     |
| `TEST_USE_MONGO_STORE` | No                         | `false`                                                                                                  | When `"true"`, enables `connect-mongo` session storage even in `NODE_ENV=test` (requires `MONGO_URI`)                                                                                                                                                           |
| `CORS_ORIGIN`          | Recommended                | `[]`                                                                                                     | Comma-separated allowlist of permitted browser origins (`credentials: true`). Requests with no `Origin` header (curl, server-to-server, Supertest) are allowed. When unset, dev/test allows all origins while `production` denies cross-origin browser requests |
| `APP_URL`              | Optional                   | Falls back to `config/config.json` `hostname`                                                            | Full base URL (e.g. `https://bootcamps.vercel.app`) used to build password-reset links in `authController.forgotPassword`. If unset, the controller strips any leading `http(s)://` and trailing `/` from `config.hostname` and prepends `${req.protocol}://`   |
| `GEOCODER_PROVIDER`    | Feature-dependent          | None                                                                                                     | Passed directly to `node-geocoder` (e.g., `locationiq`, `mapquest`)                                                                                                                                                                                             |
| `GEOCODER_API_KEY`     | Feature-dependent          | None                                                                                                     | Provider API key for geocoding                                                                                                                                                                                                                                  |
| `FILE_UPLOAD_PATH`     | Feature-dependent          | `./public/uploads`                                                                                       | Target directory for `PUT /api/v1/bootcamps/:id/photo` (auto-created with `recursive: true`)                                                                                                                                                                    |
| `MAX_FILE_UPLOAD`      | Feature-dependent          | `1_000_000` (1 MB)                                                                                       | Max upload size in bytes enforced by both `express-fileupload` (`413`) and `bootcampPhotoUpload` (`400`)                                                                                                                                                        |
| `JWT_SECRET`           | **Yes** (>= 32 chars)      | Dev/test placeholder string                                                                              | Signing/verifying key for `jose` HS256 JWTs; `production` throws on boot if missing or shorter than 32 chars                                                                                                                                                    |
| `JWT_EXPIRE`           | No                         | `"30d"` (non-prod fallback)                                                                              | Access token lifetime (e.g. `30d`, `1h`)                                                                                                                                                                                                                        |
| `JWT_COOKIE_EXPIRE`    | No                         | `"30"`                                                                                                   | Auth cookie lifetime in **days**                                                                                                                                                                                                                                |
| `SESSION_SECRET`       | **Yes** (>= 32 chars)      | Dev/test placeholder string                                                                              | Signs session cookies and encrypts `connect-mongo` session payloads; `production` throws on boot if missing or shorter than 32 chars                                                                                                                            |
| `SMTP_HOST`            | Feature-dependent          | None                                                                                                     | SMTP server hostname for Nodemailer                                                                                                                                                                                                                             |
| `SMTP_PORT`            | Feature-dependent          | None                                                                                                     | SMTP server port (e.g. `2525`, `587`, `465`)                                                                                                                                                                                                                    |
| `SMTP_EMAIL`           | Feature-dependent          | None                                                                                                     | SMTP auth username                                                                                                                                                                                                                                              |
| `SMTP_PASSWORD`        | Feature-dependent          | None                                                                                                     | SMTP auth password                                                                                                                                                                                                                                              |
| `FROM_EMAIL`           | Feature-dependent          | None                                                                                                     | Sender email address used in `From:`                                                                                                                                                                                                                            |
| `FROM_NAME`            | Feature-dependent          | None                                                                                                     | Sender display name used in `From:`                                                                                                                                                                                                                             |

### 3.3 `NODE_ENV` behavior matrix

| Behavior                                                  | `development`                        | `test`                                             | `production`                                               |
| --------------------------------------------------------- | ------------------------------------ | -------------------------------------------------- | ---------------------------------------------------------- |
| Auto-connect MongoDB in `index.js`                        | Yes (`MONGO_URI`, cached)            | **No** (suites connect themselves)                 | Yes (`MONGO_URI`, cached + `requireDb` on `/api/v1/*`)     |
| Missing/short `MONGO_URI`, `JWT_SECRET`, `SESSION_SECRET` | Fallback placeholders (JWT/session)  | Fallback placeholders (JWT/session)                | **Throws on boot** (`>=32` chars required for secrets)     |
| `requestLogger` (structured JSON)                         | Enabled                              | **Skipped**                                        | Enabled                                                    |
| `morgan("short")` access log                              | Enabled                              | Disabled                                           | Disabled                                                   |
| `CORS_ORIGIN` unset                                       | Allows all origins                   | Allows all origins                                 | Denies cross-origin browser requests (no-`Origin` allowed) |
| `lusca.csrf()` protection                                 | **Disabled**                         | **Enabled**                                        | **Enabled**                                                |
| Session store                                             | `MongoStore` (if `MONGO_URI` is set) | `MemoryStore` (unless `TEST_USE_MONGO_STORE=true`) | `MongoStore`                                               |
| Auth & session cookie `secure` flag                       | `false`                              | `false`                                            | `true` (HTTPS required)                                    |

> **Gotcha:** Keep `NODE_ENV=development` in `.env` during local work. Setting `NODE_ENV=test` in `.env` makes `index.js` skip `connectDB()` and redirects `seeder.js` to `MONGO_URI_TEST`.

---

## 4. Other Configuration Files

| File                              | Purpose                                                                    | Notes                                                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `config/config.json`              | `{ "hostname": "bootcamps.vercel.app" }`                                   | Bare hostname used by `controllers/authController.js` as fallback for password-reset links when `APP_URL` is unset          |
| `.nvmrc`                          | `22.18.0`                                                                  | Pins local/CI Node.js version to satisfy `engines.node` (`>=22.18.0`)                                                       |
| `vitest.config.mjs`               | `environment: "node"`, `globals: true`, `fileParallelism: false`           | Runs `tests/**/*.test.js` and `utils/csrf/**/*.test.js` with `tests/globalSetup.mjs` (`testTimeout`/`hookTimeout`: `30000`) |
| `.github/workflows/ci.yml`        | GitHub Actions workflow                                                    | Runs on `push`/`pull_request` to `main`, `SOURAV`, `v2` across Node `22.x`/`24.x` with `services: mongo:8`                  |
| `.prettierrc` / `.prettierignore` | Prettier formatting defaults                                               | Run via `npm run format`                                                                                                    |
| `vercel.json`                     | `$schema`, `version: 2`, `rewrites` → `/index.js`                          | Modern Vercel config; selects Node `22.x` via `engines.node` (use **Express** Framework Preset in Vercel)                   |
| `.gitignore`                      | Ignores `.env`, `.env.test`, `public/`, `*.log`, `.idea/`, `node_modules/` | `.env.example` is scrubbed to safe placeholders                                                                             |

`jest.config.js` and `babel.config.json` were removed during the migration to Vitest 5.

---

## 5. npm Scripts

| Command                     | Underlying command                     | What it does                                                     |
| --------------------------- | -------------------------------------- | ---------------------------------------------------------------- |
| `npm run dev`               | `node --watch --inspect src/server.js` | Starts the API with auto-reload and Node inspector               |
| `npm start`                 | `node src/server.js`                   | Starts the API directly with graceful shutdown handlers          |
| `npm test`                  | `vitest run`                           | Runs the full Vitest + Supertest suite (`NODE_ENV=test`)         |
| `npm run test:watch`        | `vitest`                               | Runs Vitest in interactive watch mode                            |
| `npm run format`            | `prettier --write .`                   | Formats repository files with Prettier                           |
| `npm run seed`              | `node scripts/seeder.js -i`            | Imports `_data/*.json` into `MONGO_URI`                          |
| `npm run seed:destroy`      | `node scripts/seeder.js -d`            | Deletes all documents from the 4 collections in `MONGO_URI`      |
| `npm run seed:test`         | `node scripts/seeder.js -i --test`     | Imports `_data/*.json` into `MONGO_URI_TEST` (geocoder stubbed)  |
| `npm run seed:test:destroy` | `node scripts/seeder.js -d --test`     | Deletes all documents from the 4 collections in `MONGO_URI_TEST` |

---

## 6. Database Seeding

`scripts/seeder.js` reads `_data/users.json`, `_data/bootcamps.json`, `_data/courses.json`, and `_data/reviews.json`, importing them sequentially in dependency order (`users` → `bootcamps` → `courses` → `reviews`) with `{ aggregateErrors: true }`. If a batch fails, dependent batches are skipped and the script exits with code `1`.

```bash
# Default database (MONGO_URI)
npm run seed
npm run seed:destroy

# Test database (MONGO_URI_TEST; stubs geocoder.geocode so no external API calls are made)
npm run seed:test
npm run seed:test:destroy
```

Equivalent direct flags: `node scripts/seeder.js -i|-d [--test|-t]`.

- **Re-seeding:** importing into an already-seeded database fails with duplicate `_id` errors. Run `npm run seed:destroy` (or `seed:test:destroy`) first.
- **Deletion:** `deleteData()` runs `deleteMany()` concurrently on all 4 collections via `Promise.all`.
- **Legacy file:** ignore `_data/seed.js` — it is an unused Faker script with deprecated Mongoose 5 options and a placeholder URI.

---

## 7. Running & Smoke Testing

Start the development server:

```bash
npm run dev
```

On a healthy boot you should see MongoDB connect and the server listen on `PORT` (`4444` from `.env`, or `5000` if unset).

### Quick smoke checks

```bash
# Home page & Health check
curl http://localhost:4444/
curl http://localhost:4444/health

# Interactive Swagger UI (open in browser)
# http://localhost:4444/docs

# Public list endpoint
curl http://localhost:4444/api/v1/bootcamps

# Register (development mode — CSRF disabled)
curl -X POST http://localhost:4444/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Dev User","email":"dev@example.com","password":"Passw0rd!"}'

# Verify geocoder credentials independently
node scripts/test_geocoder.js
```

### Sending mutating requests when CSRF is enabled (`NODE_ENV !== "development"`)

`lusca.csrf()` requires **both** the session cookie and the matching `x-csrf-token` header:

```bash
# 1. Fetch token and store session cookie
CSRF=$(curl -s -c /tmp/cookies.txt http://localhost:4444/api/v1/auth/csrf-token \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.csrfToken);")

# 2. Send cookie + header on POST / PUT / DELETE
curl -X POST http://localhost:4444/api/v1/auth/login \
  -b /tmp/cookies.txt \
  -H "Content-Type: application/json" \
  -H "x-csrf-token: $CSRF" \
  -d '{"email":"dev@example.com","password":"Passw0rd!"}'
```

---

## 8. Testing

No manual database setup is required locally — `tests/globalSetup.mjs` automatically starts an ephemeral `mongodb-memory-server` (`12.1.0`) instance when `MONGO_URI_TEST` is unset. If you supply `MONGO_URI_TEST` explicitly (as GitHub Actions does with `services: mongo:8`), Vitest uses that database directly.

```bash
# Full suite (74 files in tests/unit/ + 8 files in tests/integration/ = 82 files / 273 tests)
npm test

# Watch mode
npm run test:watch

# Single file
npx vitest run tests/integration/auth.test.js
```

- Vitest runs with `NODE_ENV=test`, so CSRF is **on**, `requestLogger` is silenced, and `src/app.js` skips eager `connectDB()`; integration suites connect via `MONGO_URI_TEST`.
- `tests/helpers/cjsMock.js` handles deterministic `require.cache` mocking for CommonJS modules under Vitest 5.
- Current baseline: **82/82 test files, 273/273 tests passing** (`26.16s`).
- Under Vitest, `mongoose@9.13.6` (`mongodb@7.9.1`) connects directly to local `mongod 9.0.8` without the old Jest VM handshake error. See [DEPENDENCIES.md §7](./DEPENDENCIES.md#7-test-database--jest--vitest-migration).

---

## 9. Deployment Configuration (Vercel)

### 9.1 GitHub Actions CI (`.github/workflows/ci.yml`)

- **Triggers:** `push` and `pull_request` to `main`, `SOURAV`, and `v2`.
- **Matrix:** Node.js `22.x` and `24.x` with `services: mongo:8` (healthchecked via `mongosh`).
- **Environment:** `NODE_ENV=test`, `MONGO_URI_TEST=mongodb://127.0.0.1:27017/bnodeapi_test`, placeholder 32+ char `JWT_SECRET`/`SESSION_SECRET`, `MONGOMS_DISABLE_POSTINSTALL=1` (skips downloading the in-memory binary in CI).
- **Steps:** `npm ci` → `npx prettier --check index.js src/ scripts/ tests/` → `npm audit --omit=dev --audit-level=high` → `npm test`.
- **Deploy job:** runs on pushes to `main` after `test` passes. Uses `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` secrets; skips cleanly if they are not configured.

### 9.2 Step-by-step Vercel Deployment Checklist

`vercel.json` uses explicit v2 `builds` (`@vercel/node` targeting `./index.js` with `"includeFiles": "src/web/home/**"`) and `routes` routing `/(.*)` to `/`. Root `index.js` re-exports `src/app.js` (keeping `src/server.js` separate behind `require.main === module`), and `src/infrastructure/db/mongoose.js` caches the Mongoose connection across warm invocations, with `requireDb` mounted on `/api/v1/*` (skipping `/health`, `/ready`, `/`, `/docs-assets/*`, `/api/v1/auth/csrf-token`, and 404s).

1. **Framework Preset:** set the Vercel project Framework Preset to **`Express`** (or add explicit legacy `builds` back only if forced to `Other`).
2. **Node.js Runtime:** confirm Vercel selects **Node.js 22.x** (reads `engines.node: ">=22.18.0"` from `package.json`).
3. **Required Environment Variables:** set in Vercel Project Settings (Production):
   - `NODE_ENV=production`
   - `MONGO_URI` (MongoDB Atlas replica set connection string; allow Vercel egress IPs)
   - `JWT_SECRET` (random string, **>= 32 characters**)
   - `SESSION_SECRET` (random string, **>= 32 characters**)
4. **Recommended & Feature Environment Variables:**
   - `CORS_ORIGIN` (comma-separated frontend origins; unset blocks cross-origin browser requests in production)
   - `APP_URL` (e.g. `https://bootcamps.vercel.app`, used for password-reset emails)
   - `JWT_EXPIRE=30d`, `JWT_COOKIE_EXPIRE=30`, `MAX_FILE_UPLOAD=1000000`
   - `GEOCODER_PROVIDER`, `GEOCODER_API_KEY`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASSWORD`, `FROM_EMAIL`, `FROM_NAME`
5. **HTTPS Only:** production auth and session cookies set `secure: true`.
6. **File Uploads Caveat:** local disk (`./public/uploads`) is ephemeral across serverless cold starts and redeploys. Migrate photo uploads to S3-compatible object storage before relying on persistent user uploads in production.
7. **Post-Deploy Smoke Check:** verify `GET /health` returns `200 { "success": true, "status": "ok", "db": "connected" }`, `GET /docs/` renders Swagger UI, and an unknown path returns JSON `404 { "success": false, "error": "Route not found" }`.

---

## 10. Troubleshooting

| Symptom                                                                                                          | Cause                                                                                                       | Fix                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `CRITICAL SECURITY ERROR: Missing required production environment variables` or `must be at least 32 characters` | Missing `MONGO_URI`, `JWT_SECRET`, or `SESSION_SECRET`, or secret length `< 32` while `NODE_ENV=production` | Set all three variables with secrets >= 32 characters                                                 |
| Server starts without connecting to MongoDB                                                                      | `NODE_ENV=test` is set in `.env`                                                                            | Change `NODE_ENV=development` in `.env`                                                               |
| `seeder.js` exits `1` with `No MongoDB URI found` or duplicate `_id`                                             | Missing `MONGO_URI`/`MONGO_URI_TEST`, or collections already populated                                      | Set the URI, or run `npm run seed:destroy` / `npm run seed:test:destroy` first                        |
| Photo upload returns `400` on `.svg` or `413` on large file                                                      | `image/svg+xml` is blocked (XSS vector) and `express-fileupload` aborts above `MAX_FILE_UPLOAD`             | Upload `.jpg`, `.jpeg`, `.png`, `.gif`, or `.webp` within `MAX_FILE_UPLOAD` (default `1000000` bytes) |
| Browser receives CORS error in production                                                                        | `CORS_ORIGIN` is unset or does not include the frontend origin                                              | Set `CORS_ORIGIN=https://your-frontend.example` (comma-separated for multiple)                        |
| `POST`/`PUT`/`DELETE` returns `403` CSRF error                                                                   | `NODE_ENV` is `production` or `test` (`lusca.csrf()` active) and token/cookie is missing                    | Fetch `GET /api/v1/auth/csrf-token`, send session cookie + `x-csrf-token` header (§7)                 |
| `Geocode returned no result` or timeout                                                                          | Missing/invalid `GEOCODER_API_KEY`, wrong `GEOCODER_PROVIDER`, or provider rate limit                       | Run `node scripts/test_geocoder.js` to inspect provider response                                      |
| Vitest fails to download `mongodb-memory-server` binary in offline env                                           | `MONGO_URI_TEST` is unset so `globalSetup.mjs` tries to start `MongoMemoryServer`                           | Set `MONGO_URI_TEST=mongodb://127.0.0.1:27017/bnodeapi_test` pointing to a running local `mongod`     |
| `mongoose` deprecation warning on `validateSync()` in test output                                                | Mongoose 9 deprecation warning in model validation tests                                                    | Non-blocking; tests pass cleanly                                                                      |
