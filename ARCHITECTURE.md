# Architecture

| Field | Value |
| --- | --- |
| System | `bootcamp-api` (`apiNodeJS`) — DevCamper REST API |
| Architecture style | Layered MVC monolith (Express 5 + MongoDB/Mongoose 9) |
| Module system | CommonJS (`type` unset in `package.json`) |
| Runtime | Node.js `>=20.15.0` (target `>=22.18.0` if upgrading `helmet` 9 / Babel 8) |
| Base API | `/api/v1` · Swagger UI at `/docs` |
| Deployment target | Standalone Node (`node index.js`) or Vercel serverless (`@vercel/node`) |
| Status | As-is architecture verified against source · planned changes marked **[PLANNED]** |
| Owner | SOURAV ROY |
| Last updated | 2026-12-20 |

> **Scope & truthfulness note.** Sections 1–10 describe the repository **as it actually runs today**, verified directly against source files (including several discrepancies where existing docs or comments disagree with the code). Section 11 summarizes **[PLANNED]** evolutions documented in [docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md), [docs/SYSTEM_DESIGN.md](./docs/SYSTEM_DESIGN.md), and [docs/PRD_BOOTCAMP_LIFECYCLE.md](./docs/PRD_BOOTCAMP_LIFECYCLE.md).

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

- **Identity & Auth:** Registration, login, logout, profile & password updates, email-based password reset (SHA-256 hashed 10-minute tokens), JWT issuance (Bearer header + `httpOnly` cookie), CSRF token endpoint.
- **Bootcamps:** CRUD, one-bootcamp-per-publisher rule (admins exempt), server-side geocoding on create, geospatial radius lookup (`$geoWithin` / `$centerSphere`), validated image upload to local disk.
- **Courses:** Global and bootcamp-nested CRUD, automatic `averageCost` rollup onto the parent `Bootcamp`.
- **Reviews:** Global and bootcamp-nested CRUD, unique `(bootcamp, user)` constraint, automatic `averageRating` rollup onto the parent `Bootcamp`.
- **Users:** Admin-only CRUD with self-demotion and self-delete protections.
- **Querying & Docs:** Shared `advancedResults` middleware (filter, operator rewrite, field projection, sort, pagination capped at 50) and OpenAPI/Swagger UI served from `docs/swagger.json`.

### Key architectural characteristics

- **Single deployable process** exporting the Express `app` from `index.js` so both `node index.js`, Vercel (`@vercel/node`), and Supertest import the same application instance.
- **No service layer and no database transactions today.** Request handlers in `controllers/` call Mongoose models directly; cross-collection consistency relies on Mongoose document hooks (`pre("save")`, `pre("deleteOne")`, `post("save")`, `post("deleteOne")`).
- **Centralized error boundary.** Controllers wrap async handlers in `middleware/async.js`, forwarding thrown errors and rejections to `middleware/error.js`.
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
├── index.js                  # Entry point: env validation, DB connect, global middleware, routes, Swagger, error handler, guarded listen
├── seeder.js                 # CLI fixture loader/purger (-i | -d, optional --test / -t)
├── package.json              # Scripts, engines (>=20.15.0), CommonJS (no "type": "module")
├── vercel.json               # Serverless build config (@vercel/node -> ./index.js)
├── jest.config.js            # testEnvironment: "node", verbose: true, forceExit: true
├── babel.config.json         # @babel/preset-env + module-resolver (glob root is inert)
├── config/
│   └── config.json           # { "hostname": "https://bootcamps.vercel.app" } (used by authController.forgotPassword)
├── db/
│   ├── db.js                 # connectDB() selecting MONGO_URI vs MONGO_URI_TEST
│   └── index.js              # Re-exports connectDB
├── routes/                   # 5 Express routers + index.js barrel
│   ├── authRoute.js          # /api/v1/auth (+ 4 auth-specific rate limiters)
│   ├── bootcampsRoute.js     # /api/v1/bootcamps (mounts nested coursesRoute & reviewsRoute)
│   ├── coursesRoute.js       # /api/v1/courses and /:bootcampId/courses (mergeParams: true)
│   ├── reviewsRoute.js       # /api/v1/reviews and /:bootcampId/reviews (mergeParams: true)
│   ├── usersRoute.js         # /api/v1/users (global protect + authorize("admin"))
│   └── index.js
├── controllers/              # 5 controller modules + spread index.js barrel
├── middleware/               # auth, validate, advancedResults, async, error, logger, (unused) requestLogger, index.js
├── models/                   # BootcampModel, CourseModel, ReviewModel, UserModel + index.js barrel
├── utils/
│   ├── ErrorResponse.js      # Custom Error carrying statusCode, errors, source
│   ├── geocoder.js           # Serialized, rate-paced, retrying wrapper over node-geocoder
│   ├── sendMail.js           # Nodemailer SMTP helper
│   ├── index.js              # Re-exports ErrorResponse, geocoder, sendMail
│   ├── validators/           # 6 Joi schema modules + namespaced index.js barrel
│   └── csrf/                 # verify_csrf.test.js + manual CSRF scripts
├── _data/                    # bootcamps.json, courses.json, users.json, reviews.json + legacy seed.js
├── scripts/
│   └── test_geocoder.js      # Standalone CLI geocoder smoke check
├── docs/                     # Specs, API reference, schema, flow, dependencies, swagger.json
├── tests/                    # 76 Jest + Supertest test files
├── backup/                   # Unreferenced backup files (2 files)
├── test/                     # Empty directory
├── demo.js / CMD.txt         # Unrelated standalone scratch files
└── app.log                   # Local log file (gitignored)
```

### 3.2 Layer responsibilities

| Layer | Directory | Responsibility | Rules / Conventions |
| --- | --- | --- | --- |
| Bootstrap | `index.js`, `db/` | Env checks, DB connection, global middleware, router mounting, Swagger UI, listener guard | `connectDB()` skipped when `NODE_ENV === "test"`; `app.listen` guarded by `require.main === module` |
| Routing | `routes/` | Path declarations, HTTP verbs, rate limiters, middleware composition, nested router forwarding | Naming: `<plural>Route.js`; sub-resources use `express.Router({ mergeParams: true })` |
| Middleware | `middleware/` | Cross-cutting concerns (JWT auth, RBAC, Joi validation, list querying, async capture, errors, logging) | Error handler must stay last with 4-arg signature `(err, req, res, next)` |
| Controllers | `controllers/` | Request parsing, ownership guards, model calls, mass-assignment filtering, HTTP response shaping | Wrapped in `asyncHandler`; no local `try/catch` needed |
| Domain / Data | `models/` | Mongoose schemas, indexes, validation rules, virtuals, `pre`/`post` hooks, rollup statics | Naming: `<Singular>Model.js` |
| Utilities | `utils/` | Shared helpers (`ErrorResponse`, `geocoder`, `sendMail`) and Joi schemas (`utils/validators/`) | Avoid side-effect-only imports; keep external integrations isolated here |

### 3.3 Barrel exports & namespace risk

Every major directory exposes an `index.js` barrel. Most use safe named or namespaced exports, while two use object spread:

```mermaid
flowchart LR
    M["models/*.js"] --> MI["models/index.js (named)"]
    U["utils/*.js"] --> UI["utils/index.js (named)"]
    V["utils/validators/*.js"] --> VI["validators/index.js (namespaced)"]
    R["routes/*.js"] --> RI["routes/index.js (named)"]
    C["controllers/*.js"] --> CI["controllers/index.js (SPREAD)"]
    MW["middleware/*.js"] --> MWI["middleware/index.js (SPREAD auth)"]

    MI --> C
    UI --> C
    VI --> R
    MWI --> R
    CI -.->|"routes currently import files directly"| R
    RI --> I["index.js"]
