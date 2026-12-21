# NodeJs API

Express + MongoDB REST API for the **DevCamper** application: bootcamps, the courses and reviews attached to them, and the users who own them.

- **Local Base URL**: `http://localhost:4444/api/v1`
- **Interactive Docs & Playground**: `http://localhost:4444/` (strict-CSP, pre-compressed Brotli/Gzip dashboard)
- **OpenAPI Spec**: [`docs/swagger.json`](docs/swagger.json) (Swagger UI route currently commented out)
- **Live Example**: `https://bootcamps.vercel.app/api/v1/bootcamps`

## Tech Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js >= 22.18.0 (`.nvmrc`), npm >= 10.2.4 |
| Web framework | Express 5 (`5.3.0`) + `compression` |
| Database | MongoDB through Mongoose 9 (`9.13.6`, driver `mongodb@7.9.1`) |
| Validation | Zod 4 (`4.6.7`) schemas on `params`, `body`, and `query` per route |
| Authentication | `jose` (`5.10.0`) HS256 JWT with `tokenVersion` revocation (Bearer header or `httpOnly` cookie) + `lusca` CSRF tokens |
| Security & Logging | `helmet` 9, centralized `express-rate-limit` 8 (`src/shared/middleware/rateLimiter.js`), `cors` allowlist, `hpp`, `express-mongo-sanitize`, `chalk` 4, `http-status-codes` 2, structured JSON `requestLogger` (`X-Request-Id`) |
| Geocoding | `node-geocoder` (LocationIQ by default) with bounded LRU/TTL cache, retry queue, and `8s` timeout |
| Email | Nodemailer 10 over SMTP with cached pooled transporter |
| Dev & Testing | Native `node --watch --inspect`, Vitest 5 (`5.1.2`) split into parallel `unit` and serial `integration` projects + Supertest 7 (`mongodb-memory-server` fallback) |
| Formatting | Prettier 3 |
| CI / Deploy | GitHub Actions (`.github/workflows/ci.yml`) · Vercel (`vercel.json`) |

## Quick Start

```bash
git clone <repository-url> && cd apiNodeJS
npm install
cp .env.example .env   # then edit the values
npm run seed           # optional: load fixture data
npm run dev            # http://localhost:4444
```

MongoDB must be reachable at `MONGO_URI` before the server starts.

> **Gotcha:** keep `NODE_ENV=development` in `.env` while developing. `src/app.js`
> skips `connectDB()` when `NODE_ENV=test`, and `scripts/seeder.js` writes to
> `MONGO_URI_TEST` instead of `MONGO_URI`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with native `node --watch --inspect src/server.js` (zero `nodemon` dependency) |
| `npm start` | Production server (`node src/server.js`) |
| `npm test` | Full Vitest suite (`vitest run`: parallel `unit` + serial `integration`) |
| `npm run test:watch` | Vitest watch mode (`vitest`) |
| `npm run format` | Write Prettier formatting across the repo |
| `npm run seed` | Import `_data/*.json` into `MONGO_URI` (`node scripts/seeder.js -i`) |
| `npm run seed:destroy` | Drop all seeded collections |
| `npm run seed:test` | Import fixtures into `MONGO_URI_TEST` |
| `npm run seed:test:destroy` | Drop collections on the test DB |

Seeding an already-populated database fails on duplicate `_id` and exits `1` — run `npm run seed:destroy` first. Batches are dependent (`users` → `bootcamps` → `courses` → `reviews`), so a failure stops the dependents instead of cascading more errors.

## Environment Variables

