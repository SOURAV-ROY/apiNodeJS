# Setup and Configuration

| Field | Value |
| --- | --- |
| System | `bootcamp-api` (`apiNodeJS`) — DevCamper REST API |
| Document version | 2.0 |
| Status | Verified against current codebase |
| Owner | SOURAV ROY |
| Last updated | 2026-12-20 |
| Companion docs | [ARCHITECTURE.md](../ARCHITECTURE.md) · [DEPENDENCIES.md](./DEPENDENCIES.md) · [API_REFERENCE.md](./API_REFERENCE.md) · [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md) |

This guide covers local setup, environment variables, database seeding, testing, deployment configuration, and common troubleshooting issues for `bootcamp-api`.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Local Installation](#2-local-installation)
3. [Environment Variables](#3-environment-variables)
4. [Other Configuration Files](#4-other-configuration-files)
5. [npm Scripts](#5-npm-scripts)
6. [Database Seeding](#6-database-seeding)
7. [Running & Smoke Testing](#7-running--smoke-testing)
8. [Testing](#8-testing)
9. [Deployment Configuration (Vercel)](#9-deployment-configuration-vercel)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Prerequisites

| Tool | Required version | Notes |
| --- | --- | --- |
| **Node.js** | `>=20.15.0` | Current `engines.node` in `package.json`. Moving to `helmet` 9 / Babel 8 (planned in [DEPENDENCIES.md §5](./DEPENDENCIES.md#5-nodejs-requirement)) requires `>=22.18.0` |
| **npm** | `>=10.2.4` | Matches `engines.npm` in `package.json` |
| **MongoDB** | Local `mongod` or Atlas | Needs a separate test database (`MONGO_URI_TEST`). A replica set (Atlas or local `--replSet`) will be required for future lifecycle transactions |
| **Geocoder API key** *(optional)* | LocationIQ (or any `node-geocoder` provider) | Needed only for live geocoding on bootcamp creation and `GET /api/v1/bootcamps/radius/:zipcode/:distance`; seeding with `--test` stubs it |
| **SMTP account** *(optional)* | Mailtrap or any SMTP relay | Needed only for `POST /api/v1/auth/forgotpassword` email delivery |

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
   > - `index.js`, `seeder.js`, and `scripts/test_geocoder.js` all load **`.env` in the repository root** (`dotenv.config()`). The legacy `config/config.env` path is commented out in `index.js`.
   > - **Never commit `.env`.** It is already listed in `.gitignore`.
   > - **Check `.env.example` before committing:** it is currently untracked and **not** in `.gitignore` — make sure it contains only placeholder values (no live API keys or secrets).

4. **Create the photo upload directory**

   `public/` is gitignored and neither `index.js` nor `controllers/bootcampsController.js` creates `./public/uploads` automatically. On a fresh checkout, bootcamp photo uploads fail with `ENOENT` (`500 "Problem With File Upload"`) unless the directory exists:

   ```bash
   # macOS / Linux / Git Bash
   mkdir -p public/uploads

   # PowerShell
   New-Item -ItemType Directory -Force -Path public/uploads
   ```

5. **Edit `.env` with your local values** (see §3 below), then optionally seed fixture data (§6) and start the server (§7).

---

## 3. Environment Variables

### 3.1 Example `.env` template

```env
NODE_ENV=development
PORT=4444

# Database
MONGO_URI=mongodb://127.0.0.1:27017/bnodeapi
MONGO_URI_TEST=mongodb://127.0.0.1:27017/bnodeapi_test
# Optional: force connect-mongo session store during Jest runs
# TEST_USE_MONGO_STORE=true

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

| Variable | Required in prod | Default / fallback in code | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Recommended (`production`) | *(unset)* | Gates `morgan`, `lusca.csrf()`, DB auto-connect, `MongoStore`, cookie `secure`, and secret enforcement (see §3.3) |
| `PORT` | No | `5000` (`README.md` / `.env.example` use `4444`) | HTTP port for `app.listen` when started via `node index.js` |
| `MONGO_URI` | **Yes** | None (throws in prod) | Primary MongoDB URI for dev/prod and `connect-mongo` sessions |
| `MONGO_URI_TEST` | No | `mongodb://127.0.0.1:27017/bnodeapi_test` | MongoDB URI used when `NODE_ENV=test` or when running `seeder.js` with `--test` / `-t` |
| `TEST_USE_MONGO_STORE` | No | `false` | When `"true"`, enables `connect-mongo` session storage even in `NODE_ENV=test` (requires `MONGO_URI`) |
| `GEOCODER_PROVIDER` | Feature-dependent | None | Passed directly to `node-geocoder` (e.g., `locationiq`, `mapquest`) |
| `GEOCODER_API_KEY` | Feature-dependent | None | Provider API key for geocoding |
| `FILE_UPLOAD_PATH` | Feature-dependent | `./public/uploads` | Target directory for `PUT /api/v1/bootcamps/:id/photo` |
| `MAX_FILE_UPLOAD` | Feature-dependent | None (`file.size > undefined` is always `false` — **always set this**) | Max upload size in bytes (e.g. `1000000` = 1 MB) |
| `JWT_SECRET` | **Yes** | Dev/test placeholder string | Signing/verifying key for JWTs (use ≥32 random bytes for HS256) |
| `JWT_EXPIRE` | No | `"30d"` (non-prod fallback) | Access token lifetime (e.g. `30d`, `1h`) |
| `JWT_COOKIE_EXPIRE` | No | `"30"` (non-prod fallback) | Auth cookie lifetime in **days** |
| `SESSION_SECRET` | **Yes** | Dev/test placeholder string | Signs session cookies and encrypts `connect-mongo` session payloads |
| `SMTP_HOST` | Feature-dependent | None | SMTP server hostname for Nodemailer |
| `SMTP_PORT` | Feature-dependent | None | SMTP server port (e.g. `2525`, `587`, `465`) |
| `SMTP_EMAIL` | Feature-dependent | None | SMTP auth username |
| `SMTP_PASSWORD` | Feature-dependent | None | SMTP auth password |
| `FROM_EMAIL` | Feature-dependent | None | Sender email address used in `From:` |
| `FROM_NAME` | Feature-dependent | None | Sender display name used in `From:` |

### 3.3 `NODE_ENV` behavior matrix

| Behavior | `development` | `test` | `production` |
| --- | --- | --- | --- |
| Auto-connect MongoDB in `index.js` | Yes (`MONGO_URI`) | **No** (suites connect themselves) | Yes (`MONGO_URI`) |
| Missing `MONGO_URI` / `JWT_SECRET` / `SESSION_SECRET` | Fallback placeholders (for JWT/session) | Fallback placeholders (for JWT/session) | **Throws error and exits on boot** |
| `morgan("short")` access log | Enabled | Disabled | Disabled |
| `lusca.csrf()` protection | **Disabled** | **Enabled** | **Enabled** |
| Session store | `MongoStore` (if `MONGO_URI` is set) | `MemoryStore` (unless `TEST_USE_MONGO_STORE=true`) | `MongoStore` |
| Auth & session cookie `secure` flag | `false` | `false` | `true` (HTTPS required) |

> **Gotcha:** Keep `NODE_ENV=development` in `.env` during local work. Setting `NODE_ENV=test` in `.env` makes `index.js` skip `connectDB()` and redirects `seeder.js` to `MONGO_URI_TEST`.

---

## 4. Other Configuration Files

| File | Purpose | Notes |
| --- | --- | --- |
| `config/config.json` | `{ "hostname": "https://bootcamps.vercel.app" }` | Read by `controllers/authController.js` to build password-reset links. **Known bug:** the value includes `https://`, while the controller prepends `${req.protocol}://`, producing `http://https://...`. Update either the value or the template string before relying on reset emails |
| `jest.config.js` | `testEnvironment: "node"`, `verbose: true`, `forceExit: true` | No global setup file (`setupFilesAfterEnv` is commented out) |
| `babel.config.json` | `@babel/preset-env` (`node: "22"`) + `module-resolver` | Used by `babel-jest`; the `module-resolver` `root: ["./**/.js"]` glob is currently inert |
| `.prettierrc` / `.prettierignore` | Prettier formatting defaults | Run via `npm run format` |
| `vercel.json` | `@vercel/node` build targeting `./index.js`, routing `/(.*)` → `/` | Does not pin a Node.js runtime version |
| `.gitignore` | Ignores `.env`, `.env.test`, `public`, `*.log`, `.idea/`, `node_modules/` | Does **not** ignore `.env.example` |

---

## 5. npm Scripts

| Command | Underlying command | What it does |
| --- | --- | --- |
| `npm run dev` | `nodemon --inspect index.js` | Starts the API with auto-reload and Node inspector |
| `npm start` | `node index.js` | Starts the API directly |
| `npm test` | `jest --detectOpenHandles` | Runs the Jest + Supertest suite (`NODE_ENV=test`) |
| `npm run format` | `prettier --write .` | Formats repository files with Prettier |
| `npm run seed` | `node seeder.js -i` | Imports `_data/*.json` into `MONGO_URI` |
| `npm run seed:destroy` | `node seeder.js -d` | Deletes all documents from the 4 collections in `MONGO_URI` |
| `npm run seed:test` | `node seeder.js -i --test` | Imports `_data/*.json` into `MONGO_URI_TEST` (geocoder stubbed) |
| `npm run seed:test:destroy` | `node seeder.js -d --test` | Deletes all documents from the 4 collections in `MONGO_URI_TEST` |

---

## 6. Database Seeding

`seeder.js` reads `_data/users.json`, `_data/bootcamps.json`, `_data/courses.json`, and `_data/reviews.json`, importing them sequentially in dependency order (`users` → `bootcamps` → `courses` → `reviews`) with `{ aggregateErrors: true }`. If a batch fails, dependent batches are skipped and the script exits with code `1`.

```bash
# Default database (MONGO_URI)
npm run seed
npm run seed:destroy

# Test database (MONGO_URI_TEST; stubs geocoder.geocode so no external API calls are made)
npm run seed:test
npm run seed:test:destroy
```

Equivalent direct flags: `node seeder.js -i|-d [--test|-t]`.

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
# Home page
curl http://localhost:4444/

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

Ensure MongoDB is running and reachable at `MONGO_URI_TEST` (defaults to `mongodb://127.0.0.1:27017/bnodeapi_test`), then run:

```bash
# Full suite (76 files in tests/ + utils/csrf/verify_csrf.test.js)
npm test

# Single file
npx jest tests/auth.test.js --detectOpenHandles
```

- Jest automatically sets `NODE_ENV=test`, so CSRF is **on** and `index.js` skips `connectDB()`; integration suites open and close their own Mongoose connections.
- Tests are currently **not** green on baseline (pre-existing failures documented in [DEPENDENCIES.md §7.6](./DEPENDENCIES.md#76-test-suite-context) and [PROJECT_STRUCTURE.md §6.3](./PROJECT_STRUCTURE.md)).
- Do **not** run `npm audit fix --force` — it downgrades Jest across a major boundary.

---

## 9. Deployment Configuration (Vercel)

`vercel.json` builds `index.js` with `@vercel/node` and routes all paths (`/(.*)`) to `/`. `index.js` guards `app.listen()` behind `require.main === module`, so Vercel imports the exported Express `app` directly.

Before deploying to production:

1. **Set required environment variables** in the Vercel dashboard: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (≥32 random bytes), `SESSION_SECRET` (≥32 random bytes), plus `JWT_EXPIRE`, `JWT_COOKIE_EXPIRE`, `MAX_FILE_UPLOAD`, geocoder keys, and SMTP settings.
2. **Confirm Node.js runtime version:** `vercel.json` does not pin a runtime. Verify Vercel uses Node `>=20.15.0` today (or `>=22.18.0` if upgrading `helmet` 9 / Babel 8).
3. **MongoDB network & replica set:** allow Vercel egress IPs (or configure Atlas access appropriately) and use a replica set (default on Atlas) to prepare for planned transactions.
4. **HTTPS required:** in `production`, both auth and session cookies set `secure: true`.
5. **Local uploads caveat:** `./public/uploads` is ephemeral in serverless environments — uploaded photos will not persist across cold starts/deploys until migrated to object storage (e.g. S3).
6. **Password-reset URL:** fix `config/config.json` / `authController.js:173` before enabling password-reset emails in production (see §4).

---

## 10. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `CRITICAL SECURITY ERROR: ... is required in production mode` | Missing `MONGO_URI`, `JWT_SECRET`, or `SESSION_SECRET` while `NODE_ENV=production` | Set all three variables in the environment |
| Server starts without connecting to MongoDB | `NODE_ENV=test` is set in `.env` | Change `NODE_ENV=development` in `.env` |
| `seeder.js` exits `1` with `No MongoDB URI found` or duplicate `_id` | Missing `MONGO_URI`/`MONGO_URI_TEST`, or collections already populated | Set the URI, or run `npm run seed:destroy` / `npm run seed:test:destroy` first |
| Photo upload returns `500 "Problem With File Upload"` | `./public/uploads` directory does not exist | Create `public/uploads` (see §2 step 4) |
| `POST`/`PUT`/`DELETE` returns `403` CSRF error | `NODE_ENV` is `production` or `test` (`lusca.csrf()` active) and token/cookie is missing | Fetch `GET /api/v1/auth/csrf-token`, send session cookie + `x-csrf-token` header (§7) |
| Password reset email contains `http://https://...` | `config/config.json` `hostname` includes `https://`, and `authController.js:173` prepends `${req.protocol}://` | Store bare hostname in `config.json` or drop `${req.protocol}://` in `authController.js` |
| `Geocode returned no result` or timeout | Missing/invalid `GEOCODER_API_KEY`, wrong `GEOCODER_PROVIDER`, or provider rate limit | Run `node scripts/test_geocoder.js` to inspect provider response |
| Registration fails with `ValidationError` on valid email (e.g. `first.last@company.com`, `.io`) | `UserModel.js:16` regex is stricter than Joi `email()` | Known issue documented in [ARCHITECTURE.md §11](../ARCHITECTURE.md#11-known-architectural-defects--technical-debt) |
| `courses.test.js` / `reviews.test.js` fail with `Missing required sub-document 'driver'` after upgrading Mongoose | `mongodb` driver `>=7.6.0` handshake fails against local `mongod 9.0.8` inside Jest only | Use `mongodb-memory-server`, Atlas, or a different `mongod` version — see [DEPENDENCIES.md §7](./DEPENDENCIES.md#7-known-blocker-jest--mongod-908) |
| `SyntaxError: Cannot use import statement outside a module` after installing `jose@6` / `chalk@6` | Those majors are ESM-only; default Jest config expects CJS | Pin `jose@^5.10.0` and `chalk@^4.1.2` as planned in [DEPENDENCIES.md §12](./DEPENDENCIES.md#12-planned-replacements-jose-zod-chalk) |