```

| Barrel | Export style | Collision risk |
| --- | --- | --- |
| `models/index.js` | Named (`{ Bootcamp, Course, Review, User }`) | Safe |
| `routes/index.js` | Named (`{ authRoute, bootcampsRoute, ... }`) | Safe |
| `utils/index.js` | Named (`{ ErrorResponse, geocoder, sendMail }`) | Safe |
| `utils/validators/index.js` | Namespaced (`{ authValidator, bootcampValidator, ... }`) | Safe |
| `controllers/index.js` | **Spread** (`...authController, ...bootcampsController, ...`) | **Silent overwrite** if two controllers share an export name |
| `middleware/index.js` | **Spread** (`...auth`, plus named exports) | **Silent overwrite** if `auth.js` adds a conflicting name |

> Note: route files currently bypass `controllers/index.js` and import their matching controller module directly (e.g. `require("../controllers/bootcampsController")`).

### 3.4 Present but inactive artifacts

- `middleware/requestLogger.js` — complete structured JSON request logger with sensitive-field redaction and `hrtime.bigint()` timing; **not imported anywhere** (`index.js` mounts `middleware/logger.js` instead).
- `_data/seed.js` — legacy Faker script using removed Mongoose 5 options (`useNewUrlParser`, `useCreateIndex`, etc.) and placeholder URI `"String"`.
- `backup/`, `demo.js`, `CMD.txt`, empty `test/` — not part of the runtime application.

---

## 4. Request Lifecycle & Middleware Pipeline

### 4.1 End-to-end request flow

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> G1["1. express.json()"]
    G1 --> G2["2. trust proxy = true"]
    G2 --> G3["3. cookie-parser"]
    G3 --> G4["4. logger (+ morgan 'short' in development)"]
    G4 --> G5["5. express-fileupload"]
    G5 --> G6["6. In-place mongoSanitize (body, params, headers, query)"]
    G6 --> G7["7. helmet()"]
    G7 --> G8["8. Global rateLimit (100 req / 10 min)"]
    G8 --> G9["9. hpp()"]
    G9 --> G10["10. cors() (all origins)"]
    G10 --> G11["11. express-session (+ connect-mongo if MONGO_URI & non-test)"]
    G11 --> G12["12. lusca.csrf() (skipped in development)"]
    G12 --> G13["13. express.static('public')"]
    G13 --> Match{"Route match?"}

    Match -->|"GET /"| Home["HTML Home Response"]
    Match -->|"GET /docs"| Docs["Swagger UI (docs/swagger.json)"]
    Match -->|"/api/v1/*"| RouteMW["Per-route middleware: rateLimiter -> protect -> authorize -> validate -> advancedResults"]
    Match -->|"No match"| NotFound["Express default 404"]

    RouteMW --> Ctrl["Controller (asyncHandler)"]
    Ctrl --> Model["Mongoose Model / External Service"]
    Model --> Resp["JSON Success Response"]
    RouteMW -->|"next(ErrorResponse)"| Err["errorHandler (4-arg)"]
    Ctrl -->|"throw / next(err)"| Err
    Err --> ErrLog["console.error structured JSON log"]
    ErrLog --> ErrResp["JSON { success: false, error, source }"]
```