Copy `.env.example` to `.env`. Never commit `.env` — it is git-ignored.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development` \| `production` \| `test`. Gates CSRF, DB auto-connect, and logging |
| `PORT` | HTTP port; `.env.example` sets `4444`, code falls back to `5000` |
| `MONGO_URI` | Development / production database |
| `MONGO_URI_TEST` | Database used by integration tests and `--test` seeding (optional under Vitest; falls back to `mongodb-memory-server`) |
| `TEST_USE_MONGO_STORE` | Set to `"true"` to force `connect-mongo` session storage during tests |
| `CORS_ORIGIN` | Comma-separated browser origin allowlist (`credentials: true`); unset allows dev/test origins and denies cross-origin browsers in prod |
| `APP_URL` | Optional full base URL for password-reset emails (falls back to bare `hostname` from `src/config/config.json`) |
| `GEOCODER_PROVIDER` | `node-geocoder` provider (e.g. `locationiq`) |
| `GEOCODER_API_KEY` | Geocoding provider API key |
| `FILE_UPLOAD_PATH` | Upload target for bootcamp photos (default `./public/uploads`, auto-created) |
| `MAX_FILE_UPLOAD` | Maximum upload size in bytes (default `1000000`) |
| `JWT_SECRET` | Signing key for HS256 access tokens (32+ characters strongly recommended in production) |
| `JWT_EXPIRE` | Token lifetime (e.g. `30d`) |
| `JWT_COOKIE_EXPIRE` | Cookie lifetime in days (default `30`) |
| `SESSION_SECRET` | Signing key for session / CSRF state (32+ characters strongly recommended in production) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASSWORD` | Outbound mail |
| `FROM_EMAIL`, `FROM_NAME` | Mail sender identity |

## API Surface

All resource routes mount under `/api/v1`. Operational routes sit at the root.

| Group | Endpoints | Access |
| --- | --- | --- |
| **Health & Docs** | `GET /`, `GET /health`, `GET /ready`, `GET /docs` | Public (`GET /health` liveness → `200`; `GET /ready` readiness → `200` when connected, `503` otherwise) |
| **Auth** `/auth` | `POST /register`, `POST /login`, `GET /logout`, `GET /csrf-token`, `GET /me`, `PUT /updatedetails`, `PUT /updatepassword`, `POST /forgotpassword`, `PUT /resetpassword/:resettoken` | Public except `/me`, `/updatedetails`, `/updatepassword`; mutating calls need CSRF outside `development`. Auth endpoints use centralized rate limiters; `:resettoken` validates 40-char hex |
| **Bootcamps** `/bootcamps` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`, `PUT /:id/photo`, `GET /radius/:zipcode/:distance` | Reads public; writes need `admin` or `publisher` (`403` for non-owner; `createBootcamp` exported with `creteBootcamp` alias) |
| **Courses** `/bootcamps/:bootcampId/courses`, `/courses` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` | Reads public (nested list bounded `1..50`); writes need `admin` or `publisher` (`POST` returns `201`) |
| **Reviews** `/bootcamps/:bootcampId/reviews`, `/reviews` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` | Reads public (nested list bounded `1..50`); writes need `admin` or `user` (`POST` returns `201`) |
| **Users** `/users` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` | `admin` only (`createUser` strips `password` and reset fields; `deleteUser` cascades owned resources) |

List endpoints use `advancedResults` (pagination capped at `50`, `estimatedDocumentCount()` for empty filters, per-route `allowedSortFields`, safe nested operator rewriting, field selection blocking `+` / sensitive fields) and return:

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

Unmatched routes return JSON `404` `{ success: false, error: "Route not found" }`. Request/response examples are in **[API Reference](docs/API_REFERENCE.md)**.

## Project Structure

Modular **feature-sliced monolith** under `src/` with a thin root `index.js` shim for Vercel and backwards-compatible imports:

