# Architecture

| Field              | Value                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------- |
| System             | `bootcamp-api` (`apiNodeJS`) — DevCamper REST API                                       |
| Architecture style | Modular feature-sliced monolith under `src/` (Express 5 + MongoDB/Mongoose 9)           |
| Module system      | CommonJS (`type` unset in `package.json`)                                               |
| Runtime            | Node.js `>=22.18.0` (`.nvmrc`: `22.18.0`), npm `>=10.2.4`                               |
| Base API           | `/api/v1` · Interactive Docs & Playground at `/` · Probes at `/health`, `/ready`        |
| Deployment target  | Standalone Node (`node src/server.js`) or Vercel (`vercel.json` → `./index.js` shim)    |
| Status             | As-is production codebase verified · planned 9-stage Lifecycle PRD marked **[PLANNED]** |
| Owner              | SOURAV ROY                                                                              |
| Last updated       | 2026-12-21                                                                              |

> **Scope & truthfulness note.** Sections 1–11 describe the repository **as it runs today** after the modular `src/` reorganization, dependency upgrades (`jose`, `zod`, `chalk`, `http-status-codes`, `express-rate-limit` v8, `helmet` 9, `dotenv` 18, `bcryptjs` 3, `mongoose` 9.13.6), pre-compressed interactive API docs on `GET /`, CI setup, and migration to **Vitest 5.1.2** (`82/82` files, `273/273` tests). Folder structure improves maintainability and module extraction readiness, while true billion-transaction scale requires distributed infrastructure (stateless horizontal replicas, Redis cache/rate-limit store, async queues, sharded MongoDB replica sets/read replicas, S3 object storage, edge CDN, and APM/tracing). Section 12 summarizes **[PLANNED]** evolutions (9-stage Bootcamp Lifecycle PRD) documented in [docs/SYSTEM_DESIGN.md](./docs/SYSTEM_DESIGN.md) and [docs/PRD_BOOTCAMP_LIFECYCLE.md](./docs/PRD_BOOTCAMP_LIFECYCLE.md).

---

## Table of Contents