### 4.2 Global middleware ordering rules (`index.js`)

| Order | Middleware | Key config | Why this position |
| --- | --- | --- | --- |
| 1 | `express.json()` | Defaults | Parses JSON body before sanitization/routes read `req.body` |
| 2 | `app.set("trust proxy", true)` | `true` | Populates `req.ip` behind proxies before rate limiting |
| 3 | `cookieParser()` | Defaults | Populates `req.cookies` for `protect` and sessions |
| 4 | `logger` | Custom console (`colors`) | Logs method, protocol, host, URL |
| 5 | `morgan("short")` | `NODE_ENV === "development"` only | Dev HTTP access log |
| 6 | `fileUpload()` | Defaults (no middleware-level size limit) | Parses multipart uploads into `req.files` |
| 7 | `mongoSanitize.sanitize(...)` | Mutates `body`, `params`, `headers`, `query` in place | Express 5 exposes `req.query` as a getter, so standard reassignment middleware breaks; in-place mutation strips `$` / `.` operators safely |
| 8 | `helmet()` | Defaults | Sets security headers before any response |
| 9 | `expressRateLimit` | 100 req / 10 min; custom `keyGenerator` | Uses `req.ip + "-" + (req.headers["x-forwarded-for"] || "")` (see §11 defect) |
| 10 | `hpp()` | Defaults | Deduplicates repeated query parameters |
| 11 | `cors()` | Defaults (permissive) | Answers preflight `OPTIONS` before auth/CSRF/routes |
| 12 | `session(sessionOptions)` | `resave: false`, `saveUninitialized: false`, `proxy: true`, 14-day `httpOnly` cookie (`secure` in prod) | Uses encrypted `MongoStore` (`collectionName: "sessions"`, `crypto.secret`) outside `test` when `MONGO_URI` is set (or when `TEST_USE_MONGO_STORE === "true"`) |
| 13 | `lusca.csrf()` | Active when `NODE_ENV !== "development"` | Requires session from step 12; protects mutating methods via `GET /api/v1/auth/csrf-token` |
| 14 | `express.static(...)` | `./public` | Serves static assets before routers |
| 15 | Routers + `/docs` | `/api/v1/*`, `/docs`, `/` | Route dispatch in mount order |
| 16 | `errorHandler` | 4-arity middleware | Terminal error normalizer & JSON logger |

### 4.3 Per-route middleware composition

Routes compose middleware locally, for example in `routes/bootcampsRoute.js`:

- Auth guards (`protect`, `authorize(...)`) run **before** controllers (and before `validate` on bootcamp/course/review mutating routes).
- `validate(idSchema, "params")` and `validate(bodySchema)` run Joi with `{ abortEarly: false }`, producing a `{ [path]: message }` map inside `ErrorResponse("Validation Error", 400, errors, property)`.
- Auth-sensitive routes in `routes/authRoute.js` prepend dedicated rate limiters ahead of `validate`.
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
    AR->>AR: JSON.stringify + replace gt/gte/lt/lte/in -> $gt/$gte/$lt/$lte/$in
    AR->>AR: Parse JSON once into parsedQuery
    AR->>AR: Apply select, sort (default -createdAt), skip, limit (default 5, max 50), populate, .lean()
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

`middleware/async.js` catches rejected Promises from every controller and forwards them to `middleware/error.js`. Every error writes a single structured JSON log line to `stderr` (`timestamp`, `level`, `message`, `name`, `code`, `stack`, `path`, `method`, `ip`, `source`, `validationErrors`) suitable for Elastic APM / Grafana, then maps errors to HTTP responses:

| Error condition | Status | `error` payload |
| --- | --- | --- |
| Mongoose `CastError` | `404` | `"Resource Not Found"` |
| MongoDB duplicate key (`code === 11000`) | `400` | `"Duplicate field value entered"` |
| Mongoose `ValidationError` | `400` | Array of field validation messages |
| `ErrorResponse` from `validate` | `400` | `{ [fieldPath]: message }` map + `source` (`"body"` / `"params"` / `"query"`) |
| Custom `ErrorResponse` | `err.statusCode` | `err.errors \|\| err.message` |
| Unhandled error | `500` | `err.message \|\| "Server error"` |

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

