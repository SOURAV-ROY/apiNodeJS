# NodeJs API

Express + MongoDB REST API for the **DevCamper** application: bootcamps, the courses and reviews attached to them, and the users who own them.

<!-- - **Base URL**: `http://localhost:4444/api/v1` -->
<!-- - **Interactive docs**: `http://localhost:4444/docs` (Swagger UI) -->
<!-- - **API spec**: [`docs/swagger.json`](docs/swagger.json) -->

## Tech Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js >= 22.18.0 (`.nvmrc`), npm >= 10.2.4 |
| Web framework | Express 5 (`5.3.0`) |
| Database | MongoDB through Mongoose 9 (`9.13.6`, driver `mongodb@7.9.1`) |
| Validation | Zod 4 (`4.6.7`) schemas on `params`, `body`, and `query` per route |
| Authentication | `jose` (`5.10.0`) HS256 JWT (Bearer header or httpOnly cookie) + `lusca` CSRF tokens |
| Security & Logging | `helmet` 9, `express-rate-limit` 8, `cors` allowlist, `hpp`, `express-mongo-sanitize`, `chalk` 4, structured JSON `requestLogger` |
| Geocoding | `node-geocoder` (LocationIQ by default) |
| Email | Nodemailer 10 over SMTP |
| Testing | Vitest 5 (`5.1.2`) + Supertest 7 (`mongodb-memory-server` fallback) |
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

> **Gotcha:** keep `NODE_ENV=development` in `.env` while developing. `index.js`
> skips `connectDB()` when `NODE_ENV=test`, and the seeder writes to
> `MONGO_URI_TEST` instead of `MONGO_URI`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with `nodemon` + inspector |
| `npm start` | Production server (`node index.js`) |
| `npm test` | Full Vitest suite (`vitest run`) |
| `npm run test:watch` | Vitest watch mode (`vitest`) |
| `npm run format` | Write Prettier formatting across the repo |
| `npm run seed` | Import `_data/*.json` into `MONGO_URI` |
| `npm run seed:destroy` | Drop all seeded collections |
| `npm run seed:test` | Import fixtures into `MONGO_URI_TEST` |
| `npm run seed:test:destroy` | Drop collections on the test DB |

Seeding an already-populated database fails on duplicate `_id` and exits `1` — run `npm run seed:destroy` first. Batches are dependent (users → bootcamps → courses → reviews), so a failure stops the dependents instead of cascading more errors.

## Environment Variables

Copy `.env.example` to `.env`. Never commit `.env` — it is git-ignored.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development` \| `production` \| `test`. Gates CSRF, DB auto-connect and logging |
| `PORT` | HTTP port; `.env.example` sets `4444`, code falls back to `5000` |
| `MONGO_URI` | Development / production database |
| `MONGO_URI_TEST` | Database used by tests and `--test` seeding (optional under Vitest; falls back to `mongodb-memory-server`) |
| `TEST_USE_MONGO_STORE` | Set to `"true"` to force `connect-mongo` session storage during tests |
| `CORS_ORIGIN` | Comma-separated browser origin allowlist (`credentials: true`); unset allows dev/test origins and denies cross-origin browsers in prod |
| `APP_URL` | Optional full base URL for password-reset emails (falls back to bare `hostname` from `config/config.json`) |
| `GEOCODER_PROVIDER` | `node-geocoder` provider (e.g. `locationiq`) |
| `GEOCODER_API_KEY` | Geocoding provider API key |
| `FILE_UPLOAD_PATH` | Upload target for bootcamp photos (default `./public/uploads`, auto-created) |
| `MAX_FILE_UPLOAD` | Maximum upload size in bytes (default `1000000`) |
| `JWT_SECRET` | Signing key for HS256 access tokens (must be >= 32 characters in production) |
| `JWT_EXPIRE` | Token lifetime (e.g. `30d`) |
| `JWT_COOKIE_EXPIRE` | Cookie lifetime in days (default `30`) |
| `SESSION_SECRET` | Signing key for session / CSRF state (must be >= 32 characters in production) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASSWORD` | Outbound mail |
| `FROM_EMAIL`, `FROM_NAME` | Mail sender identity |

## API Surface