1. [Purpose & Executive Overview](#1-purpose--executive-overview)
2. [System Context](#2-system-context)
3. [Layers, Module Map & Barrel Exports](#3-layers-module-map--barrel-exports)
4. [Request Lifecycle & Middleware Pipeline](#4-request-lifecycle--middleware-pipeline)
5. [API Surface & Routing Architecture](#5-api-surface--routing-architecture)
6. [Data Architecture & Domain Model](#6-data-architecture--domain-model)
7. [Authentication, Authorization & Security](#7-authentication-authorization--security)
8. [External Integrations & Failure Modes](#8-external-integrations--failure-modes)
9. [Configuration, Runtime Modes & Deployment](#9-configuration-runtime-modes--deployment)
10. [Testing & Quality Architecture](#10-testing--quality-architecture)
11. [Known Architectural Defects & Technical Debt](#11-known-architectural-defects--technical-debt)
12. [Planned Evolution](#12-planned-evolution) **[PLANNED]**
13. [Key Architectural Decisions](#13-key-architectural-decisions)
14. [Companion Documentation](#14-companion-documentation)

---

## 1. Purpose & Executive Overview

`bootcamp-api` is a RESTful backend API for the **DevCamper** bootcamp directory. Publishers list coding bootcamps and attach courses; users register, authenticate, and leave one review per bootcamp; administrators manage user accounts.

### Core capabilities today

- **Identity & Auth:** Registration, login, logout, profile & password updates, email-based password reset (SHA-256 hashed 10-minute tokens using `APP_URL` or bare `config.hostname`), `jose` HS256 JWT issuance (Bearer header + `httpOnly` cookie), CSRF token endpoint.
- **Bootcamps:** CRUD, one-bootcamp-per-publisher rule (admins exempt), server-side geocoding on create and fail-open re-geocoding on update, `slug` regeneration on rename, geospatial radius lookup (`$geoWithin` / `$centerSphere`, validated by `radiusParamsSchema`), validated SVG-rejecting image upload to local disk (auto-creating upload directory, bounded by `express-fileupload` `413`).
- **Courses:** Global and bootcamp-nested CRUD (`POST` returns `201`), `scholarshipsAvailable` field parity, automatic `averageCost` rollup onto the parent `Bootcamp`.
- **Reviews:** Global and bootcamp-nested CRUD (`POST` returns `201`), unique `(bootcamp, user)` constraint, automatic `averageRating` rollup onto the parent `Bootcamp`, cascade delete when parent `Bootcamp` is deleted.
- **Users:** Admin-only CRUD with self-demotion/self-delete protections, `timestamps: true`, RFC-friendly email regex, and stripped `password`/reset fields in `createUser` responses.
- **Querying, Ops & Docs:** Shared `advancedResults` middleware (safe operator key transform, blocked `+password` selection, sort, pagination capped at 50), `GET /health`, JSON `404`, structured `requestLogger`, graceful shutdown, and OpenAPI/Swagger UI served from `docs/swagger.json`.

### Key architectural characteristics

- **Single deployable process** exporting the pure Express `app` from `src/app.js` via a thin root `index.js` shim (while `src/server.js` owns the HTTP listener and graceful shutdown) so Vercel (`@vercel/node`), standalone Node, and Supertest share the same app factory.
- **Modular feature slices (`src/modules/`).** Each domain (`auth`, `bootcamps`, `courses`, `reviews`, `users`, `health`) colocates its `*.routes.js`, `*.controller.js`, `*.model.js`, `*.validator.js`, and `index.js`; `src/modules/models.js` provides a named registry `{ Bootcamp, Course, Review, User }`.
- **Centralized error boundary & status codes.** Controllers wrap async handlers in `src/shared/middleware/async.js`, use `StatusCodes.*` from `http-status-codes`, and forward errors to `src/shared/middleware/error.js`.
- **Read-optimized.** Read endpoints, `protect` lookups, and pre-update ownership checks chain `.lean()` (and `.select("user")` / `.select("_id")` where appropriate) to skip Mongoose hydration.

---

## 2. System Context

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        Web["Web / Mobile Client"]
        Tools["Postman / curl"]
        Swagger["Browser (/docs Swagger UI)"]
    end

    subgraph Runtime["Hosting (Node.js / Vercel @vercel/node)"]
        API["bootcamp-api (Express 5 App - index.js)"]
    end

    subgraph Persistence["MongoDB"]
        AppDB[("Domain Collections: users, bootcamps, courses, reviews")]
        SessDB[("sessions Collection (connect-mongo)")]
    end

    subgraph External["External Services & Storage"]
        Geo["Geocoding API (LocationIQ via node-geocoder)"]
        SMTP["SMTP Server (Nodemailer)"]
        FS["Local Filesystem (./public/uploads)"]
    end

    Web -->|"HTTPS JSON + Cookie / Bearer JWT + CSRF"| API
    Tools -->|"HTTP/HTTPS"| API
    Swagger -->|"GET /docs"| API

    API -->|"Mongoose 9 queries & aggregations"| AppDB
    API -->|"Encrypted session store (non-test)"| SessDB
    API -->|"Serialized geocode queue + retry"| Geo
    API -->|"Password reset email"| SMTP
    API -->|"Bootcamp photo writes / static reads"| FS
```

---

## 3. Layers, Module Map & Barrel Exports

### 3.1 Repository layout

```text
apiNodeJS/
├── index.js                  # Thin root shim re-exporting src/app.js (starts src/server.js when run directly)
├── package.json              # start: node src/server.js, seed: node scripts/seeder.js, engines (>=22.18.0)
├── .nvmrc                    # Pinned Node.js version (22.18.0)
├── vercel.json               # @vercel/node targeting ./index.js with includeFiles: "src/web/home/**"
├── .vercelignore             # Excludes tests, docs, scripts, _data, logs, configs from serverless bundle
├── vitest.config.mjs         # Dual Vitest 5 projects: tests/unit (parallel) + tests/integration (serial)
├── .github/workflows/ci.yml  # GitHub Actions CI (Node 22.x/24.x, mongo:8, Prettier, audit, tests, main deploy)
├── src/
│   ├── app.js                # Pure Express 5 app factory (middleware, home docs, probes, routers, 404, errors)
│   ├── server.js             # HTTP listener + graceful shutdown (SIGTERM, SIGINT, unhandledRejection)
│   ├── config/
│   │   ├── env.js            # Consolidated env loading & production secret validation
│   │   ├── config.json       # { "hostname": "bootcamps.vercel.app" } fallback for forgotPassword
│   │   └── index.js
│   ├── infrastructure/
│   │   ├── db/               # mongoose.js (cached serverless connection & pool shared with MongoStore) + index.js
│   │   ├── geocoder/         # geocoder.js (LRU/TTL cache, serialized retry queue, 8s timeout) + index.js
│   │   ├── mail/             # sendMail.js (pooled Nodemailer 10 SMTP helper) + index.js
│   │   └── index.js
│   ├── shared/
│   │   ├── errors/           # ErrorResponse.js + index.js
│   │   ├── utils/            # pickAllowedFields.js + index.js
│   │   ├── validators/       # common.validator.js (idSchema, querySchema, radiusParamsSchema) + index.js
│   │   └── middleware/       # advancedResults, async, auth, error, rateLimiter, requestLogger, validate + index.js
│   ├── modules/
│   │   ├── models.js         # Named registry { Bootcamp, Course, Review, User }
│   │   ├── health/           # health.routes.js (/health, /ready) + index.js
│   │   ├── auth/             # auth.{routes,controller,validator}.js + index.js
│   │   ├── bootcamps/        # bootcamp.{routes,controller,model,validator}.js + index.js
│   │   ├── courses/          # course.{routes,controller,model,validator}.js + index.js
│   │   ├── reviews/          # review.{routes,controller,model,validator}.js + index.js
│   │   └── users/            # user.{routes,controller,model,validator}.js + index.js
│   └── web/home/             # index.html, styles.css, api-spec.js, app.js, homeAssets.js (pre-compressed Brotli/Gzip)
├── scripts/
│   ├── seeder.js             # CLI fixture loader/purger (-i | -d, optional --test / -t)
│   ├── test_geocoder.js      # Standalone CLI geocoder smoke check
│   └── csrf/                 # Manual CSRF diagnostic scripts
├── _data/                    # bootcamps.json, courses.json, users.json, reviews.json + legacy generators
├── docs/                     # Specs, API reference, schema, flow, dependencies, swagger.json
└── tests/
    ├── globalSetup.mjs       # Uses MONGO_URI_TEST or starts mongodb-memory-server
    ├── helpers/cjsMock.js    # CommonJS mock helper for Vitest 5
    ├── unit/                 # 74 unit test files (parallel, maxWorkers: 4)
    └── integration/          # 8 MongoDB-backed integration test files (serial)
```

### 3.2 Layer responsibilities

| Layer         | Directory         | Responsibility                                                                                                          | Rules / Conventions                                                                                 |
| ------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Bootstrap     | `index.js`, `db/` | Env checks, DB connection, global middleware, router mounting, Swagger UI, listener guard                               | `connectDB()` skipped when `NODE_ENV === "test"`; `app.listen` guarded by `require.main === module` |
| Routing       | `routes/`         | Path declarations, HTTP verbs, rate limiters, middleware composition, nested router forwarding                          | Naming: `<plural>Route.js`; sub-resources use `express.Router({ mergeParams: true })`               |
| Middleware    | `middleware/`     | Cross-cutting concerns (`jose` JWT auth, RBAC, Zod 4 validation, list querying, async capture, errors, `requestLogger`) | Error handler must stay last with 4-arg signature `(err, req, res, next)`                           |
| Controllers   | `controllers/`    | Request parsing, ownership guards (`403`), model calls, explicit field whitelisting, HTTP response shaping              | Wrapped in `asyncHandler`; no local `try/catch` needed                                              |
| Domain / Data | `models/`         | Mongoose schemas, indexes, validation rules, virtuals, `pre`/`post` hooks, rollup statics                               | Naming: `<Singular>Model.js`                                                                        |
| Utilities     | `utils/`          | Shared helpers (`ErrorResponse`, `geocoder`, `sendMail`) and Zod 4 schemas (`utils/validators/`)                        | Avoid side-effect-only imports; keep external integrations isolated here                            |

### 3.3 Barrel exports

Every major directory exposes an `index.js` barrel. **All 6 barrels now use explicit named or namespaced exports** (the spread exports in `controllers/index.js` and `middleware/index.js` were replaced):

```mermaid
flowchart LR
    M["models/*.js"] --> MI["models/index.js (named)"]
    U["utils/*.js"] --> UI["utils/index.js (named)"]
    V["utils/validators/*.js"] --> VI["validators/index.js (namespaced)"]
    R["routes/*.js"] --> RI["routes/index.js (named)"]
    C["controllers/*.js"] --> CI["controllers/index.js (named)"]
    MW["middleware/*.js"] --> MWI["middleware/index.js (named)"]

    MI --> C
    UI --> C
    VI --> R
    MWI --> R
    CI -.->|"routes currently import files directly"| R
    RI --> I["index.js"]
```

| Barrel                      | Export style                                                                                                   | Collision risk |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------- |
| `models/index.js`           | Named (`{ Bootcamp, Course, Review, User }`)                                                                   | Safe           |
| `routes/index.js`           | Named (`{ authRoute, bootcampsRoute, ... }`)                                                                   | Safe           |
| `utils/index.js`            | Named (`{ ErrorResponse, geocoder, sendMail }`)                                                                | Safe           |
| `utils/validators/index.js` | Namespaced (`{ authValidator, bootcampValidator, ... }`)                                                       | Safe           |
| `controllers/index.js`      | Named (31 explicit exports across 5 controllers)                                                               | Safe           |
| `middleware/index.js`       | Named (`{ advancedResults, asyncHandler, protect, authorize, errorHandler, logger, requestLogger, validate }`) | Safe           |

> Note: route files currently import their matching controller module directly (e.g. `require("../controllers/bootcampsController")`).

### 3.4 Present but inactive artifacts

- `middleware/logger.js` — legacy `chalk`-migrated console logger, still exported from `middleware/index.js` (`index.js` now mounts `middleware/requestLogger.js`).
- `_data/seed.js` / `_data/bootcamp.js` — legacy Faker generators not referenced by `seeder.js`.
- `backup/`, `demo.js`, `CMD.txt`, empty `test/`, `.cursor/`, `.qodo/` — not part of the runtime application.

---

## 4. Request Lifecycle & Middleware Pipeline

### 4.1 End-to-end request flow

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> G1["1. trust proxy = 1"]
    G1 --> G2["2. express.json()"]
    G2 --> G3["3. cookie-parser"]
    G3 --> G4["4. requestLogger (skips test) + morgan 'short' (dev)"]
    G4 --> G5["5. bounded fileUpload (413 limitHandler)"]
    G5 --> G6["6. In-place mongoSanitize (body, params, headers, query)"]
    G6 --> G7["7. helmet 9"]
    G7 --> G8["8. Global rateLimit v8 (100 req / 10 min)"]
    G8 --> G9["9. hpp()"]
    G9 --> G10["10. cors (CORS_ORIGIN allowlist, credentials: true)"]
    G10 --> G11["11. express-session (+ connect-mongo if MONGO_URI & non-test)"]
    G11 --> G12["12. lusca.csrf() (skipped in development)"]
    G12 --> G13["13. express.static('public')"]
    G13 --> Match{"Route match?"}

    Match -->|"GET /"| Home["HTML Home Response"]
    Match -->|"GET /health"| Health["JSON Health Status"]
    Match -->|"GET /docs"| Docs["Swagger UI (docs/swagger.json)"]
    Match -->|"/api/v1/*"| ReqDB["requireDb -> Per-route MW: rateLimiter -> protect (jose) -> authorize -> validate (zod) -> advancedResults"]
    Match -->|"No match"| NotFound["JSON 404 Route not found"]

    ReqDB --> Ctrl["Controller (asyncHandler)"]
    Ctrl --> Model["Mongoose Model / External Service"]
    Model --> Resp["JSON Success Response"]
    ReqDB -->|"next(ErrorResponse)"| Err["errorHandler (4-arg)"]
    Ctrl -->|"throw / next(err)"| Err
    Err --> ErrLog["console.error structured JSON log (stack server-side only)"]
    ErrLog --> ErrResp["JSON { success: false, error, source? }"]
```

### 4.2 Global middleware ordering rules (`index.js`)

| Order | Middleware                                         | Key config                                                                                                                           | Why this position                                                                                                                                         |
| ----- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `app.set("trust proxy", 1)`                        | `1` hop                                                                                                                              | Populates `req.ip` safely behind a single proxy (Vercel) before rate limiting                                                                             |
| 2     | `express.json()`                                   | Defaults                                                                                                                             | Parses JSON body before sanitization/routes read `req.body`                                                                                               |
| 3     | `cookieParser()`                                   | Defaults                                                                                                                             | Populates `req.cookies` for `protect` and sessions                                                                                                        |
| 4     | `requestLogger`                                    | Structured JSON; skips `NODE_ENV === "test"`; `logged` guard prevents double-fire; redacts `authorization`, `cookie`, `x-csrf-token` | Emits one JSON log line per request with timing and status level                                                                                          |
| 5     | `morgan("short")`                                  | `NODE_ENV === "development"` only                                                                                                    | Dev HTTP access log                                                                                                                                       |
| 6     | `fileUpload(...)`                                  | `limits.fileSize = MAX_FILE_UPLOAD \|\| 1_000_000`, `abortOnLimit: true`, `useTempFiles: false`, JSON `413` `limitHandler`           | Rejects oversized uploads before buffering full payloads                                                                                                  |
| 7     | `mongoSanitize.sanitize(...)`                      | Mutates `body`, `params`, `headers`, `query` in place                                                                                | Express 5 exposes `req.query` as a getter; in-place mutation strips `$` / `.` operators safely                                                            |
| 8     | `helmet()`                                         | v9 defaults                                                                                                                          | Sets security headers before any response                                                                                                                 |
| 9     | `rateLimit(...)`                                   | Named import (v8); 100 req / 10 min; `limit: 100`; `standardHeaders: true`, `legacyHeaders: false`                                   | Uses safe default `req.ip` key (no spoofable `x-forwarded-for` custom key generator)                                                                      |
| 10    | `hpp()`                                            | Defaults                                                                                                                             | Deduplicates repeated query parameters                                                                                                                    |
| 11    | `cors(corsOptions)`                                | `CORS_ORIGIN` comma-separated allowlist, `credentials: true`; allows no-`Origin`; prod unset denies cross-origin browsers            | Answers preflight `OPTIONS` before auth/CSRF/routes                                                                                                       |
| 12    | `session(sessionOptions)`                          | `resave: false`, `saveUninitialized: false`, `proxy: true`, 14-day `httpOnly` cookie (`secure` in prod)                              | Uses encrypted `MongoStore` (`collectionName: "sessions"`, `crypto.secret`) outside `test` when `MONGO_URI` is set (or `TEST_USE_MONGO_STORE === "true"`) |
| 13    | `lusca.csrf()`                                     | Active when `NODE_ENV !== "development"`                                                                                             | Requires session from step 12; protects mutating methods via `GET /api/v1/auth/csrf-token`                                                                |
| 14    | `express.static(...)`                              | `./public`                                                                                                                           | Serves static assets before routers                                                                                                                       |
| 15    | `/`, `/health`, `requireDb` + `/api/v1/*`, `/docs` | `requireDb` skips `test`, unset `MONGO_URI`, connected state, and `/api/v1/auth/csrf-token`                                          | Keeps `/`, `/health`, `/docs`, `/csrf-token`, and 404s responsive even during DB outages                                                                  |
| 16    | JSON 404 handler                                   | `404 { success: false, error: "Route not found" }`                                                                                   | Uniform JSON envelope for unmatched routes                                                                                                                |
| 17    | `errorHandler`                                     | 4-arity middleware                                                                                                                   | Terminal error normalizer & JSON logger (omits `stack` from HTTP response)                                                                                |

### 4.3 Per-route middleware composition

Routes compose middleware locally, for example in `routes/bootcampsRoute.js`:

- Auth guards (`protect`, `authorize(...)`) run **before** controllers.
- `validate(idSchema, "params")`, `validate(radiusParamsSchema, "params")`, and `validate(bodySchema)` run Zod 4 `safeParse`, producing a `{ [path]: message }` map inside `ErrorResponse("Validation Error", 400, errors, property)` without mutating Express 5's `req.query`.
- Auth-sensitive routes in `routes/authRoute.js` prepend dedicated `express-rate-limit` v8 limiters ahead of `validate`.
- `routes/usersRoute.js` applies `router.use(protect)` and `router.use(authorize("admin"))` at the router level.

### 4.4 List query pipeline (`middleware/advancedResults.js`)

```mermaid
sequenceDiagram
    participant C as Client
    participant V as validate(querySchema, "query")
    participant AR as advancedResults(Model, populate)
    participant DB as MongoDB
    participant Ctrl as Controller

    C->>V: GET /api/v1/bootcamps?tuition[lte]=10000&select=name&sort=-createdAt&page=2&limit=10
    V->>AR: Valid query params
    AR->>AR: Clone req.query & mongoSanitize.sanitize(reqQuery)
    AR->>AR: Strip select, sort, page, limit
    AR->>AR: transformFilterOperators (nested keys only, skips prototype keys)
    AR->>AR: Sanitize select (block + tokens & password/reset fields)
    AR->>AR: Apply sort (default -createdAt), skip, limit (default 5, 1..50), populate, single .lean()
    par Concurrent execution
        AR->>DB: model.countDocuments(parsedQuery)
    and
        AR->>DB: query (find + options + .lean())
    end
    DB-->>AR: [total, results]
    AR->>AR: Compute totalPages & pagination { next, prev }
    AR->>Ctrl: Attach res.advancedResults & call next()
    Ctrl-->>C: 200 { success, total, totalPages, count, pagination, data }
```

### 4.5 Error handling & response envelope

`middleware/async.js` returns `Promise.resolve(fn(req, res, next)).catch(next)` so awaited middleware/handlers stay properly sequenced and rejections reach `middleware/error.js`. Every error writes a single structured JSON log line to `stderr` (`timestamp`, `level`, `message`, `name`, `code`, `stack`, `path`, `method`, `ip`, `source`, `validationErrors`), while HTTP responses omit `stack` (and omit `source` when null/undefined):

| Error condition                                                  | Status           | `error` payload                                                               |
| ---------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------- |
| Mongoose `CastError`                                             | `404`            | `"Resource Not Found"`                                                        |
| MongoDB duplicate key (`code === 11000`)                         | `400`            | `"Duplicate field value entered"`                                             |
| Mongoose `ValidationError`                                       | `400`            | Array of field validation messages                                            |
| Malformed JSON `SyntaxError` (`status === 400`, `"body" in err`) | `400`            | `"Invalid JSON payload"`                                                      |
| Payload too large (`413` / `entity.too.large`)                   | `413`            | `"Payload too large"` (or `fileUpload` limit message)                         |
| `ErrorResponse` from `validate` (Zod 4)                          | `400`            | `{ [fieldPath]: message }` map + `source` (`"body"` / `"params"` / `"query"`) |
| Unmatched route (404 handler)                                    | `404`            | `"Route not found"`                                                           |
| Custom `ErrorResponse`                                           | `err.statusCode` | `err.errors \|\| err.message`                                                 |
| Unhandled error                                                  | `500`            | `err.message \|\| "Server error"`                                             |

---

## 5. API Surface & Routing Architecture

### 5.1 Router mount tree

```mermaid
flowchart LR
    App["index.js"] -->|"GET /"| Home["Home HTML"]
    App -->|"/docs"| SW["Swagger UI"]
    App -->|"/api/v1/auth"| AR["authRoute"]
    App -->|"/api/v1/bootcamps"| BR["bootcampsRoute"]
    App -->|"/api/v1/courses"| CR["coursesRoute"]
    App -->|"/api/v1/reviews"| RR["reviewsRoute"]
    App -->|"/api/v1/users"| UR["usersRoute (admin only)"]

    BR -->|"/:bootcampId/courses"| CRNested["coursesRoute (mergeParams: true)"]
    BR -->|"/:bootcampId/reviews"| RRNested["reviewsRoute (mergeParams: true)"]
```

### 5.2 Complete endpoint matrix

| Group         | Method & Path                                                                | Auth / Role                                  | Validation                          | Rate limit  | Controller                                             | Success status                  |
| ------------- | ---------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------- | ----------- | ------------------------------------------------------ | ------------------------------- |
| **Auth**      | `POST /api/v1/auth/register`                                                 | Public (forces role `"user"`)                | `registerSchema`                    | 10 / 10 min | `register`                                             | `200` + cookie                  |
|               | `POST /api/v1/auth/login`                                                    | Public                                       | `loginSchema`                       | 10 / 10 min | `login`                                                | `200` + cookie                  |
|               | `GET /api/v1/auth/logout`                                                    | Public (no `protect`)                        | —                                   | global      | `logout`                                               | `200` (clears cookie)           |
|               | `GET /api/v1/auth/csrf-token`                                                | Public                                       | —                                   | global      | `getCsrfToken`                                         | `200` `{ success, csrfToken }`  |
|               | `GET /api/v1/auth/me`                                                        | `protect`                                    | —                                   | global      | `getMe`                                                | `200`                           |
|               | `PUT /api/v1/auth/updatedetails`                                             | `protect`                                    | `updateDetailsSchema`               | global      | `updateDetails`                                        | `200`                           |
|               | `PUT /api/v1/auth/updatepassword`                                            | `protect`                                    | `updatePasswordSchema`              | global      | `updatePassword`                                       | `200` + new cookie              |
|               | `POST /api/v1/auth/forgotpassword`                                           | Public (anti-enumeration)                    | `forgotPasswordSchema`              | 5 / 15 min  | `forgotPassword`                                       | `200`                           |
|               | `PUT /api/v1/auth/resetpassword/:resettoken`                                 | Public (token-gated)                         | `resetPasswordSchema`               | 10 / 15 min | `resetPassword`                                        | `200` + cookie                  |
| **Ops**       | `GET /health`                                                                | Public                                       | —                                   | global      | inline                                                 | `200` `{ success, status, db }` |
| **Bootcamps** | `GET /api/v1/bootcamps`                                                      | Public                                       | `querySchema`                       | global      | `getBootcamps` (`advancedResults` + `courses` virtual) | `200`                           |
|               | `GET /api/v1/bootcamps/radius/:zipcode/:distance`                            | Public                                       | `radiusParamsSchema`, `querySchema` | global      | `getBootcampsInRadius`                                 | `200`                           |
|               | `GET /api/v1/bootcamps/:id`                                                  | Public                                       | `idSchema`                          | global      | `getBootcamp`                                          | `200`                           |
|               | `POST /api/v1/bootcamps`                                                     | `admin`, `publisher`                         | `bootcampSchema`                    | global      | `creteBootcamp`                                        | `201`                           |
|               | `PUT /api/v1/bootcamps/:id`                                                  | `admin`, `publisher` (owner, `403`)          | `idSchema`, `bootcampSchema`        | global      | `updateBootcamp`                                       | `200`                           |
|               | `DELETE /api/v1/bootcamps/:id`                                               | `admin`, `publisher` (owner, `403`)          | `idSchema`                          | global      | `deleteBootcamp`                                       | `200`                           |
|               | `PUT /api/v1/bootcamps/:id/photo`                                            | `admin`, `publisher` (owner, `403`)          | `idSchema`                          | global      | `bootcampPhotoUpload`                                  | `200`                           |
| **Courses**   | `GET /api/v1/courses` & `/bootcamps/:bootcampId/courses`                     | Public                                       | `querySchema`                       | global      | `getCourses` (`advancedResults` when unnested)         | `200`                           |
|               | `GET /api/v1/courses/:id`                                                    | Public                                       | `idSchema`                          | global      | `getCourse`                                            | `200`                           |
|               | `POST /api/v1/bootcamps/:bootcampId/courses` _(unnested POST returns `400`)_ | `admin`, `publisher` (bootcamp owner, `403`) | `createCourseSchema`                | global      | `addCourse`                                            | `201`                           |
|               | `PUT /api/v1/courses/:id`                                                    | `admin`, `publisher` (owner, `403`)          | `idSchema`, `updateCourseSchema`    | global      | `updateCourse`                                         | `200`                           |
|               | `DELETE /api/v1/courses/:id`                                                 | `admin`, `publisher` (owner, `403`)          | `idSchema`                          | global      | `deleteCourse`                                         | `200`                           |
| **Reviews**   | `GET /api/v1/reviews` & `/bootcamps/:bootcampId/reviews`                     | Public                                       | `querySchema`                       | global      | `getReviews` (`advancedResults` when unnested)         | `200`                           |
|               | `GET /api/v1/reviews/:id`                                                    | Public                                       | `idSchema`                          | global      | `getReview`                                            | `200`                           |
|               | `POST /api/v1/bootcamps/:bootcampId/reviews` _(unnested POST returns `400`)_ | `admin`, `user`                              | `createReviewSchema`                | global      | `addReview`                                            | `201`                           |
|               | `PUT /api/v1/reviews/:id`                                                    | `admin`, `user` (owner, `403`)               | `idSchema`, `updateReviewSchema`    | global      | `updateReview`                                         | `200`                           |
|               | `DELETE /api/v1/reviews/:id`                                                 | `admin`, `user` (owner, `403`)               | `idSchema`                          | global      | `deleteReview`                                         | `200`                           |
| **Users**     | `GET /api/v1/users`                                                          | `admin`                                      | `querySchema`                       | global      | `getUsers` (`advancedResults`)                         | `200`                           |
|               | `POST /api/v1/users`                                                         | `admin`                                      | `createUserSchema`                  | global      | `createUser` (strips `password`/reset fields)          | `201`                           |
|               | `GET /api/v1/users/:id`                                                      | `admin`                                      | `idSchema`                          | global      | `getUser`                                              | `200`                           |
|               | `PUT /api/v1/users/:id`                                                      | `admin` (no self-demotion)                   | `idSchema`, `updateUserSchema`      | global      | `updateUser`                                           | `200`                           |
|               | `DELETE /api/v1/users/:id`                                                   | `admin` (no self-delete)                     | `idSchema`                          | global      | `deleteUser`                                           | `200`                           |

> Notes: `POST /api/v1/courses` and `POST /api/v1/reviews` explicitly return `400 "Bootcamp ID is required"` when `req.params.bootcampId` is absent. Controller comments on `GET /radius` and `PUT /resetpassword` are corrected to `@access Public`.

---

## 6. Data Architecture & Domain Model

### 6.1 Entity-relationship diagram (current)

```mermaid
erDiagram
    USER ||--o{ BOOTCAMP : "owns (1 max for non-admin)"
    USER ||--o{ COURSE : "owns"
    USER ||--o{ REVIEW : "writes"
    BOOTCAMP ||--o{ COURSE : "offers (cascade delete)"
    BOOTCAMP ||--o{ REVIEW : "receives (cascade delete)"

    USER {
        ObjectId _id PK
        String name
        String email UK
        String role "user | publisher | admin"
        String password "select: false (bcrypt)"
        String resetPasswordToken "select: false (sha256)"
        Date resetPasswordExpire "select: false (+10 min)"
        Date createdAt
        Date updatedAt
    }

    BOOTCAMP {
        ObjectId _id PK
        String name
        String slug "indexed, generated pre-save & on name update"
        String description
        String website
        String phone
        String email
        String address "cleared after geocode"
        GeoPoint location "2dsphere coordinates"
        StringArray careers "enum"
        Number averageRating "derived from Review"
        Number averageCost "derived from Course"
        String photo "default: 'no-photo.jpg'"
        Boolean housing
        Boolean jobAssistance
        Boolean jobGuarantee
        Boolean acceptGi
        ObjectId user FK "indexed"
        Date createdAt
        Date updatedAt
    }

    COURSE {
        ObjectId _id PK
        String title
        String description
        String weeks
        Number tuition
        String minimumSkill "beginner | intermediate | advanced"
        Boolean scholarshipsAvailable "default: false"
        ObjectId bootcamp FK "indexed"
        ObjectId user FK "indexed"
        Date createdAt
        Date updatedAt
    }

    REVIEW {
        ObjectId _id PK
        String title
        String text
        Number rating "1..10"
        ObjectId bootcamp FK "indexed, UK with user"
        ObjectId user FK "indexed, UK with bootcamp"
        Date createdAt
        Date updatedAt
    }

    SESSIONS {
        String _id PK
        String session "encrypted by connect-mongo"
        Date expires "TTL 14 days (autoRemove: native)"
    }
```

### 6.2 Indexes, hooks & derived rollups

| Model      | Indexes                                                                      | Hooks & Statics                                                                                                                                                                      | Side effects                                                                                       |
| ---------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `User`     | Unique on `email`                                                            | `pre("save")` bcryptjs 3 salt (10) + hash; `async getSignedJwtToken()` (`jose` HS256), `matchPassword()`, `getResetPasswordToken()` (20 random bytes, SHA-256 stored, 10-min expiry) | `timestamps: true` (`createdAt`/`updatedAt`); RFC-friendly email regex matching Zod `z.email()`    |
| `Bootcamp` | `2dsphere` on `location.coordinates`; index on `user`; index on `slug`       | `pre("save")` slugify (`isNew \|\| isModified("name")`) + fail-open geocode (clears `address`); `pre("deleteOne")` (`document: true`); virtual `courses`                             | Deleting a bootcamp cascades to both `Course.deleteMany` and `Review.deleteMany` via `Promise.all` |
| `Course`   | Indexes on `bootcamp` and `user`                                             | `statics.getAverageCost(bootcampId)`; `post("save")` & `post("deleteOne")` (`document: true`)                                                                                        | `$avg` tuition rounded up to nearest 10; `$unset`s `averageCost` when last course is removed       |
| `Review`   | Indexes on `bootcamp` and `user`; unique compound `{ bootcamp: 1, user: 1 }` | `statics.getAverageRating(bootcampId)`; `post("save")` & `post("deleteOne")` (`document: true`)                                                                                      | `$avg` rating rounded to 3 decimals; `$unset`s `averageRating` when last review is removed         |

Because delete hooks use `{ document: true, query: false }`, controllers load the document and invoke `doc.deleteOne()` rather than `findByIdAndDelete()`. `updateBootcamp` preserves `.select("user").lean()` ownership checks while regenerating `slug` when `name` is provided and re-geocoding fail-open when `address` is provided.

### 6.3 Performance & data seeding

- **Read paths:** `getBootcamp`, `getBootcampsInRadius`, `getCourse`, `getCourses` (nested), `getReview`, `getReviews` (nested), `getUser`, `getMe`, `protect`, and `advancedResults` all chain `.lean()`.
- **Minimal projections:** Existence and pre-update ownership checks select only `_id` or `user` with `.lean()`.
- **Concurrency:** `advancedResults` executes `countDocuments` and `find` concurrently via `Promise.all`; `seeder.js` purges all 4 collections concurrently via `Promise.all`.
- **Seeding (`seeder.js`):** Imports `_data/*.json` sequentially in dependency order (`users` → `bootcamps` → `courses` → `reviews`) using `{ aggregateErrors: true }`, halting downstream batches on the first error. Under `--test` / `-t` / `NODE_ENV=test`, it targets `MONGO_URI_TEST` and stubs `geocoder.geocode` to avoid external API calls.

---

## 7. Authentication, Authorization & Security

### 7.1 Auth & RBAC flow

```mermaid
sequenceDiagram
    participant C as Client
    participant P as protect #40;middleware/auth.js#41;
    participant DB as MongoDB
    participant A as authorize#40;...roles#41;
    participant Ctrl as Controller

    C->>P: Authorization: Bearer JWT OR Cookie: token=JWT
    alt Missing token
        P-->>C: 401 Not Authorized
    else Token present
        P->>P: jwtVerify(token, secret, { algorithms: ["HS256"] }) (jose)
        alt Invalid or expired
            P-->>C: 401 Not Authorized
        else Valid signature
            P->>DB: User.findById(payload.id).lean()
            alt User deleted / missing
                P-->>C: 401 Not Authorized (orphan JWT blocked)
            else User found
                P->>P: req.user = user, req.user.id = user._id.toString()
                P->>A: next()
                alt req.user.role not in allowed roles
                    A-->>C: 403 User Role X is Not Authorized
                else Role allowed
                    A->>Ctrl: next() -> ownership check (where applicable)
                end
            end
        end
    end
```

### 7.2 Security controls matrix

| Layer            | Control                       | Implementation                                                                                                                                                                                                                                            |
| ---------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets          | Production startup check      | Single consolidated check in `index.js` throws on boot in `production` if `SESSION_SECRET`, `JWT_SECRET`, or `MONGO_URI` is missing or if secrets are `< 32` chars; dev/test receive placeholders                                                         |
| Passwords        | Hashing & complexity          | `bcryptjs` 3 (cost 10) in `UserModel`; Zod 4 `passwordRegex` (≥6 chars, upper, lower, digit, special char) on register, reset, update password                                                                                                            |
| JWT & Sessions   | Auth & CSRF cookies           | `jose` HS256 JWT (`algorithms: ["HS256"]`, `console.log(decoded)` removed); JWT cookie: `httpOnly`, `sameSite: "strict"`, `path: "/"`, `secure` in prod. Session cookie: `httpOnly`, 14-day `maxAge`, `secure` in prod, `connect-mongo` crypto encryption |
| CSRF             | Synchronizer token            | `lusca.csrf()` enabled whenever `NODE_ENV !== "development"`; token exposed at `GET /api/v1/auth/csrf-token`                                                                                                                                              |
| Rate limiting    | Global + Auth                 | `express-rate-limit` v8 named `rateLimit` under `trust proxy: 1` (no custom XFF keyGenerator). Global: 100 / 10 min (`index.js`). Auth (`authRoute.js`): register 10 / 10 min, login 10 / 10 min, forgot-password 5 / 15 min, reset-password 10 / 15 min  |
| Input validation | Zod 4 schemas                 | `validate(schema, property)` on `body`, `params`, `query`; 24-char hex ObjectIds; `http:`/`https:` URL check; `radiusParamsSchema` bounds                                                                                                                 |
| Injection & HTTP | Hardening                     | In-place `express-mongo-sanitize`, safe nested-key-only `transformFilterOperators` + blocked `+password` selection in `advancedResults.js`, `helmet` 9, `hpp`, `CORS_ORIGIN` allowlist                                                                    |
| Mass assignment  | Explicit field whitelisting   | `register` forces role `"user"`; controllers whitelist fields on create/update and set `user`/`bootcamp` server-side; `usersController.createUser` strips `password` and reset fields                                                                     |
| Ownership & RBAC | Role + owner checks           | `authorize(...)` and controller ownership checks (`doc.user?.toString() !== req.user.id && req.user.role !== "admin"`) both return **`403`**                                                                                                              |
| Account safety   | Enumeration & lockout         | `forgotPassword` returns generic `200` for unknown emails and builds URL from `APP_URL` or bare `config.hostname`; `usersController` blocks admin self-demotion and self-delete                                                                           |
| File uploads     | Allowlist, bounds & traversal | `express-fileupload` `413` size cap (`MAX_FILE_UPLOAD \|\| 1_000_000`), strict MIME allowlist (rejects `image/svg+xml`), extension allowlist, `path.basename`, `path.resolve` confinement, recursive `mkdir`, `await file.mv(uploadPath)`                 |
| Logging & errors | Redaction & no stack leak     | `requestLogger` redacts `authorization`, `cookie`, `x-csrf-token`, and sensitive keys (skips `test`); `errorHandler` logs `stack` server-side only                                                                                                        |

> `xss-clean` was removed from `package.json` and `index.js`. API responses are JSON-only (no server-side HTML rendering of user input), paired with `helmet` 9 headers.

---

## 8. External Integrations & Failure Modes

| Integration                    | Module                               | Failure / resilience behavior                                                                                                                                                                                                                                                                                                                                                                                   | Operational caveats                                                                                                              |
| ------------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Geocoding (LocationIQ default) | `utils/geocoder.js`                  | Module-level promise queue enforces a `600 ms` gap between calls, retries up to `3` attempts on transient HTTP statuses (`408, 425, 429, 500, 502, 503, 504`) and socket/DNS codes (`ECONNRESET`, `ETIMEDOUT`, etc.) with linear backoff capped at `5000 ms`. `BootcampModel.pre("save")` is **fail-open** (logs warning, retains raw `address`, still saves). `getBootcampsInRadius` returns `404` when empty. | Single-process queue does not coordinate across serverless instances or horizontal replicas                                      |
| SMTP Email                     | `utils/sendMail.js`                  | Creates a Nodemailer 10 transporter per call with numeric `port`, `secure: port === 465`, and connection/greeting/socket timeouts. On send failure in `forgotPassword`, clears reset tokens and returns `500`.                                                                                                                                                                                                  | Reset URL uses `APP_URL` or strips any protocol/trailing slash from `config/config.json` `hostname` (`bootcamps.vercel.app`)     |
| Local File Upload              | `controllers/bootcampsController.js` | Validates strict image MIME/extension/size (`413` middleware cap + `400` controller check), auto-creates `FILE_UPLOAD_PATH` with `fs.promises.mkdir(..., { recursive: true })`, enforces `path.resolve` confinement, saves with `await file.mv(uploadPath)`.                                                                                                                                                    | Local disk is ephemeral on serverless hosts (Vercel) — migrate to S3-compatible object storage for persistent production uploads |
| MongoDB Session Store          | `index.js` (`connect-mongo`)         | Enabled outside `test` when `MONGO_URI` is set (or `TEST_USE_MONGO_STORE === "true"`); `ttl: 14d`, `autoRemove: "native"`, encrypted via `SESSION_SECRET`.                                                                                                                                                                                                                                                      | Falls back to Express's in-memory `MemoryStore` in `test` (or if `MONGO_URI` is unset)                                           |

---

## 9. Configuration, Runtime Modes & Deployment

### 9.1 Environment variables

| Group          | Variables                                                                          | Required in prod                              | Notes                                                                                             |
| -------------- | ---------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Runtime        | `NODE_ENV`, `PORT`                                                                 | No                                            | `PORT` defaults to `5000` in code (`.env` commonly sets `4444`)                                   |
| Database       | `MONGO_URI`, `MONGO_URI_TEST`, `TEST_USE_MONGO_STORE`                              | `MONGO_URI`                                   | `db/db.js` falls back to `mongodb://127.0.0.1:27017/bnodeapi_test` in `test`                      |
| Auth & Session | `JWT_SECRET`, `JWT_EXPIRE`, `JWT_COOKIE_EXPIRE`, `SESSION_SECRET`                  | `JWT_SECRET`, `SESSION_SECRET` (`>=32` chars) | Dev/test fallback placeholders in `index.js`                                                      |
| CORS & URLs    | `CORS_ORIGIN`, `APP_URL`                                                           | Recommended                                   | `CORS_ORIGIN` comma-separated allowlist; `APP_URL` overrides bare `config/config.json` `hostname` |
| Geocoder       | `GEOCODER_PROVIDER`, `GEOCODER_API_KEY`                                            | Feature-dependent                             | Default provider setup expects LocationIQ                                                         |
| Uploads        | `FILE_UPLOAD_PATH`, `MAX_FILE_UPLOAD`                                              | Feature-dependent                             | Defaults `./public/uploads` and `1_000_000` bytes                                                 |
| Mail           | `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASSWORD`, `FROM_EMAIL`, `FROM_NAME` | Feature-dependent                             | Required for password-reset emails                                                                |

### 9.2 `NODE_ENV` behavior matrix

| Behavior                                                | `development`                 | `test`                                             | `production`                                  |
| ------------------------------------------------------- | ----------------------------- | -------------------------------------------------- | --------------------------------------------- |
| `connectDB()` auto-run in `index.js`                    | Yes (`MONGO_URI`, cached)     | **No** (tests connect themselves)                  | Yes (`MONGO_URI`, cached + `requireDb`)       |
| Missing/short `JWT_SECRET`/`SESSION_SECRET`/`MONGO_URI` | Uses dev placeholders         | Uses dev placeholders                              | **Throws on boot** (`>=32` chars for secrets) |
| `requestLogger`                                         | Enabled                       | **Skipped**                                        | Enabled                                       |
| `morgan("short")`                                       | Enabled                       | Disabled                                           | Disabled                                      |
| `CORS_ORIGIN` unset                                     | Allows all                    | Allows all                                         | Denies cross-origin browser requests          |
| `lusca.csrf()`                                          | **Disabled**                  | Enabled                                            | Enabled                                       |
| Session store                                           | `MongoStore` (if `MONGO_URI`) | `MemoryStore` (unless `TEST_USE_MONGO_STORE=true`) | `MongoStore`                                  |
| Auth & session cookie `secure`                          | `false`                       | `false`                                            | `true`                                        |

### 9.3 Deployment topologies & CI

- **Standalone Node (`npm start`):** Runs `node src/server.js`, which binds `PORT` and attaches graceful shutdown handlers for `SIGTERM`, `SIGINT`, and `unhandledRejection` (closes HTTP server and Mongoose connection, with a 10s forced exit timer).
- **Vercel (`vercel.json`):** Uses v2 `builds` (`@vercel/node` targeting `./index.js` with `"includeFiles": "src/web/home/**"`) and `routes` forwarding `/(.*)` to `/`. Root `index.js` re-exports `src/app.js`; `src/infrastructure/db/mongoose.js` caches `{ conn, promise, url }` on `global.__mongooseConn`, and `requireDb` connects lazily on `/api/v1/*` routes (skipping `/`, `/docs-assets/*`, `/health`, `/ready`, `/api/v1/auth/csrf-token`, and 404s). Local disk (`./public/uploads`) remains ephemeral on serverless.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** Runs on `push`/`pull_request` to `["main", "SOURAV", "v2"]` across Node `["22.x", "24.x"]` with `services: mongo:8` (healthchecked), `MONGOMS_DISABLE_POSTINSTALL: "1"`, `npm ci`, Prettier check (`index.js src/ scripts/ tests/`), `npm audit --omit=dev --audit-level=high`, `npm test`, and a safely gated Vercel deploy job on `main` (skips cleanly when secrets are unset).

---

## 10. Testing & Quality Architecture

- **Framework:** **Vitest `^5.1.2`** (`5.1.2`) + Supertest `^7.3.2` (`7.3.2`), run via `npm test` (`vitest run`) and `npm run test:watch` (`vitest`).
- **Configuration:** `vitest.config.mjs` defines two projects: `unit` (`tests/unit/**/*.test.js`, parallel, `maxWorkers: 4`) and `integration` (`tests/integration/*.test.js`, serial, `globalSetup: ["./tests/globalSetup.mjs"]`, `testTimeout`/`hookTimeout: 30000`).
- **Database provisioning:** `tests/globalSetup.mjs` respects `MONGO_URI_TEST` when explicitly set (CI `services: mongo:8`) and otherwise starts `mongodb-memory-server@12.1.0` automatically.
- **CJS mocking:** `tests/helpers/cjsMock.js` mocks/restores `require.cache` modules safely under Vitest 5 (matching `src/` modules, `scripts/seeder.js`, and root `index.js`).
- **Suite status:** **82/82 test files (`74` unit + `8` integration), 273/273 tests passing, 0 failed (`26.16s`)**.
- **Formatting:** Prettier `3.10.3` (`npm run format`; checked in CI on `index.js src/ scripts/ tests/`).

---

## 11. Resolved & Remaining Technical Debt

Previously identified high/medium/low defects **now fixed**: `config.hostname` double-protocol URL, spoofable `x-forwarded-for` rate-limit key, `npm audit` critical/high advisories (`0` prod vulns), `scholarshipAvailable` → `scholarshipsAvailable`, `Review` cascade delete, `updateBootcamp` re-slugify & re-geocode, `User` `timestamps: true` & RFC-friendly email regex, `createUser` stripping `password`, `./public/uploads` auto-creation & SVG rejection & `413` cap, `CORS_ORIGIN` allowlist, `console.log(decoded)` leak, `advancedResults` operator-in-value & `+password` projection & duplicate `.lean()`, `Bootcamp.photo` default `"no-photo.jpg"`, `Bootcamp.slug` index, `POST /courses` & `POST /reviews` `201`, ownership `403`, `index.js` dead code & `xss-clean`, `requestLogger` wired (with double-fire fix & redaction), spread barrels replaced, `license: "MIT"`, `.env.example` scrubbed, `.nvmrc` added, graceful shutdown active, `middleware/async.js` `return`, route doc comments, and Jest → Vitest migration (`80/80` green).

### Remaining open items (low / structural)

| Severity   | Area                | Finding                                                                                                                                                                                                                                                                                                                                            | Location                                                                                                     |
| ---------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Medium** | Serverless storage  | Local filesystem uploads (`./public/uploads`) are ephemeral on Vercel; migrate to S3-compatible object storage in v2.                                                                                                                                                                                                                              | `controllers/bootcampsController.js`                                                                         |
| **Low**    | Naming / API        | Controller export retains legacy spelling `creteBootcamp`; `PUT /bootcamps/:id` still requires full schema (not `PATCH`).                                                                                                                                                                                                                          | `controllers/bootcampsController.js`, `routes/bootcampsRoute.js`                                             |
| **Low**    | Pagination          | Nested routes (`GET /bootcamps/:bootcampId/courses`, `/reviews`) and radius search are unpaginated.                                                                                                                                                                                                                                                | `controllers/coursesController.js`, `controllers/reviewsController.js`, `controllers/bootcampsController.js` |
| **Low**    | Auth / Schema       | `GET /logout` skips `protect`; `POST /users` omits password complexity rule; `Bootcamp.address` stays saved on fail-open geocode failure; `Bootcamp` `careers` enum is applied at array level; `Course.weeks` is a `String`; `reviews.bootcamp_1` index is redundant with compound unique index; derived rollups swallow errors via `console.log`. | `routes/authRoute.js`, `models/*`, `utils/validators/userValidator.js`                                       |
| **Low**    | Dev audit & cleanup | `npm audit` shows 2 moderate dev-only advisories (`nodemon` → `minimatch`); Mongoose 9 logs a non-blocking `validateSync()` deprecation warning in 2 test files; stray files (`backup/`, `demo.js`, `CMD.txt`, empty `test/`, `.cursor/`, `.qodo/`) and `utils/csrf/verify_csrf.test.js` remain; `package.json` lacks `description`.               | Repo-wide                                                                                                    |

---

## 12. Planned Evolution **[PLANNED]**

> **Status: [PLANNED] / Draft — NOT implemented.** All dependency upgrades, `jose`/`zod`/`chalk` swaps, and CI/Vitest migrations previously listed here are **complete** (see [docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md)). The remaining planned initiative is the 9-stage **Bootcamp Lifecycle Platform**.

### Bootcamp Lifecycle Platform ([docs/SYSTEM_DESIGN.md](./docs/SYSTEM_DESIGN.md), [docs/PRD_BOOTCAMP_LIFECYCLE.md](./docs/PRD_BOOTCAMP_LIFECYCLE.md)) **[PLANNED]**

Evolves the API from a 4-collection directory into a 9-stage student lifecycle engine (`application` → `assessment` → `onboarding` → `training` → `assignments` → `projects` → `code_reviews` → `final_evaluation` → `career_support` → `graduated`):

```mermaid
flowchart TD
    Clients["Student / Instructor / Mentor / Career Coach / Admin Clients"] --> MW["Middleware Pipeline"]
    MW --> Routes["Routes (/api/v1/*)"]
    Routes --> Ctrls["Thin Controllers"]
    Ctrls --> Svc["Service Layer (NEW): lifecycle, grading, progress, audit, notification"]
    Svc --> Domain["Domain Layer (NEW): stageMachine, gates, policies"]
    Svc -->|"Multi-doc MongoDB transactions"| DB[("MongoDB Replica Set: 4 Core + 15 Lifecycle Collections")]
    Svc -.->|"Post-commit best-effort"| Mail["SMTP / Queue (BullMQ)"]
    Svc -.->|"v2 uploads"| S3["Object Storage (S3-compatible)"]
```

**Remaining prerequisites before building Phase 0+ [PLANNED]:**

1. Relax the one-bootcamp-per-publisher limit in `creteBootcamp` (conflicts with multi-cohort operations).
2. Run dev/prod MongoDB as a **replica set** (Atlas already provides one) — required for multi-document transactions.
3. Add **4 new roles** (`student`, `instructor`, `mentor`, `career_coach`) alongside cohort-scoped authorization.
4. Adopt S3-compatible object storage for uploads on serverless hosting, and scheduled jobs (`node-cron` or BullMQ) for reminders and SLA checks when Phase 6 begins.

---

## 13. Key Architectural Decisions

| Decision                     | Choice                                               | Rationale / Trade-off                                                                                                                                    |
| ---------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Module system                | CommonJS                                             | Native compatibility with existing tooling, Vitest 5 CJS helpers, and CJS-exporting packages (`jose@5`, `chalk@4`, `zod@4`).                             |
| Application shape            | Layered MVC monolith                                 | Simple deployment and low boilerplate for 4 domain entities; cross-entity rules will warrant `services/` when lifecycle work starts.                     |
| Express 5 query sanitization | In-place `mongoSanitize.sanitize()`                  | Express 5 defines `req.query` as a getter, breaking middleware that reassigns `req.query = ...`.                                                         |
| Session & CSRF               | `express-session` + `connect-mongo` + `lusca.csrf()` | Avoids `MemoryStore` leaks and works across stateless Vercel instances outside `development`/`test`.                                                     |
| Auth verification            | `jose` HS256 JWT + DB `.lean()` re-fetch             | Pins `algorithms: ["HS256"]` and prevents orphaned JWTs from authorizing deleted accounts.                                                               |
| Read performance             | `.lean()` + `Promise.all`                            | Reduces Mongoose hydration overhead on read endpoints and halves round-trip latency on paginated lists.                                                  |
| Geocoding failure mode       | Serialized queue + retry + fail-open save            | Protects against LocationIQ rate limits and avoids failing bootcamp creation during third-party outages; leaves raw `address` intact if geocoding fails. |
| Test runner                  | Vitest 5 (`vitest.config.mjs`)                       | Eliminates Jest/Babel dependency bloat (18 dev advisories removed) and avoids the Jest VM `mongod 9.0.8` handshake failure.                              |

---

## 14. Companion Documentation

| Document                                                             | Scope                                                                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [README.md](./README.md)                                             | Quick start, scripts, env summary, high-level API overview                                  |
| [docs/API_REFERENCE.md](./docs/API_REFERENCE.md)                     | Request/response examples and endpoint details                                              |
| [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md)                 | Detailed Mongoose schema & validation audit                                                 |
| [docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md)                       | Applied dependency upgrades, `0` prod vulns, `jose`/`zod`/`chalk` swaps, Vitest 5 migration |
| [docs/PROJECT_FLOW.md](./docs/PROJECT_FLOW.md)                       | Detailed request/data flow diagrams (current + proposed)                                    |
| [docs/PROJECT_STRUCTURE.md](./docs/PROJECT_STRUCTURE.md)             | Directory inventory and structural audit                                                    |
| [docs/SETUP_AND_CONFIGURATION.md](./docs/SETUP_AND_CONFIGURATION.md) | Local setup and configuration guide                                                         |
| [docs/SYSTEM_DESIGN.md](./docs/SYSTEM_DESIGN.md)                     | Deep design spec for the proposed lifecycle architecture                                    |
| [docs/PRD_BOOTCAMP_LIFECYCLE.md](./docs/PRD_BOOTCAMP_LIFECYCLE.md)   | Product requirements for the 9-stage bootcamp lifecycle                                     |
| [docs/PRODUCT_OVERVIEW.md](./docs/PRODUCT_OVERVIEW.md)               | Product vision and roadmap summary                                                          |
| [docs/swagger.json](./docs/swagger.json)                             | OpenAPI spec served at `/docs`                                                              |