| Group | Method & Path | Auth / Role | Validation | Rate limit | Controller | Success status |
| --- | --- | --- | --- | --- | --- | --- |
| **Auth** | `POST /api/v1/auth/register` | Public (forces role `"user"`) | `registerSchema` | 10 / 10 min | `register` | `200` + cookie |
| | `POST /api/v1/auth/login` | Public | `loginSchema` | 10 / 10 min | `login` | `200` + cookie |
| | `GET /api/v1/auth/logout` | Public (no `protect`) | — | global | `logout` | `200` (clears cookie) |
| | `GET /api/v1/auth/csrf-token` | Public | — | global | `getCsrfToken` | `200` `{ success, csrfToken }` |
| | `GET /api/v1/auth/me` | `protect` | — | global | `getMe` | `200` |
| | `PUT /api/v1/auth/updatedetails` | `protect` | `updateDetailsSchema` | global | `updateDetails` | `200` |
| | `PUT /api/v1/auth/updatepassword` | `protect` | `updatePasswordSchema` | global | `updatePassword` | `200` + new cookie |
| | `POST /api/v1/auth/forgotpassword` | Public (anti-enumeration) | `forgotPasswordSchema` | 5 / 15 min | `forgotPassword` | `200` |
| | `PUT /api/v1/auth/resetpassword/:resettoken` | Public (token-gated) | `resetPasswordSchema` | 10 / 15 min | `resetPassword` | `200` + cookie |
| **Bootcamps** | `GET /api/v1/bootcamps` | Public | `querySchema` | global | `getBootcamps` (`advancedResults` + `courses` virtual) | `200` |
| | `GET /api/v1/bootcamps/radius/:zipcode/:distance` | Public | `querySchema` | global | `getBootcampsInRadius` | `200` |
| | `GET /api/v1/bootcamps/:id` | Public | `idSchema` | global | `getBootcamp` | `200` |
| | `POST /api/v1/bootcamps` | `admin`, `publisher` | `bootcampSchema` | global | `creteBootcamp` | `201` |
| | `PUT /api/v1/bootcamps/:id` | `admin`, `publisher` (owner) | `idSchema`, `bootcampSchema` | global | `updateBootcamp` | `200` |
| | `DELETE /api/v1/bootcamps/:id` | `admin`, `publisher` (owner) | `idSchema` | global | `deleteBootcamp` | `200` |
| | `PUT /api/v1/bootcamps/:id/photo` | `admin`, `publisher` (owner) | `idSchema` | global | `bootcampPhotoUpload` | `200` |
| **Courses** | `GET /api/v1/courses` & `/bootcamps/:bootcampId/courses` | Public | `querySchema` | global | `getCourses` (`advancedResults` when unnested) | `200` |
| | `GET /api/v1/courses/:id` | Public | `idSchema` | global | `getCourse` | `200` |
| | `POST /api/v1/bootcamps/:bootcampId/courses` *(also matched on `/api/v1/courses`)* | `admin`, `publisher` (bootcamp owner) | `createCourseSchema` | global | `addCourse` | `200` |
| | `PUT /api/v1/courses/:id` | `admin`, `publisher` (owner) | `idSchema`, `updateCourseSchema` | global | `updateCourse` | `200` |
| | `DELETE /api/v1/courses/:id` | `admin`, `publisher` (owner) | `idSchema` | global | `deleteCourse` | `200` |
| **Reviews** | `GET /api/v1/reviews` & `/bootcamps/:bootcampId/reviews` | Public | `querySchema` | global | `getReviews` (`advancedResults` when unnested) | `200` |
| | `GET /api/v1/reviews/:id` | Public | `idSchema` | global | `getReview` | `200` |
| | `POST /api/v1/bootcamps/:bootcampId/reviews` *(also matched on `/api/v1/reviews`)* | `admin`, `user` | `createReviewSchema` | global | `addReview` | `200` |
| | `PUT /api/v1/reviews/:id` | `admin`, `user` (owner) | `idSchema`, `updateReviewSchema` | global | `updateReview` | `200` |
| | `DELETE /api/v1/reviews/:id` | `admin`, `user` (owner) | `idSchema` | global | `deleteReview` | `200` |
| **Users** | `GET /api/v1/users` | `admin` | `querySchema` | global | `getUsers` (`advancedResults`) | `200` |
| | `POST /api/v1/users` | `admin` | `createUserSchema` | global | `createUser` | `201` |
| | `GET /api/v1/users/:id` | `admin` | `idSchema` | global | `getUser` | `200` |
| | `PUT /api/v1/users/:id` | `admin` (no self-demotion) | `idSchema`, `updateUserSchema` | global | `updateUser` | `200` |
| | `DELETE /api/v1/users/:id` | `admin` (no self-delete) | `idSchema` | global | `deleteUser` | `200` |

> Notes: `POST /api/v1/courses` and `POST /api/v1/reviews` share the same router object with their nested mounts, so unnested POSTs match the handler with `req.params.bootcampId === undefined` and return `404`. Comments in `bootcampsController.js` and `authController.js` label `GET /radius` and `PUT /resetpassword` as "Private", though neither mounts `protect`.

---

## 6. Data Architecture & Domain Model

### 6.1 Entity-relationship diagram (current)