```text
index.js                  Thin root shim re-exporting src/app.js (starts src/server.js when run directly)
vitest.config.mjs         Vitest 5 dual-project config (parallel tests/unit + serial tests/integration)
vercel.json               Vercel v2 @vercel/node config targeting ./index.js (includes src/web/home/**)
.nvmrc                    Pinned Node.js version (22.18.0)
.github/workflows/ci.yml  GitHub Actions CI (Node 22.x/24.x, mongo:8, Prettier, audit, tests, main deploy)
src/
  app.js                  Pure Express 5 app factory (middleware, home docs, health, API routers, 404, errors)
  server.js               HTTP listener + graceful shutdown (SIGTERM, SIGINT, unhandledRejection)
  config/                 env.js validation, config.json (hostname fallback), index.js barrel
  infrastructure/         External I/O adapters: db/ (cached Mongoose), geocoder/ (LRU/TTL), mail/ (pooled SMTP)
  shared/                 Cross-cutting code: errors/, utils/, validators/ (common Zod 4), middleware/
  modules/                Feature slices (auth, bootcamps, courses, reviews, users, health) + models.js registry
  web/home/               Interactive API docs & playground (pre-compressed Brotli/Gzip, strict CSP, ETag/304)
scripts/                  seeder.js, test_geocoder.js, csrf/ manual diagnostic scripts
_data/                    JSON fixtures (bootcamps, courses, users, reviews)
tests/
  unit/                   74 unit test suites (parallel, maxWorkers: 4, no DB startup)
  integration/            8 MongoDB-backed suites (serial, globalSetup.mjs)
  helpers/cjsMock.js      CommonJS mock helper for Vitest 5
docs/                     Guides, DEPENDENCIES/SCHEMA/FLOW/SYSTEM_DESIGN, swagger.json
```

> **Note on billion-transaction scale:** Modular organization keeps domains cleanly decoupled for team velocity and horizontal extraction, but folder layout alone does not deliver billion-request throughput. Reaching that scale requires distributed infrastructure outside this repo: stateless horizontal replicas, shared Redis cache & distributed rate-limit store, message queues for async work (email, geocoding, media), sharded MongoDB replica sets with read replicas, object storage (S3/R2) for uploads, edge CDN caching, and APM/distributed tracing.

## How a Request Flows