All resource routes mount under `/api/v1`. Operational routes sit at the root.

| Group | Endpoints | Access |
| --- | --- | --- |
| **Health & Docs** | `GET /`, `GET /health`, `GET /docs` | Public (`GET /health` returns `{ success: true, status: "ok", db }`) |
| **Auth** `/auth` | `POST /register`, `POST /login`, `GET /logout`, `GET /csrf-token`, `GET /me`, `PUT /updatedetails`, `PUT /updatepassword`, `POST /forgotpassword`, `PUT /resetpassword/:resettoken` | Public; mutating calls need a CSRF token outside `development`. Login / register / forgot / reset are rate limited |
| **Bootcamps** `/bootcamps` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`, `PUT /:id/photo`, `GET /radius/:zipcode/:distance` | Reads public; writes need `admin` or `publisher` (owner `403` otherwise) |
| **Courses** `/bootcamps/:bootcampId/courses`, `/courses` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` | Reads public; writes need `admin` or `publisher` (`POST` returns `201`) |
| **Reviews** `/bootcamps/:bootcampId/reviews`, `/reviews` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` | Reads public; writes need `admin` or `user` (`POST` returns `201`) |
| **Users** `/users` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` | `admin` only (`createUser` strips `password` and reset fields) |

List endpoints accept `advancedResults` query params (pagination capped at 50, sorting, filtering with safe nested operator keys, field selection blocking `+password`). Unmatched routes return a JSON `404` `{ success: false, error: "Route not found" }`. Request/response examples are in **[API Reference](docs/API_REFERENCE.md)**.

## Project Structure

```text
index.js                App bootstrap: env check, cached DB connect, middleware, /health, routes, Swagger UI, JSON 404, graceful shutdown
seeder.js               Fixture import / destroy (dependency-ordered batches)
vitest.config.mjs       Vitest 5 configuration (globals, globalSetup, node env, sequential files)
vercel.json             Vercel v2 rewrites config targeting /index.js
.nvmrc                  Pinned Node.js version (22.18.0)
.github/workflows/ci.yml GitHub Actions CI (Node 22.x/24.x, mongo:8, Prettier, audit, tests, main deploy)
db/                     Cached Mongoose connection (serverless-safe); picks dev vs test URI
routes/                 One router per resource + named index barrel
controllers/            Request handlers + explicit named index barrel
models/                 Mongoose schemas, hooks, statics, indexes
middleware/             protect, authorize, validate, advancedResults, async, error, requestLogger, logger + named barrel
utils/                  geocoder, sendMail, ErrorResponse, validators/ (Zod 4), csrf/
_data/                  JSON fixtures (bootcamps, courses, users, reviews)
config/                 config.json (bare hostname fallback for password-reset URLs)
tests/                  Vitest + Supertest suites, globalSetup.mjs, helpers/cjsMock.js
docs/                   Guides, ARCHITECTURE/DEPENDENCIES/SCHEMA/FLOW/SYSTEM_DESIGN, swagger.json
```

## How a Request Flows

1. `index.js` loads `.env` (`dotenv.config({ quiet: true })`), sets `trust proxy: 1`, and applies middleware in order: `express.json()` → `cookie-parser` → `requestLogger` (skips `test`) → `morgan("short")` (`development` only) → bounded `fileUpload` (`413` over limit) → in-place `mongoSanitize` → `helmet` 9 → global `rateLimit` (100/10 min) → `hpp` → configurable `cors` allowlist → `express-session` (`connect-mongo` outside `test`) + `lusca.csrf()` (non-`development`) → `express.static("public")`.
2. Root endpoints (`GET /`, `GET /health`, `GET /docs`) respond directly without forcing a DB connection.
3. API routes under `/api/v1/...` run `requireDb` (skips `test`, unset `MONGO_URI`, already connected, and `/api/v1/auth/csrf-token`), then enter the matched router.
4. Per route: `validate(zodSchema)` → `protect` (`jose` HS256 JWT) → `authorize(...roles)` → `advancedResults(model)` → controller.
5. Controllers call Mongoose models and respond; `asyncHandler` forwards rejections to `middleware/error.js`.
6. Unmatched routes return JSON `404` `{ success: false, error: "Route not found" }`; `middleware/error.js` renders `{ success: false, error, source? }` (omitting `stack` from HTTP responses).