```mermaid
erDiagram
    USER ||--o{ BOOTCAMP : "owns (1 max for non-admin)"
    USER ||--o{ COURSE : "owns"
    USER ||--o{ REVIEW : "writes"
    BOOTCAMP ||--o{ COURSE : "offers (cascade delete)"
    BOOTCAMP ||--o{ REVIEW : "receives (no cascade today)"

    USER {
        ObjectId _id PK
        String name
        String email UK
        String role "user | publisher | admin"
        String password "select: false (bcrypt)"
        String resetPasswordToken "select: false (sha256)"
        Date resetPasswordExpire "select: false (+10 min)"
    }

    BOOTCAMP {
        ObjectId _id PK
        String name
        String slug "generated pre-save"
        String description
        String website
        String phone
        String email
        String address "cleared after geocode"
        GeoPoint location "2dsphere coordinates"
        StringArray careers "enum"
        Number averageRating "derived from Review"
        Number averageCost "derived from Course"
        String photo "default: 'no-photo jpg'"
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

| Model | Indexes | Hooks & Statics | Side effects |
| --- | --- | --- | --- |
| `User` | Unique on `email` | `pre("save")` bcryptjs salt (10) + hash; `getSignedJwtToken()`, `matchPassword()`, `getResetPasswordToken()` (20 random bytes, SHA-256 stored, 10-min expiry) | `timestamp: true` typo means no `createdAt`/`updatedAt` |
| `Bootcamp` | `2dsphere` on `location.coordinates`; index on `user` | `pre("save")` slugify + fail-open geocode (clears `address`); `pre("deleteOne")` (`document: true`); virtual `courses` | Deleting a bootcamp cascades to `Course.deleteMany`, **not** `Review` |
| `Course` | Indexes on `bootcamp` and `user` | `statics.getAverageCost(bootcampId)`; `post("save")` & `post("deleteOne")` (`document: true`) | `$avg` tuition rounded up to nearest 10; `$unset`s `averageCost` when last course is removed |
| `Review` | Indexes on `bootcamp` and `user`; unique compound `{ bootcamp: 1, user: 1 }` | `statics.getAverageRating(bootcampId)`; `post("save")` & `post("deleteOne")` (`document: true`) | `$avg` rating rounded to 3 decimals; `$unset`s `averageRating` when last review is removed |

Because delete hooks use `{ document: true, query: false }`, controllers deliberately load the document and invoke `doc.deleteOne()` rather than `findByIdAndDelete()`. Update controllers call `findByIdAndUpdate(..., { new: true, runValidators: true })`, which bypasses `pre("save")` hooks (so updating `name` or `address` does not re-slugify or re-geocode).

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
        P->>P: jwt.verify(token, JWT_SECRET)
        alt Invalid or expired
            P-->>C: 401 Not Authorized
        else Valid signature
            P->>DB: User.findById(decoded.id).lean()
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

| Layer | Control | Implementation |
| --- | --- | --- |
| Secrets | Production startup check | `index.js` throws on boot in `production` if `SESSION_SECRET`, `JWT_SECRET`, or `MONGO_URI` is missing; dev/test receive placeholders |
| Passwords | Hashing & complexity | `bcryptjs` (cost 10) in `UserModel`; Joi `passwordRegex` (≥6 chars, upper, lower, digit, special char) on register, reset, update password |
| Sessions & Cookies | Auth & CSRF cookies | JWT cookie: `httpOnly`, `sameSite: "strict"`, `path: "/"`, `secure` in prod. Session cookie: `httpOnly`, 14-day `maxAge`, `secure` in prod, `connect-mongo` crypto encryption |
| CSRF | Synchronizer token | `lusca.csrf()` enabled whenever `NODE_ENV !== "development"`; token exposed at `GET /api/v1/auth/csrf-token` |
| Rate limiting | Global + Auth | Global: 100 / 10 min (`index.js`). Auth (`authRoute.js`): register 10 / 10 min, login 10 / 10 min, forgot-password 5 / 15 min, reset-password 10 / 15 min |
| Input validation | Joi schemas | `validate(schema, property)` on `body`, `params`, `query`; 24-char hex ObjectIds |
| Injection & HTTP | Hardening | In-place `express-mongo-sanitize` (`index.js` + `advancedResults.js`), `helmet`, `hpp`, `cors` (currently wide open) |
| Mass assignment | Explicit field control | `register` hard-codes default role; `creteBootcamp`, `addCourse`, `addReview` force `req.body.user` (and `bootcamp`); updates delete `user`/`bootcamp` or whitelist fields |
| Ownership & RBAC | Role + owner checks | `authorize(...)` returns `403`; ownership checks in controllers compare `doc.user?.toString() !== req.user.id && req.user.role !== "admin"` |
| Account safety | Enumeration & lockout | `forgotPassword` returns generic `200` for unknown emails and strips user data; `usersController` blocks admin self-demotion and self-delete |
| File uploads | Allowlist & traversal | `path.basename`, MIME `image*` check, extension allowlist (`.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`), `MAX_FILE_UPLOAD` check, server-generated filename `photo_<id><ext>` |

> `xss-clean` is still listed in `package.json` but commented out in `index.js` due to Express 5 incompatibility. API responses are JSON-only (no server-side HTML rendering of user input), paired with Helmet's default headers.

---

## 8. External Integrations & Failure Modes

| Integration | Module | Failure / resilience behavior | Operational caveats |
| --- | --- | --- | --- |
| Geocoding (LocationIQ default) | `utils/geocoder.js` | Module-level promise queue enforces a `600 ms` gap between calls, retries up to `3` attempts on transient HTTP statuses (`408, 425, 429, 500, 502, 503, 504`) and socket/DNS codes (`ECONNRESET`, `ETIMEDOUT`, etc.) with linear backoff capped at `5000 ms`. `BootcampModel.pre("save")` is **fail-open** (logs warning, retains raw `address`, still saves). `getBootcampsInRadius` returns `404` when empty. | Single-process queue does not coordinate across serverless instances or horizontal replicas |
| SMTP Email | `utils/sendMail.js` | Creates a Nodemailer transporter per call. On send failure in `forgotPassword`, clears `resetPasswordToken` and `resetPasswordExpire`, persists `{ validateBeforeSave: false }`, and returns `500`. | Reset URL uses `config/config.json` `hostname` which includes `https://`, producing a malformed double-protocol URL (see §11) |
| Local File Upload | `controllers/bootcampsController.js` | Validates image MIME/extension/size, moves to `FILE_UPLOAD_PATH` (default `./public/uploads`), then updates `Bootcamp.photo`. | Directory is gitignored and never auto-created (`ENOENT` on fresh checkout); ephemeral on serverless (Vercel) |
| MongoDB Session Store | `index.js` (`connect-mongo`) | Enabled outside `test` when `MONGO_URI` is set (or `TEST_USE_MONGO_STORE === "true"`); `ttl: 14d`, `autoRemove: "native"`, encrypted via `SESSION_SECRET`. | Falls back to Express's in-memory `MemoryStore` in `test` (or if `MONGO_URI` is unset) |

