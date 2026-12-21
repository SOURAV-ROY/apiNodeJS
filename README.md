# DevCamper Bootcamp API (`bootcamp-api`)

Production-hardened **Express 5 + MongoDB (Mongoose 9)** REST API for the DevCamper coding bootcamp directory — managing bootcamps, courses, reviews, and users — organized as a **modular feature-sliced monolith** under `src/` with a built-in, pre-compressed **Interactive API Documentation & Live Playground** on `GET /`.

- **Local API Base URL**: `http://localhost:4444/api/v1`
- **Interactive Docs & Playground**: `http://localhost:4444/` (zero-dependency, strict-CSP, Brotli/Gzip pre-compressed)
- **Health & Readiness Probes**: `http://localhost:4444/health` · `http://localhost:4444/ready`
- **OpenAPI Spec**: [`docs/swagger.json`](docs/swagger.json) _(Swagger UI mount is currently disabled in favor of `GET /`)_
- **Live Example**: `https://bootcamps.vercel.app/api/v1/bootcamps`

---

## Table of Contents

- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Architecture & Project Structure](#architecture--project-structure)
- [Quick Start](#quick-start)
- [npm Scripts](#npm-scripts)
- [Environment Variables](#environment-variables)
- [Interactive API Docs & Playground (`GET /`)](#interactive-api-docs--playground-get-)
- [API Surface](#api-surface)
- [Querying, Filtering & Pagination](#querying-filtering--pagination)
- [CSRF Usage (`NODE_ENV !== "development"`)](#csrf-usage-node_env--development)
- [Data Model & Integrity](#data-model--integrity)
- [Security Controls](#security-controls)
- [Testing](#testing)
- [CI/CD & Vercel Deployment](#cicd--vercel-deployment)
- [Scaling Roadmap (Beyond Code Layout)](#scaling-roadmap-beyond-code-layout)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)
- [License](#license)

---

## Key Features

- **Identity & Auth:** Registration, login, logout, profile & password updates, email-based password reset (SHA-256 hashed 10-minute tokens), `jose` HS256 JWTs with `tokenVersion` revocation (Bearer header + `httpOnly` cookie), and `lusca` CSRF protection.
- **Bootcamps:** Full CRUD, atomic one-bootcamp-per-publisher rule via sparse unique `publisherLock` (admins exempt), server-side geocoding on create and fail-open re-geocoding on update, `slug` generation/updates, geospatial radius search (`$geoWithin` / `$centerSphere`), and validated photo uploads (MIME + extension + magic-byte checks, SVG rejected, auto-created upload dir, cleanup of replaced/deleted photos).
- **Courses & Reviews:** Global and bootcamp-nested CRUD (`POST` returns `201`), unique `(bootcamp, user)` reviews, automatic parent `averageCost` / `averageRating` rollups (including on tuition/rating updates and `$unset` when emptied), and cascading deletes.
- **Admin User Management:** Admin-only CRUD with self-demotion/self-delete guards, stripped secret fields on `createUser`, and cascading delete of owned resources.
- **Interactive API Portal (`GET /`):** Documents **35 endpoints across 6 groups** with exact Zod validation rules, collapsible sidebar categories, collapsible status-code response tables, live request runner with CSRF/JWT session management, `curl`/`fetch` snippet generation, file upload picker, and an E2E checklist.
- **Fast Serverless Loading:** In-memory pre-compressed Brotli/Gzip HTML & assets, content-hashed `?v=<hash>` URLs, `ETag`/`304`, Edge `Cache-Control` (`s-maxage`/`immutable`), cached Mongoose connection pool, lazy `morgan` loading (dev only), and `autoIndex: false` in production.
- **Consistent HTTP Status Codes & Logging:** Uses `http-status-codes` (`StatusCodes.*`) across runtime handlers/middleware and emits single-line redacted JSON request/error logs with `X-Request-Id` (`stack` kept server-side only).

---

## Tech Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js `>=22.18.0` (`.nvmrc`: `22.18.0`), npm `>=10.2.4` (CommonJS) |
| Web Framework | Express `^5.3.0` + `compression` `^1.8.2` |
| Database & Sessions | MongoDB via Mongoose `^9.13.6` (`mongodb` driver `7.x`) + `connect-mongo` `^6.0.0` |
| Validation | Zod `^4.6.7` on `params`, `body`, and `query` |
| Auth & Crypto | `jose` `^5.10.0` (HS256 JWT + `tokenVersion`), `bcryptjs` `^3.0.3`, `lusca` `^1.7.0` CSRF |
| Security & Rate Limiting | `helmet` `^9.0.0`, `express-rate-limit` `^8.7.6`, `cors` `^2.8.6`, `hpp` `^0.2.3`, `express-mongo-sanitize` `^2.2.0` |
| HTTP Status & Logging | `http-status-codes` `^2.3.0`, `chalk` `^4.1.2`, structured JSON `requestLogger`, `morgan` `^1.12.1` (dev only) |
| File Uploads | `express-fileupload` `^1.6.0` (bounded size + magic-byte validation) |
| Geocoding | `node-geocoder` `^4.4.1` (LocationIQ default) with bounded LRU/TTL cache, serialized retry queue & `8s` timeout |
| Email | Nodemailer `^10.6.8` with cached pooled SMTP transporter & timeouts |
| Testing & Formatting | Vitest `^5.1.2`, Supertest `^7.3.2`, `mongodb-memory-server` `^12.1.0`, Prettier `^3.10.3` |
| Dev Loop | Native `node --watch --inspect src/server.js` (no `nodemon` dependency) |
| CI / Hosting | GitHub Actions (`.github/workflows/ci.yml`) · Vercel (`vercel.json` `@vercel/node`) |

---

## Architecture & Project Structure

The codebase is organized as a **modular feature-sliced monolith** under `src/` (58 files), keeping a thin root `index.js` shim so Vercel (`@vercel/node`), standalone Node, and Supertest all import the same Express app instance:

```text
apiNodeJS/
├── index.js                  # Thin root shim re-exporting src/app.js (starts src/server.js if run directly)
├── package.json              # Scripts, engines (>=22.18.0), MIT license, CommonJS
├── .nvmrc                    # Pinned Node.js version (22.18.0)
├── vitest.config.mjs         # Dual Vitest 5 projects: tests/unit (parallel) + tests/integration (serial)
├── vercel.json               # Vercel v2 @vercel/node config -> ./index.js (includeFiles: "src/web/home/**")
├── .vercelignore             # Excludes tests, docs, scripts, _data, logs, configs from serverless bundle
├── .github/workflows/ci.yml  # CI (Node 22.x/24.x, mongo:8, Prettier, audit, tests, gated main deploy)
├── .env.example              # Placeholder-only env template (never commit .env)
├── src/
│   ├── app.js                # Pure Express 5 app factory (middleware, home docs, probes, routers, 404, errors)
│   ├── server.js             # HTTP listener + graceful shutdown (SIGTERM, SIGINT, unhandledRejection)
│   ├── config/               # env.js (dotenv + prod secret checks), config.json (hostname fallback), index.js
│   ├── infrastructure/       # External I/O adapters (+ index.js barrels)
│   │   ├── db/               # mongoose.js (cached serverless connection & pool shared with MongoStore)
│   │   ├── geocoder/         # geocoder.js (LRU/TTL cache, serialized retry queue, 8s timeout)
│   │   └── mail/             # sendMail.js (pooled Nodemailer 10 SMTP transport)
│   ├── shared/               # Cross-cutting helpers (+ index.js barrels)
│   │   ├── errors/           # ErrorResponse.js
│   │   ├── utils/            # pickAllowedFields.js
│   │   ├── validators/       # common.validator.js (idSchema, querySchema, radiusParamsSchema)
│   │   └── middleware/       # advancedResults, async, auth, error, rateLimiter, requestLogger, validate
│   ├── modules/              # Feature slices (each with routes, controller, validator, model*, index.js)
│   │   ├── models.js         # Named Mongoose registry: { Bootcamp, Course, Review, User }
│   │   ├── health/           # health.routes.js (GET /health, GET /ready)
│   │   ├── auth/             # auth.{routes,controller,validator}.js
│   │   ├── bootcamps/        # bootcamp.{routes,controller,model,validator}.js
│   │   ├── courses/          # course.{routes,controller,model,validator}.js
│   │   ├── reviews/          # review.{routes,controller,model,validator}.js
│   │   └── users/            # user.{routes,controller,model,validator}.js
│   └── web/
│       └── home/             # index.html, styles.css, api-spec.js, app.js, homeAssets.js
├── scripts/
│   ├── seeder.js             # Dependency-ordered fixture import/destroy (-i | -d [--test|-t])
│   ├── test_geocoder.js      # Standalone CLI geocoder diagnostic
│   └── csrf/                 # Manual CSRF diagnostic scripts
├── _data/                    # JSON seed fixtures (users, bootcamps, courses, reviews)
├── tests/
│   ├── globalSetup.mjs       # Uses MONGO_URI_TEST or starts mongodb-memory-server automatically
│   ├── helpers/cjsMock.js    # Deterministic CommonJS require.cache mocking for Vitest 5
│   ├── unit/                 # 74 unit test files (parallel, maxWorkers: 4)
│   └── integration/          # 8 MongoDB-backed suites (serial)
└── docs/                     # Reference guides, design specs, and swagger.json
```

### Request Flow

```mermaid
flowchart TD
  Client["Browser / HTTP Client"] --> Entry["index.js → src/app.js (trust proxy, helmet, compression, cors)"]
  Entry --> Probes["GET /health · GET /ready (bypass limit/session/log)"]
  Entry --> Docs["GET / · /docs-assets/* (in-memory Brotli/Gzip, ETag/304)"]
  Entry --> MW["json(100kb) → cookies → requestLogger → fileUpload(413) → mongoSanitize → globalLimiter → hpp → session → lusca.csrf"]
  MW --> ReqDB["requireDb (skips test, unset URI, connected, /auth/csrf-token)"]
  ReqDB --> Routers["src/modules/*/*.routes.js (auth, bootcamps, courses, reviews, users)"]
  Routers --> PerRoute["route limiter → protect (jose + tokenVersion) → authorize → validate (Zod 4) → advancedResults"]
  PerRoute --> Ctrl["*.controller.js (asyncHandler + pickAllowedFields + StatusCodes)"]
  Ctrl --> DB[("MongoDB (Mongoose 9 cached pool + MongoStore)")]
  Ctrl --> Ext["Geocoder (LRU/TTL) · Mail (pooled SMTP) · Local Uploads"]
  Ctrl --> Err["src/shared/middleware/error.js (JSON envelope, no stack)"]
```

---

## Quick Start

```bash
git clone <repository-url> && cd apiNodeJS
npm install
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Edit .env with your MongoDB URI and secrets (keep NODE_ENV=development locally)
npm run seed           # optional: load _data/*.json fixtures
npm run dev            # http://localhost:4444
```

Verify the server is up:

```bash
curl http://localhost:4444/health
curl http://localhost:4444/ready
curl http://localhost:4444/api/v1/bootcamps
```

> **Gotcha:** keep `NODE_ENV=development` in `.env` during local development. Setting `NODE_ENV=test` skips eager `connectDB()` in [src/app.js](src/app.js), enables CSRF checks, and redirects `scripts/seeder.js` to `MONGO_URI_TEST`.

---

## npm Scripts

| Command | Underlying Command | Description |
| --- | --- | --- |
| `npm run dev` | `node --watch --inspect src/server.js` | Dev server with native watch reload and inspector |
| `npm start` | `node src/server.js` | Production server with graceful shutdown handlers |
| `npm test` | `vitest run` | Full test suite (74 parallel unit + 8 serial integration) |
| `npm run test:watch` | `vitest` | Interactive Vitest watch mode |
| `npm run format` | `prettier --write .` | Format repository files with Prettier |
| `npm run seed` | `node scripts/seeder.js -i` | Import `_data/*.json` into `MONGO_URI` |
| `npm run seed:destroy` | `node scripts/seeder.js -d` | Delete all seeded collections in `MONGO_URI` |
| `npm run seed:test` | `node scripts/seeder.js -i --test` | Import fixtures into `MONGO_URI_TEST` (geocoder stubbed) |
| `npm run seed:test:destroy` | `node scripts/seeder.js -d --test` | Delete seeded collections in `MONGO_URI_TEST` |

Seeding runs sequentially in dependency order (`users` → `bootcamps` → `courses` → `reviews`) and exits `1` on the first failing batch. Run `npm run seed:destroy` before re-seeding to avoid duplicate `_id` errors.

---

## Environment Variables

Copy `.env.example` to `.env` (git-ignored). Generate strong secrets locally:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

| Variable | Required in Prod | Default / Fallback | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Recommended (`production`) | _(unset)_ | Controls CSRF, DB auto-connect, `MongoStore`, cookie `secure`, logging, and secret enforcement |
| `PORT` | No | `5000` (`.env.example`: `4444`) | HTTP listen port for `src/server.js` |
| `MONGO_URI` | **Yes** | None (throws in prod) | Primary MongoDB URI and `connect-mongo` session store |
| `MONGO_URI_TEST` | No | `mongodb://127.0.0.1:27017/bnodeapi_test` | Test DB for `scripts/seeder.js --test` and integration tests (Vitest uses `mongodb-memory-server` if unset) |
| `TEST_USE_MONGO_STORE` | No | `false` | Set `"true"` to force `connect-mongo` sessions during `NODE_ENV=test` |
| `CORS_ORIGIN` | Recommended | `[]` | Comma-separated allowed browser origins (`credentials: true`); unset denies cross-origin browsers in prod |
| `APP_URL` | Optional | `src/config/config.json` `hostname` | Base URL for password-reset links in emails |
| `GEOCODER_PROVIDER` | Feature-dependent | None | `node-geocoder` provider (e.g. `locationiq`) |
| `GEOCODER_API_KEY` | Feature-dependent | None | Geocoding provider API key |
| `FILE_UPLOAD_PATH` | Feature-dependent | `./public/uploads` | Target directory for bootcamp photos (auto-created recursively) |
| `MAX_FILE_UPLOAD` | Feature-dependent | `1000000` | Max upload bytes enforced by `express-fileupload` (`413`) and controller (`400`) |
| `JWT_SECRET` | **Yes** (`>=32` chars warned) | Dev/test placeholder | Signing key for `jose` HS256 JWTs (throws in prod if missing) |
| `JWT_EXPIRE` | No | `"30d"` | JWT expiration lifetime |
| `JWT_COOKIE_EXPIRE` | No | `"30"` | Auth cookie lifetime in days |
| `SESSION_SECRET` | **Yes** (`>=32` chars warned) | Dev/test placeholder | Session cookie signing & `connect-mongo` payload encryption (throws in prod if missing) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASSWORD` | Feature-dependent | None | Outbound SMTP credentials (`secure: port === 465`) |
| `FROM_EMAIL`, `FROM_NAME` | Feature-dependent | None | Outbound email sender identity |

### `NODE_ENV` Behavior Matrix

| Behavior | `development` | `test` | `production` |
| --- | --- | --- | --- |
| Auto-connect MongoDB | Yes (cached) | **No** (tests connect themselves) | Yes (cached + `requireDb`) |
| Missing `MONGO_URI` / secrets | Dev placeholders | Dev placeholders | **Throws on boot** |
| `requestLogger` (JSON) | Enabled | Skipped | Enabled |
| `morgan("short")` | Enabled (lazy-loaded) | Disabled | Disabled |
| `CORS_ORIGIN` unset | Allows all | Allows all | Denies cross-origin browsers |
| `lusca.csrf()` | **Disabled** | Enabled | Enabled |
| Session store | `MongoStore` (if `MONGO_URI`) | `MemoryStore` (unless `TEST_USE_MONGO_STORE=true`) | `MongoStore` |
| Cookie `secure` flag | `false` | `false` | `true` |
| Mongoose `autoIndex` | `true` | `true` | `false` |

---

## Interactive API Docs & Playground (`GET /`)

Opening `http://localhost:4444/` serves a zero-dependency interactive documentation portal and API test dashboard built under [`src/web/home/`](src/web/home):

- **35 documented endpoints** across 6 groups with exact Zod validation constraints, request body templates, auth requirements, and examples.
- **Collapsible sidebar categories** with `localStorage` persistence, Expand/Collapse All, search auto-expand & restore, and hash/checklist jump sync.
- **Collapsible Responses tables** (`Show details` / `Hide details` toggle with status badge preview, hidden by default to keep cards compact).
- **Live Playground:** Auto CSRF & JWT session bar, file upload picker, live status/header/JSON response inspector, `curl` & `fetch` snippet generators, and an end-to-end test checklist.
- **Strict CSP & Fast Delivery:** Zero inline `<script>`, `style=`, or `on*` handlers; no `innerHTML` usage; pre-compressed once at boot with Brotli & Gzip, content-hashed `?v=<hash>` assets, `ETag`/`304`, and `immutable` / `s-maxage` caching in production.

---

## API Surface

All resource endpoints mount under `/api/v1`. Operational probes and the docs portal mount at the root.

| Group | Method & Path | Access / Role | Notes / Rate Limit |
| --- | --- | --- | --- |
| **Ops & Docs** | `GET /` · `GET /docs-assets/*` | Public | Pre-compressed API docs & playground |
| | `GET /health` | Public | Liveness probe → `200 { success, status, db }` |
| | `GET /ready` | Public | Readiness probe → `200` when connected, `503` otherwise |
| **Auth** `/api/v1/auth` | `POST /register` | Public (forces role `"user"`) | `10 / 10 min` |
| | `POST /login` | Public | `10 / 10 min`; dummy bcrypt timing guard |
| | `GET /logout` | Public | Clears auth cookie |
| | `GET /csrf-token` | Public | Returns `{ success, csrfToken }` + session cookie |
| | `GET /me` | `protect` | Current authenticated user |
| | `PUT /updatedetails` | `protect` | Update name / email |
| | `PUT /updatepassword` | `protect` | Bumps `tokenVersion`, re-issues cookie |
| | `POST /forgotpassword` | Public (anti-enumeration) | `5 / 15 min` |
| | `PUT /resetpassword/:resettoken` | Public (40-hex token) | `10 / 15 min`; bumps `tokenVersion` |
| **Bootcamps** `/api/v1/bootcamps` | `GET /` | Public | Paginated list (`advancedResults` + `courses` virtual) |
| | `GET /radius/:zipcode/:distance` | Public | Geospatial search (`radiusParamsSchema`) |
| | `GET /:id` | Public | Single bootcamp |
| | `POST /` | `admin`, `publisher` | `201`; 1 bootcamp per non-admin publisher (`createBootcamp` / `creteBootcamp` alias) |
| | `PUT /:id` | `admin`, `publisher` (owner) | Re-slugifies on rename; fail-open re-geocode on address change |
| | `DELETE /:id` | `admin`, `publisher` (owner) | Cascades courses, reviews, and photo cleanup |
| | `PUT /:id/photo` | `admin`, `publisher` (owner) | Multipart image (`jpeg`/`png`/`gif`/`webp`, magic-byte check) |
| **Courses** `/api/v1/courses` | `GET /` & `/bootcamps/:bootcampId/courses` | Public | `advancedResults` on global list; nested list bounded `1..50` |
| | `GET /:id` | Public | Single course |
| | `POST /bootcamps/:bootcampId/courses` | `admin`, `publisher` (owner) | `201` (unnested `POST /api/v1/courses` returns `400`) |
| | `PUT /:id` · `DELETE /:id` | `admin`, `publisher` (owner) | Recalculates `bootcamp.averageCost` |
| **Reviews** `/api/v1/reviews` | `GET /` & `/bootcamps/:bootcampId/reviews` | Public | `advancedResults` on global list; nested list bounded `1..50` |
| | `GET /:id` | Public | Single review |
| | `POST /bootcamps/:bootcampId/reviews` | `admin`, `user` | `201`; unique `(bootcamp, user)` (unnested `POST` returns `400`) |
| | `PUT /:id` · `DELETE /:id` | `admin`, `user` (owner) | Recalculates `bootcamp.averageRating` |
| **Users** `/api/v1/users` | `GET /` · `POST /` | `admin` only | `createUser` strips `password` & reset fields |
| | `GET /:id` · `PUT /:id` · `DELETE /:id` | `admin` only | Blocks self-demotion & self-delete; cascades owned resources |

Unmatched routes return `404 { "success": false, "error": "Route not found" }`. Full request/response examples are in **[docs/API_REFERENCE.md](docs/API_REFERENCE.md)**.

---

## Querying, Filtering & Pagination

List endpoints run through [`src/shared/middleware/advancedResults.js`](src/shared/middleware/advancedResults.js):

- **Comparison operators:** `gt`, `gte`, `lt`, `lte`, `in` on nested query keys only (e.g. `?averageCost[lte]=12000&careers[in]=Web%20Development`). Prototype keys and string values are never rewritten.
- **Field selection:** `?select=name,averageCost` (blocks `+` inclusion syntax and `password`, `resetPasswordToken`, `resetPasswordExpire`).
- **Sorting:** `?sort=-averageRating,name` restricted to per-route `allowedSortFields`:
  - **Bootcamps:** `name`, `averageCost`, `averageRating`, `createdAt`, `updatedAt`, `housing`, `jobAssistance`, `jobGuarantee`, `acceptGi`
  - **Courses:** `title`, `tuition`, `weeks`, `minimumSkill`, `scholarshipsAvailable`, `createdAt`, `updatedAt`
  - **Reviews:** `title`, `rating`, `createdAt`, `updatedAt`
  - **Users:** `name`, `email`, `role`, `createdAt`, `updatedAt`
- **Pagination:** `?page=1&limit=10` (default limit `5`, max `50`). Uses `estimatedDocumentCount()` for empty filters and executes count + `.lean()` query concurrently with `Promise.all`.

```json
{
  "success": true,
  "total": 8,
  "totalPages": 2,
  "count": 5,
  "pagination": { "next": { "page": 2, "limit": 5 } },
  "data": []
}
```

---

## CSRF Usage (`NODE_ENV !== "development"`)

When `lusca.csrf()` is active (`production` and `test`), send **both** the session cookie and the `x-csrf-token` header on `POST` / `PUT` / `DELETE` requests:

```bash
# 1. Fetch CSRF token and store the session cookie
CSRF=$(curl -s -c /tmp/cookies.txt http://localhost:4444/api/v1/auth/csrf-token \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.csrfToken);")

# 2. Pass cookie + header on mutating calls
curl -X POST http://localhost:4444/api/v1/auth/login \
  -b /tmp/cookies.txt \
  -H "Content-Type: application/json" \
  -H "x-csrf-token: $CSRF" \
  -d '{"email":"user@example.com","password":"Password123!"}'
```

---

## Data Model & Integrity

- **Bootcamp → Course (1:N):** Deleting a bootcamp cascades to its courses; `Course.getAverageCost()` rolls tuition up (rounded up to nearest 10) on create, delete, and tuition updates, and `$unset`s `averageCost` when empty.
- **Bootcamp → Review (1:N):** Deleting a bootcamp cascades to its reviews; `Review.getAverageRating()` rolls ratings up on create, delete, and rating updates, and `$unset`s `averageRating` when empty.
- **User → Bootcamp / Course / Review (1:N):** Enforces `403` ownership checks; `User` enables `timestamps: true`, lowercases/trims `email` with RFC-friendly validation, and stores `tokenVersion` for JWT revocation. `deleteUser` cascades owned resources.
- **Key Indexes:**
  - `Bootcamp`: `slug`, `user`, `location.coordinates` (`2dsphere`), sparse unique `publisherLock`, `createdAt`, `averageCost`, `averageRating`, `careers`
  - `Course`: `bootcamp`, `user`, `createdAt`
  - `Review`: `user`, `createdAt`, unique compound `{ bootcamp: 1, user: 1 }`
  - `User`: unique `email`
  - `sessions`: TTL-backed `connect-mongo` collection (14 days, `autoRemove: "native"`, encrypted via `SESSION_SECRET`)
- **Performance:** Read paths, `protect` lookups, and pre-update ownership checks chain `.lean()` (plus minimal `.select()` projections); updates use Mongoose 9's `{ returnDocument: "after" }`.

---

## Security Controls

- **Passwords & Timing Resistance:** `bcryptjs` 3 (cost 10) with Zod 4 complexity enforcement and dummy-hash comparison on absent users during `login` with unified `"Invalid credentials"` responses.
- **Tokens & Revocation:** `jose` HS256 JWT with pinned `algorithms: ["HS256"]`, `tokenVersion` revocation on password change/reset, DB existence re-check in `protect` (blocks orphaned JWTs), and `httpOnly`, `sameSite: "strict"` cookies (`secure` in prod).
- **Rate Limiting:** Centralized in [`src/shared/middleware/rateLimiter.js`](src/shared/middleware/rateLimiter.js) under `trust proxy: 1` with standard `RateLimit-*` headers (`global`: 100/10 min, `login`: 10/10 min, `register`: 10/10 min, `forgotPassword`: 5/15 min, `resetPassword`: 10/15 min).
- **Input & Request Hardening:** Zod 4 validation on `body`/`params`/`query`, `express.json({ limit: "100kb" })`, in-place `express-mongo-sanitize` (Express 5 compatible), `hpp`, `helmet` 9 (strict CSP on `GET /`), configurable `CORS_ORIGIN` allowlist, and `lusca.csrf()`.
- **Mass Assignment & Ownership:** Explicit field whitelisting via `pickAllowedFields`; `register` forces role `"user"`; ownership checks return `403`.
- **Upload Safety:** Rejects `image/svg+xml`, validates MIME + extension + **magic bytes** (JPEG/PNG/GIF/WebP), caps file size (`413`), confines paths with `path.resolve`, and deletes replaced/removed photo files.
- **Logging & Secrets:** `requestLogger` sets `X-Request-Id` and redacts `authorization`, `cookie`, `set-cookie`, `x-csrf-token`, `x-api-key`, passwords, and tokens. Production throws on boot if `MONGO_URI`, `JWT_SECRET`, or `SESSION_SECRET` are missing (and warns if secrets are `< 32` chars). `errorHandler` never leaks `stack` in HTTP responses.

---

## Testing

```bash
# Full suite (82 files / 273 tests)
npm test

# Watch mode
npm run test:watch

# Single suite
npx vitest run tests/integration/auth.test.js
```

- **Latest verified baseline:** **82/82 test files passed, 273/273 tests passed** (`26.16s`) on **Vitest 5.1.2**.
- Dual-project layout in [`vitest.config.mjs`](vitest.config.mjs):
  - **`unit`** (74 suites in `tests/unit/`): runs in parallel (`maxWorkers: 4`, zero DB startup).
  - **`integration`** (8 suites in `tests/integration/`): runs serially with `tests/globalSetup.mjs` (uses `MONGO_URI_TEST` when set, e.g. CI `services: mongo:8`, otherwise starts `mongodb-memory-server` automatically).
- [`tests/helpers/cjsMock.js`](tests/helpers/cjsMock.js) provides deterministic CommonJS `require.cache` mocking under Vitest 5.

---

## CI/CD & Vercel Deployment

### GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml))
- Runs on `push` and `pull_request` to `main`, `SOURAV`, and `v2` across Node `22.x` and `24.x` with a healthchecked `mongo:8` service container.
- Steps: `npm ci` → `npx prettier --check index.js src/ scripts/ tests/` → `npm audit --omit=dev --audit-level=high` → `npm test`.
- Pushes to `main` trigger a gated Vercel production deploy job (skips cleanly if `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` secrets are unset).

### Vercel ([`vercel.json`](vercel.json))
- Uses v2 `builds` (`@vercel/node` targeting `./index.js` with `"includeFiles": "src/web/home/**"`) and `routes` forwarding `/(.*)` to `/`.
- `.vercelignore` strips tests, docs, scripts, `_data`, logs, and dev configs from the serverless bundle.
- Set in Vercel Project Settings (Production): `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (32+ chars), `SESSION_SECRET` (32+ chars), `CORS_ORIGIN`, `APP_URL`, geocoder, and SMTP variables.
- **Upload caveat:** `./public/uploads` is ephemeral on serverless hosts — use S3-compatible object storage for persistent production file uploads.

Full checklist: **[docs/SETUP_AND_CONFIGURATION.md](docs/SETUP_AND_CONFIGURATION.md#9-deployment-configuration-vercel)**.

---

## Scaling Roadmap (Beyond Code Layout)

The modular `src/` layout improves maintainability, testability, and future service extraction — however, **folder structure alone does not deliver billion-transaction throughput**. Scaling beyond a single instance/database requires distributed infrastructure outside this repository:

- Stateless horizontal compute replicas behind load balancers
- Shared **Redis** cluster for caching, distributed rate-limiting, and session storage
- Async **message queues** (e.g. BullMQ / SQS) for email, geocoding, and media processing
- **Sharded MongoDB replica sets** with read replicas for read-heavy query traffic
- **Object storage** (S3 / R2) + **CDN** for bootcamp photos and edge-cached responses
- Centralized **APM, metrics & distributed tracing** (OpenTelemetry, Prometheus/Grafana)

---

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Startup throws `Missing required production environment variables` | `MONGO_URI`, `JWT_SECRET`, or `SESSION_SECRET` unset with `NODE_ENV=production` | Configure all three env vars (32+ char secrets) |
| Server doesn't connect to MongoDB locally | `NODE_ENV=test` set in `.env` | Set `NODE_ENV=development` in `.env` |
| `403` CSRF error on `POST` / `PUT` / `DELETE` | `NODE_ENV` is `production` or `test` and cookie/header missing | Fetch `GET /api/v1/auth/csrf-token` and send cookie + `x-csrf-token` |
| `400` / `413` on photo upload | SVG blocked or invalid magic bytes, or file exceeds `MAX_FILE_UPLOAD` | Upload `.jpg`, `.jpeg`, `.png`, `.gif`, or `.webp` within limit (default `1000000` bytes) |
| Browser CORS error in production | `CORS_ORIGIN` unset or missing frontend origin | Set comma-separated `CORS_ORIGIN` |
| `seeder.js` fails with duplicate `_id` | Collections already populated | Run `npm run seed:destroy` (or `seed:test:destroy`) first |
| `node --watch` restarts on an untouched file | IDE auto-save, formatter, git op, or Windows indexer touched the file | Close/pause auto-save or scope watcher via `node --watch-path=src --inspect src/server.js` |

---

## Documentation

| Document | Scope |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Verified as-is architecture, security matrix, ADRs, and planned evolution |
| [docs/SETUP_AND_CONFIGURATION.md](docs/SETUP_AND_CONFIGURATION.md) | Local setup, env reference, seeding, Vitest, CI, and Vercel checklist |
| [docs/API_REFERENCE.md](docs/API_REFERENCE.md) | Endpoint details, envelopes, and request/response examples |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Mongoose schemas, indexes, hooks, and referential integrity |
| [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md) | Modular `src/` layout, file counts, and barrel map |
| [docs/PROJECT_FLOW.md](docs/PROJECT_FLOW.md) | Request lifecycle and data flow diagrams |
| [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md) | Audited dependency versions, swaps, and Vitest 5 migration |
| [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) | Deep design spec for the planned 9-stage lifecycle platform |
| [docs/PRD_BOOTCAMP_LIFECYCLE.md](docs/PRD_BOOTCAMP_LIFECYCLE.md) | Product requirements for the planned lifecycle platform |
| [docs/PRODUCT_OVERVIEW.md](docs/PRODUCT_OVERVIEW.md) | Product vision and roadmap summary |
| [docs/swagger.json](docs/swagger.json) | OpenAPI specification |

## License

MIT