`lusca.csrf()` is enabled whenever `NODE_ENV !== "development"`, so every `POST` / `PUT` / `DELETE` needs the token from `GET /api/v1/auth/csrf-token` together with its session cookie.

## Data Model

- **Bootcamp → Course** (1: N) — deleting a bootcamp cascades to its courses; `getAverageCost()` rolls tuition up into `bootcamp.averageCost` and `$unset`s it when no courses remain.
- **Bootcamp → Review** (1: N) — deleting a bootcamp cascades to its reviews as well; `getAverageRating()` rolls ratings up into `bootcamp.averageRating` and `$unset`s it when no reviews remain.
- **User → Bootcamp / Course / Review** (1: N) — ownership used for `403` authorization; `User` has `timestamps: true` (`createdAt`/`updatedAt`).
- **Bootcamp** indexes `slug`, `user`, and `location.coordinates` (`2dsphere`); default `photo` is `"no-photo.jpg"`.
- **Review** carries a unique `(bootcamp, user)` index: one review per user per bootcamp.
- A `pre("save")` hook geocodes `bootcamp.address` into `bootcamp.location`, then clears the raw address; `updateBootcamp` regenerates `slug` on `name` change and re-geocodes on `address` change.
- Read paths use `.lean()`; foreign keys are indexed.

## Testing

```bash
npm test
```

- Suites live in `tests/` (79 files) plus `utils/csrf/verify_csrf.test.js` — **80 test files / 255 tests**, all passing on **Vitest 5.1.2** (`73.05s`, 0 failures, zero `ERR_ERL_*` / `WRN_ERL_*` / dotenv banner warnings).
- `tests/globalSetup.mjs` respects `MONGO_URI_TEST` when explicitly set (such as GitHub Actions `services: mongo:8`) and otherwise starts `mongodb-memory-server` (`12.1.0`) automatically.
- Vitest sets `NODE_ENV=test`, so CSRF stays on while `index.js` skips auto-connecting and `requestLogger` is silenced.
- `tests/helpers/cjsMock.js` cleanly mocks CommonJS modules under Vitest 5.

## CI & Vercel Deployment