---

## 9. Configuration, Runtime Modes & Deployment

### 9.1 Environment variables

| Group | Variables | Required in prod | Notes |
| --- | --- | --- | --- |
| Runtime | `NODE_ENV`, `PORT` | No | `PORT` defaults to `5000` in code (`.env` commonly sets `4444`) |
| Database | `MONGO_URI`, `MONGO_URI_TEST`, `TEST_USE_MONGO_STORE` | `MONGO_URI` | `db/db.js` falls back to `mongodb://127.0.0.1:27017/bnodeapi_test` in `test` |
| Auth & Session | `JWT_SECRET`, `JWT_EXPIRE`, `JWT_COOKIE_EXPIRE`, `SESSION_SECRET` | `JWT_SECRET`, `SESSION_SECRET` | Dev/test fallback placeholders in `index.js` |
| Geocoder | `GEOCODER_PROVIDER`, `GEOCODER_API_KEY` | Feature-dependent | Default provider setup expects LocationIQ |
| Uploads | `FILE_UPLOAD_PATH`, `MAX_FILE_UPLOAD` | Feature-dependent | Default path `./public/uploads` |
| Mail | `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASSWORD`, `FROM_EMAIL`, `FROM_NAME` | Feature-dependent | Required for password-reset emails |

### 9.2 `NODE_ENV` behavior matrix

| Behavior | `development` | `test` | `production` |
| --- | --- | --- | --- |
| `connectDB()` auto-run in `index.js` | Yes (`MONGO_URI`) | **No** (tests connect themselves to `MONGO_URI_TEST`) | Yes (`MONGO_URI`) |
| Missing `JWT_SECRET`/`SESSION_SECRET`/`MONGO_URI` | Uses dev placeholders | Uses dev placeholders | **Throws on boot** |
| `morgan("short")` | Enabled | Disabled | Disabled |
| `lusca.csrf()` | **Disabled** | Enabled | Enabled |
| Session store | `MongoStore` (if `MONGO_URI`) | `MemoryStore` (unless `TEST_USE_MONGO_STORE=true`) | `MongoStore` |
| Auth & session cookie `secure` | `false` | `false` | `true` |

### 9.3 Deployment topologies

- **Standalone Node (`npm start`):** `require.main === module` is true → `app.listen(PORT)` starts and attaches a `unhandledRejection` handler that closes the HTTP server and exits `1`. Note: no `SIGTERM`/`SIGINT` graceful shutdown handler is currently active (commented out at the bottom of `index.js`).
- **Vercel serverless (`vercel.json`):** Builds `./index.js` with `@vercel/node` and routes `/(.*)` to `/`. `index.js` exports `app` without calling `app.listen`. Constraints:
  - No Node version is pinned in `vercel.json` (inherits platform default) and no `.nvmrc` exists.
  - Local disk (`./public/uploads`) is ephemeral across invocations/deploys.
  - `geocoder.js` queue pacing only applies within a warm container.
  - Cold starts re-run `connectDB()` eagerly at module load (no cached connection guard/promise).

---

## 10. Testing & Quality Architecture