1. `index.js` re-exports `src/app.js` (and `src/server.js` binds `PORT` for standalone Node). `src/config/env.js` loads `.env` (`dotenv.config({ quiet: true })`), enforces production secrets, and `src/app.js` sets `trust proxy: 1` with `helmet` 9 → `compression` → `cors` allowlist.
2. Static pre-compressed docs (`GET /`, `/docs-assets/*` via `src/web/home/homeAssets.js`) and operational probes (`GET /health`, `GET /ready`) respond fast without opening sessions or hitting MongoDB.
3. API traffic runs: `express.json({ limit: "100kb" })` → `cookie-parser` → `requestLogger` (sets `X-Request-Id`, skips `test`) → lazy `morgan("short")` (`development` only) → bounded `fileUpload` (`413` over limit) → in-place `mongoSanitize` → `globalLimiter` (`src/shared/middleware/rateLimiter.js`, 100/10 min) → `hpp` → `express-session` (reuses Mongoose's `clientPromise` outside `test`) → `lusca.csrf()` (non-`development`).
4. API routes under `/api/v1/...` run `requireDb` (skips `test`, unset `MONGO_URI`, already connected, and `/api/v1/auth/csrf-token`), then enter the matched module router under `src/modules/<domain>/`.
5. Per route: rate limiter (auth routes) → `protect` (`jose` HS256 JWT + `tokenVersion` check) → `authorize(...roles)` → `validate(zodSchema)` → `advancedResults(model, populate, { allowedSortFields })` → controller (`StatusCodes.*` from `http-status-codes`).
6. Controllers invoke Mongoose models (with `{ returnDocument: "after" }`) and `asyncHandler` forwards rejections to `src/shared/middleware/error.js`.
7. Unmatched routes return JSON `404` `{ success: false, error: "Route not found" }`; `error.js` returns `{ success: false, error, source? }` (omitting `stack` from HTTP responses).

`lusca.csrf()` is enabled whenever `NODE_ENV !== "development"`, so every `POST` / `PUT` / `DELETE` needs the token from `GET /api/v1/auth/csrf-token` together with its session cookie.

## Data Model

- **Bootcamp → Course** (1:N) — deleting a bootcamp cascades to its courses; `getAverageCost()` rolls tuition up into `bootcamp.averageCost` on create, delete, **and tuition updates**, and `$unset`s it when no courses remain.
- **Bootcamp → Review** (1:N) — deleting a bootcamp cascades to its reviews; `getAverageRating()` rolls ratings up into `bootcamp.averageRating` on create, delete, **and rating updates**, and `$unset`s it when no reviews remain.
- **User → Bootcamp / Course / Review** (1:N) — ownership enforces `403` authorization; `User` has `timestamps: true`, `lowercase`/`trim` `email`, and `tokenVersion` for JWT revocation. `deleteUser` cascades owned bootcamps, courses, and reviews.
- **Bootcamp** indexes `slug`, `user`, `location.coordinates` (`2dsphere`), `createdAt`, `averageCost`, `averageRating`, and `careers`; uses sparse unique `publisherLock` to enforce one bootcamp per non-admin publisher atomically; default `photo` is `"no-photo.jpg"`.
- **Course** indexes `bootcamp`, `user`, and `createdAt`; **Review** indexes `user`, `createdAt`, and unique compound `(bootcamp, user)` (covering `bootcamp` prefix lookups without a redundant single-field index).
- `pre("save")` geocodes `bootcamp.address` into `bootcamp.location`, then clears the raw address; `updateBootcamp` regenerates `slug` on `name` change and re-geocodes on `address` change.
- Read paths use `.lean()`; `findByIdAndUpdate` calls use Mongoose 9's `{ returnDocument: "after" }`.

## Testing

```bash
npm test
```

- **82 test files / 273 tests**, all passing on **Vitest 5.1.2** (`26.16s`, `0` failed).
- `vitest.config.mjs` splits tests into two projects:
  - **`unit`** (74 files in `tests/unit/`): runs in parallel (`maxWorkers: 4`, no DB startup).
  - **`integration`** (8 DB suites in `tests/integration/`): runs serially with `tests/globalSetup.mjs` (uses `MONGO_URI_TEST` when explicitly set, such as GitHub Actions `services: mongo:8`, otherwise starts `mongodb-memory-server` automatically).
- `tests/helpers/cjsMock.js` cleanly mocks CommonJS modules under Vitest 5.

## CI & Vercel Deployment

- **GitHub Actions (`.github/workflows/ci.yml`)**: runs on pushes and pull requests to `main`, `SOURAV`, and `v2` across Node `22.x` and `24.x` with a `mongo:8` service container (`npm ci` → Prettier check on `index.js src/ scripts/ tests/` → `npm audit --omit=dev --audit-level=high` → `npm test`). Pushes to `main` also run a gated Vercel production deploy job (skips cleanly when Vercel secrets are unset).
- **Vercel (`vercel.json`)**: uses explicit v2 `builds` (`@vercel/node` targeting `./index.js` with `includeFiles: "src/web/home/**"`) and `routes` forwarding `/(.*)` to `/` so `index.js` executes as a serverless function instead of being served as a static file. Set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (>= 32 chars), `SESSION_SECRET` (>= 32 chars), `CORS_ORIGIN`, `APP_URL`, geocoder, and SMTP env vars. See **[Setup and Configuration](docs/SETUP_AND_CONFIGURATION.md#9-deployment-configuration-vercel)** for the full checklist.

## Security

- `bcryptjs` 3 password hashing with dummy-hash timing resistance and unified `"Invalid credentials"` responses on `login`.
- `jose` HS256 JWT with pinned algorithm verification, `tokenVersion` revocation on password change/reset, and `httpOnly`, `sameSite: "strict"` cookies (`secure` in production).
- Production startup fails fast if `MONGO_URI`, `JWT_SECRET`, or `SESSION_SECRET` are missing, and logs a warning if secrets are shorter than 32 characters.
- Role-based authorization (`user`, `publisher`, `admin`) and resource ownership checks returning `403` Forbidden; atomic `publisherLock` preventing concurrent duplicate publisher bootcamps.
- Zod 4 validation on `params`, `body`, and `query` (including `http:`/`https:` URL check, `scholarshipsAvailable`, `radiusParamsSchema`, and 40-hex `resetTokenParamsSchema`).
- All rate limiting centralized in `src/shared/middleware/rateLimiter.js` (`createRateLimiter`, `globalLimiter` 100/10 min, login 10/10 min, register 10/10 min, forgot-password 5/15 min, reset 10/15 min) under `trust proxy: 1` with standard `RateLimit-*` headers.
- `helmet` 9, configurable `CORS_ORIGIN` allowlist, `hpp`, in-place `express-mongo-sanitize`, `lusca` CSRF, structured `requestLogger` (`X-Request-Id` + redaction of `authorization`, `cookie`, `set-cookie`, `x-csrf-token`, `x-api-key`, passwords, and tokens).
- Photo upload enforces MIME allowlist (rejects `image/svg+xml`), extension allowlist, **magic-byte validation** (JPEG/PNG/GIF/WebP), bounded size (`413` via `express-fileupload`), `path.resolve` confinement, auto-created `./public/uploads`, and automatic cleanup of replaced/deleted photos.
- `npm audit` reports **0 vulnerabilities** across both production and dev dependencies.

## Project Flow Diagram

```mermaid
flowchart TD
  subgraph Client["Client"]
    Req["HTTP Client / Swagger UI"]
  end

  subgraph Edge["Bootstrap & Middleware"]
    Index["index.js → src/app.js (helmet, compression, cors, /health, /ready)"]
    Home["src/web/home/ (pre-compressed docs & playground)"]
    RL["src/shared/middleware/rateLimiter.js"]
    RLReq["src/shared/middleware/requestLogger.js"]
    AuthMW["src/shared/middleware/auth.js (jose HS256 + tokenVersion)"]
    Val["src/shared/middleware/validate.js (Zod 4)"]
    AR["src/shared/middleware/advancedResults.js"]
    Err["src/shared/middleware/error.js (StatusCodes)"]
  end

  subgraph App["Feature Modules (src/modules/)"]
    Routes["*.routes.js (auth, bootcamps, courses, reviews, users, health)"]
    Ctrls["*.controller.js (StatusCodes + pickAllowedFields)"]
  end

  subgraph Data["Infrastructure & Data"]
    DB[("src/infrastructure/db/ (cached pool + MongoStore)")]
    Models[("src/modules/*/*.model.js (via models.js)")]
    Geo["src/infrastructure/geocoder/ (LRU/TTL cache)"]
    Mail["src/infrastructure/mail/ (pooled SMTP)"]
  end

  Req --> Index --> Home
  Index --> RLReq --> RL --> Routes
  Routes --> AuthMW --> Val --> AR --> Ctrls
  Ctrls --> Models --> DB
  Ctrls --> Geo
  Ctrls --> Mail
  Ctrls --> Err
```

## Documentation

- **[Architecture](ARCHITECTURE.md)**: As-is architecture verified against source, plus planned lifecycle roadmap.
- **[System Design](docs/SYSTEM_DESIGN.md)**: Comprehensive system architecture, design patterns, and technical overview.
- **[Setup and Configuration](docs/SETUP_AND_CONFIGURATION.md)**: Installation, environment variables, Vitest, CI, and Vercel deployment checklist.
- **[API Reference](docs/API_REFERENCE.md)**: Detailed documentation of all API endpoints, envelopes, and examples.
- **[Database Schema](docs/DATABASE_SCHEMA.md)**: Mongoose schemas, indexes, hooks, and referential integrity.
- **[Dependencies](docs/DEPENDENCIES.md)**: Audited installed versions, security posture, and Vitest migration notes.
- **[Project Structure](docs/PROJECT_STRUCTURE.md)**: Codebase organization, file counts, and barrel export map.
- **[Project Flow](docs/PROJECT_FLOW.md)**: Request lifecycle and data flow diagrams.
- **[OpenAPI Spec](docs/swagger.json)**: Served interactively at `/docs`.

## License

MIT