- **GitHub Actions (`.github/workflows/ci.yml`)**: runs on pushes and pull requests to `main`, `SOURAV`, and `v2` across Node `22.x` and `24.x` with a `mongo:8` service container (`npm ci` → Prettier check → `npm audit --omit=dev --audit-level=high` → `npm test`). Pushes to `main` also run a gated Vercel production deploy job (skips cleanly when Vercel secrets are unset).
- **Vercel (`vercel.json`)**: uses modern v2 `rewrites` to `/index.js` with `engines.node >=22.18.0`. Select the **Express** Framework Preset in Vercel project settings (or add `builds` if using `Other`), set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (>= 32 chars), `SESSION_SECRET` (>= 32 chars), `CORS_ORIGIN`, `APP_URL`, geocoder, and SMTP env vars. See **[Setup and Configuration](docs/SETUP_AND_CONFIGURATION.md#9-deployment-configuration-vercel)** for the full checklist.

## Security

- `bcryptjs` 3 password hashing; `jose` HS256 JWT with pinned algorithm verification and configurable expiry; `httpOnly`, `sameSite: "strict"` cookies (`secure` in production).
- Production startup fails fast if `MONGO_URI`, `JWT_SECRET`, or `SESSION_SECRET` are missing or if secrets are shorter than 32 characters.
- Role-based authorization (`user`, `publisher`, `admin`) and resource ownership checks returning `403` Forbidden.
- Zod 4 validation on `params`, `body`, and `query` (including `http:`/`https:` URL check, `scholarshipsAvailable`, and radius bounds).
- Per-endpoint rate limits (login 10/10 min, register 10/10 min, forgot-password 5/15 min, reset 10/15 min) plus a global limiter (100/10 min) under `trust proxy: 1`.
- `helmet` 9, configurable `CORS_ORIGIN` allowlist, `hpp`, in-place `express-mongo-sanitize`, `lusca` CSRF, structured `requestLogger` with secret/header redaction.
- Photo upload enforces strict MIME allowlist (rejects `image/svg+xml`), extension allowlist, bounded size (`413` via `express-fileupload`), `path.resolve` confinement, and auto-creates `./public/uploads`.
- `npm audit --omit=dev` reports **0 vulnerabilities** (2 moderate dev-only advisories via `nodemon` → `minimatch`).

## Documentation

The documentation is organized across:

- **[Architecture](ARCHITECTURE.md)**: As-is architecture verified against source, plus planned lifecycle roadmap.
- **[System Design](docs/SYSTEM_DESIGN.md)**: Comprehensive system architecture, design patterns, and technical overview.
- **[Setup and Configuration](docs/SETUP_AND_CONFIGURATION.md)**: Installation, environment variables, Vitest, CI, and Vercel deployment checklist.
- **[API Reference](docs/API_REFERENCE.md)**: Detailed documentation of all API endpoints, envelopes, and examples.
- **[Database Schema](docs/DATABASE_SCHEMA.md)**: Mongoose schemas, indexes, hooks, and referential integrity.
- **[Dependencies](docs/DEPENDENCIES.md)**: Audited installed versions, security posture, and Vitest migration notes.
- **[Project Structure](docs/PROJECT_STRUCTURE.md)**: Codebase organization, file counts, and barrel export map.
- **[Project Flow](docs/PROJECT_FLOW.md)**: Request lifecycle and data flow diagrams.
- **[OpenAPI Spec](docs/swagger.json)**: Served interactively at `/docs`.

## Project Flow Diagram

```mermaid
flowchart TD

subgraph group_client["Client"]
end

subgraph group_api["HTTP API"]
  node_index_js["index.js<br/>app entry<br/>[index.js]"]
  node_routes_index["Routes<br/>router compose<br/>[index.js]"]
  node_middleware_index["Middleware<br/>[index.js]"]
  node_auth_mw["Auth<br/>[auth.js]"]
  node_validate_mw["Validate<br/>validation middleware<br/>[validate.js]"]
  node_async_mw["Async<br/>error wrapper<br/>[async.js]"]
  node_error_mw["Error Handler<br/>error middleware<br/>[error.js]"]
  node_request_logger["Request Log<br/>structured JSON logger<br/>[requestLogger.js]"]
end

subgraph group_domain["Domain"]
  node_auth_ctrl["Auth Ctrl<br/>auth controller<br/>[authController.js]"]
  node_users_ctrl["Users Ctrl<br/>user controller<br/>[usersController.js]"]
  node_bootcamps_ctrl["Bootcamps Ctrl<br/>bootcamp controller"]
  node_courses_ctrl["Courses Ctrl<br/>course controller"]
  node_reviews_ctrl["Reviews Ctrl<br/>review controller"]
  node_validators["Validators<br/>validation rules<br/>[index.js]"]
end

subgraph group_data["Data"]
  node_models_index["Models<br/>model exports<br/>[index.js]"]
  node_db_index[("DB<br/>database wiring<br/>[index.js]")]
  node_bootcamp_model["Bootcamp<br/>mongoose model<br/>[BootcampModel.js]"]
  node_course_model["Course<br/>mongoose model<br/>[CourseModel.js]"]
  node_review_model["Review<br/>mongoose model<br/>[ReviewModel.js]"]
  node_user_model["User<br/>mongoose model<br/>[UserModel.js]"]
end

subgraph group_integrations["Integrations"]
  node_geocoder["Geocoder<br/>external service<br/>[geocoder.js]"]
  node_send_mail["Send Mail<br/>email service<br/>[sendMail.js]"]
  node_csrf_utils["CSRF Utils<br/>security utility<br/>[reproduce_csrf.js]"]
end

subgraph group_ops["Ops"]
  node_seeder["Seeder<br/>data seeding<br/>[seeder.js]"]
  node_tests["API Tests<br/>integration tests<br/>[auth.test.js]"]
end

node_index_js -->|"mounts"| node_routes_index
node_index_js -->|"uses"| node_middleware_index
node_index_js -->|"connects"| node_db_index
node_index_js -->|"finalizes"| node_error_mw
node_routes_index -->|"routes"| node_auth_ctrl
node_routes_index -->|"routes"| node_users_ctrl
node_routes_index -->|"routes"| node_bootcamps_ctrl
node_routes_index -->|"routes"| node_courses_ctrl
node_routes_index -->|"routes"| node_reviews_ctrl
node_routes_index -->|"guards"| node_auth_mw
node_routes_index -->|"validates"| node_validate_mw
node_middleware_index -->|"exports"| node_async_mw
node_middleware_index -->|"exports"| node_auth_mw
node_middleware_index -->|"exports"| node_validate_mw
node_middleware_index -->|"exports"| node_request_logger
node_middleware_index -->|"exports"| node_error_mw
node_auth_ctrl -->|"uses"| node_user_model
node_users_ctrl -->|"uses"| node_user_model
node_bootcamps_ctrl -->|"uses"| node_bootcamp_model
node_bootcamps_ctrl -->|"calls"| node_geocoder
node_courses_ctrl -->|"uses"| node_course_model
node_reviews_ctrl -->|"uses"| node_review_model
node_auth_ctrl -->|"calls"| node_send_mail
node_bootcamps_ctrl -->|"checks"| node_validators
node_courses_ctrl -->|"checks"| node_validators
node_reviews_ctrl -->|"checks"| node_validators
node_users_ctrl -->|"checks"| node_validators
node_auth_ctrl -->|"checks"| node_validators
node_models_index -->|"exports"| node_bootcamp_model
node_models_index -->|"exports"| node_course_model
node_models_index -->|"exports"| node_review_model
node_models_index -->|"exports"| node_user_model
node_db_index -->|"supports"| node_models_index
node_seeder -->|"uses"| node_db_index
node_seeder -->|"loads"| node_models_index
node_tests -->|"exercises"| node_routes_index
node_tests -->|"regresses"| node_middleware_index
node_csrf_utils -->|"supports"| node_middleware_index
node_request_logger -->|"observes"| node_index_js

click node_index_js "https://github.com/sourav-roy/apinodejs/blob/SOURAV/index.js"
click node_routes_index "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/index.js"
click node_middleware_index "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/index.js"
click node_auth_mw "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/auth.js"
click node_validate_mw "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/validate.js"
click node_async_mw "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/async.js"
click node_error_mw "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/error.js"
click node_request_logger "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/requestLogger.js"
click node_auth_ctrl "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/authController.js"
click node_users_ctrl "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/usersController.js"
click node_bootcamps_ctrl "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/bootcampsController.js"
click node_courses_ctrl "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/coursesController.js"
click node_reviews_ctrl "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/reviewsController.js"
click node_validators "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/validators/index.js"
click node_models_index "https://github.com/sourav-roy/apinodejs/blob/SOURAV/models/index.js"
click node_db_index "https://github.com/sourav-roy/apinodejs/blob/SOURAV/db/index.js"
click node_bootcamp_model "https://github.com/sourav-roy/apinodejs/blob/SOURAV/models/BootcampModel.js"
click node_course_model "https://github.com/sourav-roy/apinodejs/blob/SOURAV/models/CourseModel.js"
click node_review_model "https://github.com/sourav-roy/apinodejs/blob/SOURAV/models/ReviewModel.js"
click node_user_model "https://github.com/sourav-roy/apinodejs/blob/SOURAV/models/UserModel.js"
click node_geocoder "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/geocoder.js"
click node_send_mail "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/sendMail.js"
click node_csrf_utils "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/csrf/reproduce_csrf.js"
click node_seeder "https://github.com/sourav-roy/apinodejs/blob/SOURAV/seeder.js"
click node_tests "https://github.com/sourav-roy/apinodejs/blob/SOURAV/tests/auth.test.js"

classDef toneNeutral fill:#f8fafc,stroke:#334155,stroke-width:1.5px,color:#0f172a
classDef toneBlue fill:#dbeafe,stroke:#2563eb,stroke-width:1.5px,color:#172554
classDef toneAmber fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#78350f
classDef toneMint fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#14532d
classDef toneRose fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#881337
classDef toneIndigo fill:#e0e7ff,stroke:#4f46e5,stroke-width:1.5px,color:#312e81
classDef toneTeal fill:#ccfbf1,stroke:#0f766e,stroke-width:1.5px,color:#134e4a
class node_index_js,node_routes_index,node_middleware_index,node_auth_mw,node_validate_mw,node_async_mw,node_error_mw,node_request_logger toneAmber
class node_auth_ctrl,node_users_ctrl,node_bootcamps_ctrl,node_courses_ctrl,node_reviews_ctrl,node_validators toneMint
class node_models_index,node_db_index,node_bootcamp_model,node_course_model,node_review_model,node_user_model toneRose
class node_geocoder,node_send_mail,node_csrf_utils toneIndigo
class node_seeder,node_tests toneTeal
```

## Architecture: Request Pipeline

```mermaid
flowchart TD

subgraph group_http["HTTP API"]
  node_server["Express server<br/>Node entrypoint<br/>[index.js]"]
  node_routes["Route composition<br/>Express router<br/>[index.js]"]
  node_bootcamp_routes["Bootcamp routes<br/>resource routes<br/>[bootcampsRoute.js]"]
  node_course_routes["Course routes<br/>resource routes<br/>[coursesRoute.js]"]
  node_review_routes["Review routes<br/>resource routes<br/>[reviewsRoute.js]"]
  node_account_routes["Auth and user routes<br/>account routes<br/>[authRoute.js]"]
  node_auth_middleware["Auth and authorization<br/>JWT middleware<br/>[auth.js]"]
  node_request_pipeline["Request safeguards<br/>middleware<br/>[advancedResults.js]"]
end

subgraph group_domain["Domain"]
  node_bootcamp_controller["Bootcamp controller"]
  node_course_controller["Course controller"]
  node_review_controller["Review controller"]
  node_auth_controller["Auth controller<br/>[authController.js]"]
  node_user_controller["User controller<br/>[usersController.js]"]
  node_models[("Bootcamp domain models<br/>Mongoose schemas<br/>[BootcampModel.js]")]
end

subgraph group_platform["Platform"]
  node_database[("MongoDB connection<br/>persistence adapter<br/>[db.js]")]
  node_geocoder{{"Geocoding service<br/>external integration<br/>[geocoder.js]"}}
  node_mail{{"Mail delivery<br/>external integration<br/>[sendMail.js]"}}
  node_seeder["Data seeder<br/>operations script<br/>[seeder.js]"]
  node_deployment{{"Vercel deployment<br/>serverless target<br/>[vercel.json]"}}
end

node_server -->|"applies"| node_request_pipeline
node_server -->|"applies"| node_auth_middleware
node_server -->|"mounts"| node_routes
node_routes -->|"composes"| node_bootcamp_routes
node_routes -->|"composes"| node_course_routes
node_routes -->|"composes"| node_review_routes
node_routes -->|"composes"| node_account_routes
node_auth_middleware -.->|"protects"| node_bootcamp_routes
node_auth_middleware -.->|"protects"| node_course_routes
node_auth_middleware -.->|"protects"| node_review_routes
node_auth_middleware -.->|"protects"| node_account_routes
node_bootcamp_routes -->|"dispatches"| node_bootcamp_controller
node_course_routes -->|"dispatches"| node_course_controller
node_review_routes -->|"dispatches"| node_review_controller
node_account_routes -->|"dispatches"| node_auth_controller
node_account_routes -->|"dispatches"| node_user_controller
node_bootcamp_controller -->|"reads and writes"| node_models
node_course_controller -->|"reads and writes"| node_models
node_review_controller -->|"reads and writes"| node_models
node_auth_controller -->|"manages users"| node_models
node_user_controller -->|"manages users"| node_models
node_models -->|"persists through"| node_database
node_bootcamp_controller -->|"geocodes addresses"| node_geocoder
node_auth_controller -->|"sends recovery mail"| node_mail
node_seeder -->|"loads seed records"| node_models
node_deployment -->|"hosts"| node_server

click node_server "https://github.com/sourav-roy/apinodejs/blob/SOURAV/index.js"
click node_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/index.js"
click node_bootcamp_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/bootcampsRoute.js"
click node_course_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/coursesRoute.js"
click node_review_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/reviewsRoute.js"
click node_account_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/authRoute.js"
click node_auth_middleware "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/auth.js"
click node_request_pipeline "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/advancedResults.js"
click node_bootcamp_controller "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/bootcampsController.js"
click node_course_controller "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/coursesController.js"
click node_review_controller "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/reviewsController.js"
click node_auth_controller "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/authController.js"
click node_user_controller "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/usersController.js"
click node_models "https://github.com/sourav-roy/apinodejs/blob/SOURAV/models/BootcampModel.js"
click node_database "https://github.com/sourav-roy/apinodejs/blob/SOURAV/db/db.js"
click node_geocoder "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/geocoder.js"
click node_mail "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/sendMail.js"
click node_seeder "https://github.com/sourav-roy/apinodejs/blob/SOURAV/seeder.js"
click node_deployment "https://github.com/sourav-roy/apinodejs/blob/SOURAV/vercel.json"

classDef toneNeutral fill:#f8fafc,stroke:#334155,stroke-width:1.5px,color:#0f172a
classDef toneBlue fill:#dbeafe,stroke:#2563eb,stroke-width:1.5px,color:#172554
classDef toneAmber fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#78350f
classDef toneMint fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#14532d
classDef toneRose fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#881337
classDef toneIndigo fill:#e0e7ff,stroke:#4f46e5,stroke-width:1.5px,color:#312e81
classDef toneTeal fill:#ccfbf1,stroke:#0f766e,stroke-width:1.5px,color:#134e4a
class node_server,node_routes,node_bootcamp_routes,node_course_routes,node_review_routes,node_account_routes,node_auth_middleware,node_request_pipeline toneBlue
class node_bootcamp_controller,node_course_controller,node_review_controller,node_auth_controller,node_user_controller,node_models toneAmber
class node_database,node_geocoder,node_mail,node_seeder,node_deployment toneMint
```

## Diagram Legend

```mermaid
flowchart TD

subgraph group_api["HTTP API"]
  node_server["Server bootstrap<br/>Express entry point<br/>[index.js]"]
  node_routes["Route aggregation<br/>router composition<br/>[index.js]"]
  node_auth_routes["Auth routes<br/>router<br/>[authRoute.js]"]
  node_bootcamp_routes["Bootcamp routes<br/>router<br/>[bootcampsRoute.js]"]
  node_controllers["Controller exports<br/>controller composition<br/>[index.js]"]
  node_authz{{"JWT &amp; role guard<br/>auth middleware<br/>[auth.js]"}}
  node_results["Query results middleware<br/>pagination/filtering<br/>[advancedResults.js]"]
  node_validation_errors["Validation &amp; error boundary<br/>middleware<br/>[validate.js]"]
end

subgraph group_domain["Domain"]
  node_bootcamps["Bootcamp controller<br/>resource controller"]
  node_courses["Course controller<br/>resource controller"]
  node_reviews["Review controller<br/>resource controller"]
  node_users["User controller<br/>user administration<br/>[usersController.js]"]
  node_auth["Auth controller<br/>identity workflow<br/>[authController.js]"]
  node_models[("Mongoose aggregates<br/>persistence models<br/>[BootcampModel.js]")]
  node_database[("MongoDB connection<br/>database adapter<br/>[db.js]")]
end

subgraph group_integrations["Integrations &amp; operations"]
  node_geocoder{{"Geocoding service<br/>external service adapter<br/>[geocoder.js]"}}
  node_email{{"Email delivery<br/>external integration<br/>[sendMail.js]"}}
  node_seeder["Data seeder<br/>development operation<br/>[seeder.js]"]
  node_fixtures["Bootcamp fixtures<br/>seed data<br/>[bootcamps.json]"]
  node_deployment["Vercel deployment<br/>deployment config<br/>[vercel.json]"]
end

node_deployment -.->|"deploys"| node_server
node_server -->|"mounts"| node_routes
node_server -->|"applies"| node_authz
node_server -->|"applies"| node_validation_errors
node_routes -->|"includes"| node_auth_routes
node_routes -->|"includes"| node_bootcamp_routes
node_routes -->|"dispatches through"| node_controllers
node_auth_routes -->|"dispatches"| node_auth
node_bootcamp_routes -->|"dispatches"| node_bootcamps
node_authz -->|"protects"| node_auth
node_authz -->|"authorizes"| node_users
node_results -->|"enriches queries"| node_bootcamps
node_controllers -->|"exports"| node_courses
node_controllers -->|"exports"| node_reviews
node_controllers -->|"exports"| node_users
node_bootcamps -->|"persists"| node_models
node_courses -->|"persists"| node_models
node_reviews -->|"persists"| node_models
node_users -->|"persists"| node_models
node_auth -->|"manages users"| node_models
node_models -->|"uses"| node_database
node_bootcamps -->|"geocodes writes"| node_geocoder
node_auth -->|"sends reset email"| node_email
node_seeder -->|"loads"| node_fixtures
node_seeder -->|"seeds"| node_database

click node_server "https://github.com/sourav-roy/apinodejs/blob/SOURAV/index.js"
click node_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/index.js"
click node_auth_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/authRoute.js"
click node_bootcamp_routes "https://github.com/sourav-roy/apinodejs/blob/SOURAV/routes/bootcampsRoute.js"
click node_controllers "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/index.js"
click node_authz "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/auth.js"
click node_results "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/advancedResults.js"
click node_validation_errors "https://github.com/sourav-roy/apinodejs/blob/SOURAV/middleware/validate.js"
click node_bootcamps "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/bootcampsController.js"
click node_courses "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/coursesController.js"
click node_reviews "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/reviewsController.js"
click node_users "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/usersController.js"
click node_auth "https://github.com/sourav-roy/apinodejs/blob/SOURAV/controllers/authController.js"
click node_models "https://github.com/sourav-roy/apinodejs/blob/SOURAV/models/BootcampModel.js"
click node_database "https://github.com/sourav-roy/apinodejs/blob/SOURAV/db/db.js"
click node_geocoder "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/geocoder.js"
click node_email "https://github.com/sourav-roy/apinodejs/blob/SOURAV/utils/sendMail.js"
click node_seeder "https://github.com/sourav-roy/apinodejs/blob/SOURAV/seeder.js"
click node_fixtures "https://github.com/sourav-roy/apinodejs/blob/SOURAV/_data/bootcamps.json"
click node_deployment "https://github.com/sourav-roy/apinodejs/blob/SOURAV/vercel.json"

classDef toneNeutral fill:#f8fafc,stroke:#334155,stroke-width:1.5px,color:#0f172a
classDef toneBlue fill:#dbeafe,stroke:#2563eb,stroke-width:1.5px,color:#172554
classDef toneAmber fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#78350f
classDef toneMint fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#14532d
classDef toneRose fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#881337
classDef toneIndigo fill:#e0e7ff,stroke:#4f46e5,stroke-width:1.5px,color:#312e81
classDef toneTeal fill:#ccfbf1,stroke:#0f766e,stroke-width:1.5px,color:#134e4a
class node_server,node_routes,node_auth_routes,node_bootcamp_routes,node_controllers,node_authz,node_results,node_validation_errors toneBlue
class node_bootcamps,node_courses,node_reviews,node_users,node_auth,node_models,node_database toneAmber
class node_geocoder,node_email,node_seeder,node_fixtures,node_deployment toneMint
```

## Key Features

- **Bootcamps**: Create, read, update, and delete bootcamps.
- **Courses**: Manage courses associated with bootcamps.
- **Reviews**: Users can review bootcamps.
- **Users & Authentication**: 
    - JWT/ Cookie-based authentication.
    - User roles (User, Publisher, Admin).
    - Password reset and update profile.
- **Geocoding**: Calculate location and radius for bootcamps.
- **File Upload**: Upload photos for bootcamps.
- **Security**: 
    - Password encryption (`bcryptjs` 3).
    - Rate limiting (`express-rate-limit` 8 under `trust proxy: 1`).
    - NoSQL injection protection (in-place `express-mongo-sanitize`).
    - Security headers (`helmet` 9) and JSON-only responses.
    - HPP protection.
    - Configurable `CORS_ORIGIN` allowlist.
    - CSRF protection (`lusca` outside `development`).
    - Zod 4 request validation and strict SVG-rejecting image upload validation.

## License
MIT