- **Framework:** Jest `^30.2.0` + Supertest `^7.1.4`, run via `npm test` (`jest --detectOpenHandles`).
- **Configuration:** `jest.config.js` sets `testEnvironment: "node"`, `verbose: true`, `forceExit: true`, with no global setup file (`setupFilesAfterEnv` is commented out).
- **Layout:** **76** test files in `tests/` plus **1** stray test file in `utils/csrf/verify_csrf.test.js` (also picked up by Jest's default `testMatch`).
- **Style:** Mix of integration suites driving `require("../index")` against a live `MONGO_URI_TEST` database and unit-style suites mocking Mongoose models / `jsonwebtoken` / `geocoder`.
- **Known test-infra constraints:**
  - Heavy duplication in `tests/` (e.g., overlapping `pre_update_*` / `preupdate_*`, `mongo_sanitize` / `mongoSanitize`, and multiple `*_radius_security` files) where many tests assert Mongoose call chaining (`.select(...).lean()`) rather than behavior.
  - As documented in [docs/DEPENDENCIES.md §7](./docs/DEPENDENCIES.md#7-known-blocker-jest--mongod-908), upgrading `mongoose` to `9.13.6` pulls `mongodb` `7.9.1`; driver versions `>=7.6.0` fail the client metadata handshake with local `mongod 9.0.8` **inside Jest only**.
- **Formatting & transpilation:** Prettier `^3.6.2` (`npm run format`); `babel.config.json` configures `@babel/preset-env` (`node: "22"`) and `babel-plugin-module-resolver` with `root: ["./**/.js"]` (inert glob).

---

## 11. Known Architectural Defects & Technical Debt

All items below were verified directly against the current source files:

| Severity | Area | Finding | Location |
| --- | --- | --- | --- |
| **High** | Auth / Mail | `config.hostname` already contains `"https://"`, so `` `${req.protocol}://${config.hostname}/...` `` generates malformed URLs like `http://https://bootcamps.vercel.app/...`. | `config/config.json:1`, `controllers/authController.js:173` |
| **High** | Security | Global rate limiter uses `trust proxy: true` and appends client-controlled `req.headers["x-forwarded-for"]` to `keyGenerator`, making the limit trivially bypassable. | `index.js:80`, `index.js:117-122` |
| **High** | Security / Deps | Current lockfile has 2 critical (`mongoose` / nested `mongodb`) and 1 high (`joi`) npm advisories (see [docs/DEPENDENCIES.md §3](./docs/DEPENDENCIES.md#3-security-advisories)). | `package.json` |
| **Medium** | Data integrity | `CourseModel` defines `scholarshipsAvailable` (plural), while `courseValidator.js` validates `scholarshipAvailable` (singular) — Mongoose silently strips it. | `models/CourseModel.js:27`, `utils/validators/courseValidator.js:11,23` |
| **Medium** | Data integrity | `deleteBootcamp` cascades deletion to `Course` only; associated `Review` documents become orphans. | `models/BootcampModel.js:160-167` |
| **Medium** | Data integrity | `updateBootcamp` uses `findByIdAndUpdate`, skipping `pre("save")` hooks — updating `name` or `address` never updates `slug` or `location`. | `controllers/bootcampsController.js:109-116` |
| **Medium** | Data integrity | `UserSchema` uses `timestamp: true` instead of `timestamps: true`, so users have no `createdAt`/`updatedAt`. | `models/UserModel.js:40` |
| **Medium** | Validation | `UserModel` email regex `/^\w+@[a-zA-Z_]+?\.[a-zA-Z]{2,3}$/` rejects valid addresses accepted by Joi (`first.last@company.com`, `.io`/`.dev`/`.info`, hyphens). | `models/UserModel.js:16` |
| **Medium** | Uploads | `./public/uploads` is never created on boot or upload (`ENOENT` → `500` on fresh checkouts); local disk is also incompatible with Vercel serverless persistence. | `index.js:185`, `controllers/bootcampsController.js:274-283` |
| **Medium** | Security | `cors()` allows all origins with no allowlist; `protect` logs the full decoded JWT payload to stdout; `fileUpload()` sets no middleware-level size cap before buffering. | `index.js:94,130`, `middleware/auth.js:29` |
| **Medium** | Querying | `advancedResults` replaces `\b(gt|gte|lt|lte|in)\b` across the whole JSON string (can rewrite matching string *values*, not just query operator keys) and calls `.lean()` twice. | `middleware/advancedResults.js:22-25,35,68` |
| **Low** | Bugs / Typos | Default `Bootcamp.photo` is `"no-photo jpg"` (missing dot); controller export misspelled `creteBootcamp`; `POST /courses` & `POST /reviews` return `200` instead of `201`; ownership failures return `401` instead of `403`. | `models/BootcampModel.js:77`, `controllers/bootcampsController.js:45`, `controllers/coursesController.js:105`, `controllers/reviewsController.js:81` |
| **Low** | Code hygiene | `index.js` duplicates prod env-var checks and fallback `SESSION_SECRET`s (L30–56 & L133–144), keeps commented `xss-clean`, and carries ~206 lines of dead commented bootstrap code (L230–435). | `index.js` |
| **Low** | Observability / Config | `middleware/requestLogger.js` is unused; `GET /logout` skips `protect`; `controllers/index.js` & `middleware/index.js` use spread barrels; `babel.config.json` `root` glob is inert; `LICENSE` is MIT while `package.json` states ISC; `.env.example` is untracked and not gitignored (ensure it holds only placeholders before committing). | Repo-wide |
| **Low** | Route docs | Controller comments mark `GET /radius/:zipcode/:distance` and `PUT /resetpassword/:resettoken` as "Private" (neither mounts `protect`); `README.md` cites outdated test counts ("32 suites / 83 tests"). | `controllers/bootcampsController.js:172`, `controllers/authController.js:202`, `README.md:131` |

---

## 12. Planned Evolution **[PLANNED]**

Two major architectural initiatives are documented but **not yet applied** to code or `package.json`:

### 12.1 Dependency upgrades & replacements ([docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md))

- **Security & major upgrades:** `mongoose@^9.13.6`, `express-rate-limit@^8.7.6` (named `rateLimit` import, remove top-level `trustProxy` and custom `keyGenerator`), `dotenv@^18.0.10` (`quiet: true`), `helmet@^9.0.0`, `bcryptjs@^3.0.3`, `@babel/*` v8 (moved to `devDependencies`), remove dead `xss-clean`.
- **Planned package replacements (CJS-compatible lines chosen for Jest 30.2.0 compatibility):**
  - `jsonwebtoken` → **`jose@^5.10.0`** (async `SignJWT`/`jwtVerify`, `TextEncoder` secret, explicit `HS256`; requires `await sendTokenResponse` in `authController.js` and updating 4 test files).
  - `joi` → **`zod@^4.6.7`** (dual CJS/ESM, clears `joi`'s high advisory, `safeParse` + `error.issues` in `validate.js`, `z.coerce.number()` on `req.query` without mutating the Express 5 getter).
  - `colors` → **`chalk@^4.1.2`** (explicit imports across 10 active files — replacing the `String.prototype` side effect; rename `brightBlue`/`brightMagenta` and replace `.rainbow`).
- `jose@6.3.1` and `chalk@6.0.1` are ESM-only and fail under the current Jest 30.2.0 config without ESM/transform changes.

### 12.2 Bootcamp Lifecycle Platform ([docs/SYSTEM_DESIGN.md](./docs/SYSTEM_DESIGN.md), [docs/PRD_BOOTCAMP_LIFECYCLE.md](./docs/PRD_BOOTCAMP_LIFECYCLE.md))

Evolves the API from a 4-collection directory into a 9-stage student lifecycle engine (`application` → `assessment` → `onboarding` → `training` → `assignments` → `projects` → `code_reviews` → `final_evaluation` → `career_support` → `graduated`):

```mermaid
flowchart TD
    Clients["Student / Instructor / Mentor / Career Coach / Admin Clients"] --> MW["Middleware Pipeline"]
    MW --> Routes["Routes (/api/v1/*)"]
    Routes --> Ctrls["Thin Controllers"]
    Ctrls --> Svc["Service Layer (NEW): lifecycle, grading, progress, audit, notification"]
    Svc --> Domain["Domain Layer (NEW): stageMachine, gates, policies"]
    Svc -->|"Multi-doc MongoDB transactions"| DB[("MongoDB Replica Set: 4 Core + 16 Lifecycle Collections")]
    Svc -.->|"Post-commit best-effort"| Mail["SMTP / Queue (BullMQ)"]
    Svc -.->|"v2 uploads"| S3["Object Storage (S3-compatible)"]
```

**Prerequisites before building Phase 0+:**

1. Relax the one-bootcamp-per-publisher limit in `creteBootcamp` (conflicts with multi-cohort operations).
2. Move dev/test/prod MongoDB to a **replica set** (`mongodb-memory-server` for tests, Atlas or `--replSet` locally) — required for multi-document transactions and resolves the Jest/`mongod` 9.0.8 handshake issue.
3. Add **4 new roles** (`student`, `instructor`, `mentor`, `career_coach`) alongside cohort-scoped authorization.
4. Replace spread barrels (`controllers/index.js`, `middleware/index.js`) with explicit named exports before adding ~12 new controllers.
5. Adopt S3-compatible object storage for uploads on serverless hosting, and scheduled jobs (`node-cron` or BullMQ) for reminders and SLA checks when Phase 6 begins.

---

## 13. Key Architectural Decisions

| Decision | Choice | Rationale / Trade-off |
| --- | --- | --- |
| Module system | CommonJS | Native compatibility with existing tooling, Jest 30.2.0 default mode, and CJS-exporting packages (`jose@5`, `chalk@4`, `zod@4`). |
| Application shape | Layered MVC monolith | Simple deployment and low boilerplate for 4 domain entities; cross-entity rules will warrant `services/` when lifecycle work starts. |
| Express 5 query sanitization | In-place `mongoSanitize.sanitize()` | Express 5 defines `req.query` as a getter, breaking middleware that reassigns `req.query = ...`. |
| Session & CSRF | `express-session` + `connect-mongo` + `lusca.csrf()` | Avoids `MemoryStore` leaks and works across stateless Vercel instances outside `development`/`test`. |
| Auth verification | Stateless JWT signature + DB `.lean()` re-fetch | Prevents orphaned JWTs from authorizing deleted accounts at the cost of one indexed primary-key lookup per protected request. |
| Read performance | `.lean()` + `Promise.all` | Reduces Mongoose hydration overhead on read endpoints and halves round-trip latency on paginated lists. |
| Geocoding failure mode | Serialized queue + retry + fail-open save | Protects against LocationIQ rate limits and avoids failing bootcamp creation during third-party outages; leaves raw `address` intact if geocoding fails. |

---

## 14. Companion Documentation

| Document | Scope |
| --- | --- |
| [README.md](./README.md) | Quick start, scripts, env summary, high-level API overview |
| [docs/API_REFERENCE.md](./docs/API_REFERENCE.md) | Request/response examples and endpoint details |
| [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md) | Detailed Mongoose schema & validation audit |
| [docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md) | Package audit, advisories, Jest/`mongod` blocker, `jose`/`zod`/`chalk` migration plan |
| [docs/PROJECT_FLOW.md](./docs/PROJECT_FLOW.md) | Detailed request/data flow diagrams (current + proposed) |
| [docs/PROJECT_STRUCTURE.md](./docs/PROJECT_STRUCTURE.md) | Directory inventory and structural audit |
| [docs/SETUP_AND_CONFIGURATION.md](./docs/SETUP_AND_CONFIGURATION.md) | Local setup and configuration guide |
| [docs/SYSTEM_DESIGN.md](./docs/SYSTEM_DESIGN.md) | Deep design spec for the proposed lifecycle architecture |
| [docs/PRD_BOOTCAMP_LIFECYCLE.md](./docs/PRD_BOOTCAMP_LIFECYCLE.md) | Product requirements for the 9-stage bootcamp lifecycle |
| [docs/PRODUCT_OVERVIEW.md](./docs/PRODUCT_OVERVIEW.md) | Product vision and roadmap summary |
| [docs/swagger.json](./docs/swagger.json) | OpenAPI spec served at `/docs` |
