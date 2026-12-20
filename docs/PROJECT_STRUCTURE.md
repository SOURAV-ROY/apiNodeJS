# Project Structure

| Field            | Value                                                                                                                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System           | bootcamp-api (`apiNodeJS`)                                                                                                                                                                                 |
| Document version | 3.0                                                                                                                                                                                                        |
| Status           | Sections 1–8 updated to implemented production codebase · Sections 9–10 proposed                                                                                                                           |
| Owner            | SOURAV ROY                                                                                                                                                                                                 |
| Last updated     | 2026-12-20                                                                                                                                                                                                 |
| Module system    | CommonJS (`type` unset)                                                                                                                                                                                    |
| Companion docs   | [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) · [PROJECT_FLOW.md](./PROJECT_FLOW.md) · [API_REFERENCE.md](./API_REFERENCE.md) · [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) · [DEPENDENCIES.md](./DEPENDENCIES.md) |

> **How to read this.** Sections 1–8 describe the repository **as it runs today** after the security/production fixes, dependency upgrades (`jose`, `zod`, `chalk`), CI workflow, and Jest → **Vitest 5.1.2** migration. Sections 9–10 are **[PROPOSED]** lifecycle additions.

---

## Table of Contents

1. [Repository at a glance](#1-repository-at-a-glance)
2. [Root files](#2-root-files)
3. [Application source](#3-application-source)
4. [Barrel exports](#4-barrel-exports)
5. [Configuration](#5-configuration)
6. [Tests](#6-tests)
7. [Data and scripts](#7-data-and-scripts)
8. [Tooling directories](#8-tooling-directories)
9. [Proposed lifecycle layout](#9-proposed-lifecycle-layout) **[PROPOSED]**
10. [Proposed conventions](#10-proposed-conventions) **[PROPOSED]**
11. [Structural issues found](#11-structural-issues-found)
12. [Verification performed](#12-verification-performed)

---

## 1. Repository at a glance

### 1.1 Size

| Area                                                                                                                                                          | Files   | Lines      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- |
| `tests/` (`79` `*.test.js` + `globalSetup.mjs` + `helpers/cjsMock.js`)                                                                                        | 81      | 7,991      |
| `controllers/`                                                                                                                                                | 6       | 1,197      |
| `models/`                                                                                                                                                     | 5       | 486        |
| `middleware/`                                                                                                                                                 | 8       | 460        |
| `utils/` (incl. `validators/` & `csrf/verify_csrf.test.js`)                                                                                                   | 14      | 441        |
| `routes/`                                                                                                                                                     | 6       | 381        |
| `index.js`                                                                                                                                                    | 1       | 316        |
| `seeder.js`                                                                                                                                                   | 1       | 142        |
| `db/`                                                                                                                                                         | 2       | 71         |
| `scripts/`                                                                                                                                                    | 1       | 37         |
| `config/`                                                                                                                                                     | 1       | 2          |
| `_data/`                                                                                                                                                      | 6       | 476        |
| **Application runtime source** (`index.js` + `seeder.js` + `db/` + `config/` + `routes/` + `controllers/` + `models/` + `middleware/` + `utils/` excl. tests) | **~49** | **~3,530** |

Tests total **80 files / 255 tests** (79 in `tests/` + `utils/csrf/verify_csrf.test.js`), all passing on Vitest 5.1.2.

### 1.2 Top-level tree

```
apiNodeJS/
├── index.js                  # App wiring, env checks, cached DB, requestLogger, /health, requireDb, routes, JSON 404, graceful shutdown
├── seeder.js                 # Data import / destroy (dependency-ordered batches)
├── package.json              # main: index.js, CommonJS, engines.node >=22.18.0, license: MIT
├── package-lock.json
├── .nvmrc                    # 22.18.0
├── vitest.config.mjs         # Vitest 5 config (globals, node env, globalSetup.mjs, fileParallelism: false)
├── vercel.json               # Vercel v2 rewrites -> /index.js
├── .github/workflows/ci.yml  # GitHub Actions CI (Node 22.x/24.x, mongo:8, Prettier, audit, tests, main deploy)
├── .prettierrc  .prettierignore
├── .env  .env.example        # .env gitignored; .env.example scrubbed to placeholders
├── .gitignore
├── README.md  LICENSE        # MIT
├── public/                   # Gitignored; auto-created recursively on photo upload
├── app.log                   # Local log file (gitignored)
├── CMD.txt                   # Ad-hoc command scratchpad
├── demo.js                   # Standalone HTTP demo — not part of the app
│
├── config/                   # 1 file (config.json — bare hostname, USED by forgotPassword)
├── controllers/              # 6 files (explicit named index.js barrel)
├── db/                       # 2 files (cached serverless Mongoose connection)
├── docs/                     # 10 files
├── middleware/               # 8 files (explicit named index.js barrel; requestLogger wired)
├── models/                   # 5 files (Bootcamp, Course, Review, User + barrel)
├── routes/                   # 6 files
├── scripts/                  # 1 file
├── tests/                    # 81 files (79 *.test.js + globalSetup.mjs + helpers/cjsMock.js)
├── utils/                    # 14 files
│   ├── csrf/                 # 3 files (incl. verify_csrf.test.js)
│   └── validators/           # 7 files (6 Zod 4 modules + namespaced barrel)
├── _data/                    # 6 files — seed fixtures + 2 legacy generators
├── backup/                   # 2 files — not referenced anywhere
├── test/                     # Empty directory
│
├── .cursor/  .jules/  .qodo/ .puku-cli/   # Tooling
├── .idea/                    # JetBrains — gitignored
└── node_modules/
```

### 1.3 `public/` upload directory (auto-created)

`FILE_UPLOAD_PATH` (default `./public/uploads`) is ignored in `.gitignore` (`public/`). `controllers/bootcampsController.js` now creates it automatically via `fs.promises.mkdir(resolvedUploadDir, { recursive: true })` and enforces `path.resolve` confinement on every upload. (Local disk remains ephemeral on serverless hosts like Vercel.)

---

## 2. Root files

### 2.1 Application entry

| File        | Lines | Purpose                                                                                                                                                                                                                                                                                                                                               |
| ----------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.js`  | 316   | Clean app wiring (dead commented code & `xss-clean` removed): consolidated env checks, cached DB connect, `requestLogger`, bounded `fileUpload` (`413`), `rateLimit` v8 (`trust proxy: 1`), `CORS_ORIGIN` allowlist, `/health`, `requireDb`, routes, Swagger, JSON `404`, `errorHandler`, graceful shutdown (`SIGTERM`/`SIGINT`/`unhandledRejection`) |
| `seeder.js` | 142   | `node seeder.js -i` / `-d`, with `--test` / `NODE_ENV=test` switching to `MONGO_URI_TEST` and stubbing the geocoder (`dotenv.config({ quiet: true })`, `chalk`)                                                                                                                                                                                       |

`index.js` guards the listener so importing it in tests does not bind a port:

```js
if (require.main === module) {
  const server = app.listen(PORT, () => {
    /* ... */
  });
}
```

`PORT` falls back to `5000`, but `.env` sets `4444`.

### 2.2 `index.js` structure

| Lines   | Section                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1–35    | Imports (`chalk`, `dotenv.config({ quiet: true })`, named `rateLimit`)                                                                                                                            |
| 36–67   | Consolidated production secret check (`>=32` chars) and non-prod fallbacks                                                                                                                        |
| 69–80   | Eager `connectDB()` outside `test`                                                                                                                                                                |
| 82–198  | Global middleware (`trust proxy: 1`, `json`, `cookies`, `requestLogger`, `morgan`, bounded `fileUpload`, `mongoSanitize`, `helmet` 9, `rateLimit`, `hpp`, `CORS_ORIGIN`, `session`, `lusca.csrf`) |
| 200–222 | `express.static("public")`, `GET /`, `GET /health`                                                                                                                                                |
| 224–258 | `requireDb` + `/api/v1/*` routers, `/docs` Swagger UI, JSON `404`, `errorHandler`                                                                                                                 |
| 260–316 | Guarded `app.listen`, graceful shutdown (`SIGTERM`/`SIGINT`/`unhandledRejection`), `module.exports = app`                                                                                         |

All ~206 lines of legacy commented-out bootstrap code and commented `xss-clean` lines have been removed.

### 2.3 Configuration files

| File                              | Contents                                                                                                | Notes                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `package.json`                    | `main: index.js`, `type` unset (CommonJS), `engines.node: ">=22.18.0"`, `license: "MIT"`                | Aligned with `LICENSE`                                           |
| `.nvmrc`                          | `22.18.0`                                                                                               | Pins local/CI Node.js version                                    |
| `vitest.config.mjs`               | `environment: "node"`, `globals: true`, `fileParallelism: false`, `globalSetup.mjs`                     | Replaced `jest.config.js` and `babel.config.json` (both deleted) |
| `vercel.json`                     | `$schema`, `version: 2`, `rewrites` → `/index.js`                                                       | Select **Express** Framework Preset on Vercel                    |
| `.github/workflows/ci.yml`        | Node `22.x`/`24.x`, `services: mongo:8`, Prettier check, prod audit, `npm test`, gated deploy on `main` | Validated YAML                                                   |
| `.prettierrc` / `.prettierignore` | Prettier formatting defaults                                                                            | Run via `npm run format`                                         |
| `.gitignore`                      | Ignores `.env`, `.env.test`, `public/`, `*.log`, `.idea/`, `node_modules/`                              | Leading-space bug on `public` fixed                              |
| `.env.example`                    | Scrubbed `<...>` placeholder template incl. `CORS_ORIGIN`, `APP_URL`                                    | Safe to commit                                                   |

### 2.4 `.env.example` & secrets

`.env.example` has been scrubbed to safe `<...>` placeholders (no live API keys or MongoDB credentials). `.env` remains gitignored.

### 2.5 Files that should not be in the repo

| File      | Size    | Issue                                                                |
| --------- | ------- | -------------------------------------------------------------------- |
| `app.log` | 124 KB  | Gitignored by `*.log`, but present on disk                           |
| `CMD.txt` | —       | Ad-hoc command scratchpad, not documentation                         |
| `demo.js` | —       | Standalone `http.createServer` todo demo — unrelated to the API      |
| `backup/` | 2 files | `pinoLogger.js` + a 34 KB `swagger.json` — **not imported anywhere** |

None of these are referenced by the application.

---

## 3. Application source

### 3.1 `models/` — 5 files, 486 lines

Mongoose schemas. Registered in `models/index.js`.

| File               | Collection  | Exports                                                                                                                                    |
| ------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `BootcampModel.js` | `bootcamps` | `Bootcamp` — `slug` index, `photo: "no-photo.jpg"`, guarded slug + geocode `pre("save")`, course **and review** cascade, `courses` virtual |
| `CourseModel.js`   | `courses`   | `Course` — `scholarshipsAvailable`, `chalk`, `getAverageCost` static, recalculation hooks                                                  |
| `ReviewModel.js`   | `reviews`   | `Review` — `chalk.cyan.bold`, `getAverageRating` static, compound unique index                                                             |
| `UserModel.js`     | `users`     | `User` — `timestamps: true`, RFC-friendly email regex, `bcryptjs` 3 hook, `jose` `async getSignedJwtToken()` / reset-token methods         |
| `index.js`         | —           | Barrel: `{ Bootcamp, Course, Review, User }`                                                                                               |

**Naming convention:** `<Singular>Model.js`. Follow it for new models.

Schema details: [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md).

### 3.2 `controllers/` — 6 files, 1,197 lines

Request handlers. All wrapped in `asyncHandler`, so none contains `try/catch`. Ownership checks return **`403`**.

| File                     | Handles                                                                                      | Notable                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `authController.js`      | register, login, logout, `getMe`, forgot/reset password, update details/password, CSRF token | `async sendTokenResponse`; `APP_URL` / bare `config.hostname` reset URL                                             |
| `bootcampsController.js` | Bootcamp CRUD, photo upload, radius search                                                   | One-bootcamp-per-publisher guard; `updateBootcamp` re-slugifies/re-geocodes; SVG-rejecting upload with auto `mkdir` |
| `coursesController.js`   | Course CRUD scoped to a bootcamp                                                             | `POST` returns `201` (`400` if `:bootcampId` missing); whitelisted fields                                           |
| `reviewsController.js`   | Review CRUD                                                                                  | `POST` returns `201` (`400` if `:bootcampId` missing); one review per user per bootcamp                             |
| `usersController.js`     | Admin user management                                                                        | Strips `password`/reset fields on `createUser`; self-demotion / self-delete guards                                  |
| `index.js`               | —                                                                                            | **Explicit named exports** (31 exports; spread removed)                                                             |

### 3.3 `routes/` — 6 files, 381 lines

Route definitions and middleware composition (`express-rate-limit` v8 named `rateLimit` in `authRoute.js`; `radiusParamsSchema` on `/radius/:zipcode/:distance` in `bootcampsRoute.js`).

| File                | Mounted at          | Also mounted at                         |
| ------------------- | ------------------- | --------------------------------------- |
| `bootcampsRoute.js` | `/api/v1/bootcamps` | —                                       |
| `coursesRoute.js`   | `/api/v1/courses`   | `/api/v1/bootcamps/:bootcampId/courses` |
| `reviewsRoute.js`   | `/api/v1/reviews`   | `/api/v1/bootcamps/:bootcampId/reviews` |
| `authRoute.js`      | `/api/v1/auth`      | —                                       |
| `usersRoute.js`     | `/api/v1/users`     | —                                       |
| `index.js`          | —                   | Barrel                                  |

`coursesRoute` and `reviewsRoute` use `express.Router({ mergeParams: true })` so `:bootcampId` reaches the controller when nested.

**Naming convention:** `<plural>Route.js`.

### 3.4 `middleware/` — 8 files, 460 lines

| File                 | Exports                                               | Used by `index.js` / routes?                  |
| -------------------- | ----------------------------------------------------- | --------------------------------------------- |
| `auth.js`            | `protect` (`jose`), `authorize`                       | Yes (routes)                                  |
| `advancedResults.js` | `advancedResults(model, populate)`                    | Yes (routes)                                  |
| `validate.js`        | `validate(schema, property)` (Zod 4)                  | Yes (routes)                                  |
| `error.js`           | `errorHandler`                                        | Yes (`index.js`)                              |
| `async.js`           | `asyncHandler` (returns Promise)                      | Yes (controllers)                             |
| `requestLogger.js`   | `requestLogger` (single-emit, redacted, skips `test`) | **Yes (`index.js`)**                          |
| `logger.js`          | `logger` (legacy `chalk` logger)                      | Exported only (superseded by `requestLogger`) |
| `index.js`           | Explicit named barrel                                 | Yes                                           |

### 3.5 `utils/` — 14 files, 441 lines

```
utils/
├── index.js                  # Barrel: ErrorResponse, geocoder, sendMail
├── ErrorResponse.js          # ErrorResponse(message, statusCode, errors, source)
├── geocoder.js               # node-geocoder wrapper (LocationIQ default, chalk)
├── sendMail.js               # Nodemailer 10 transport (port-aware secure + timeouts)
├── validators/               # Zod 4 schemas
│   ├── index.js              # Barrel: 6 validator namespaces
│   ├── commonValidator.js    # idSchema (24-hex), querySchema (z.looseObject + coerce), radiusParamsSchema
│   ├── authValidator.js
│   ├── bootcampValidator.js  # http/https URL refinement
│   ├── courseValidator.js    # scholarshipsAvailable (plural)
│   ├── reviewValidator.js
│   └── userValidator.js
└── csrf/
    ├── reproduce_csrf.js
    ├── verify_csrf.test.js   # Included in vitest.config.mjs
    └── verify_manual.js
```

### 3.6 `db/` — 2 files, 71 lines

| File       | Purpose                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `db.js`    | `connectDB()` — caches `{ conn, promise, url }` on `global.__mongooseConn`, sets `strictQuery: false`, `strictPopulate: false`, throws on missing URI/error (no `process.exit(1)`), uses `chalk` |
| `index.js` | Re-exports `connectDB`                                                                                                                                                                           |

`config/config.json` contains `{ "hostname": "bootcamps.vercel.app" }` (bare hostname) and **IS actively used** by `controllers/authController.js` (`forgotPassword`) as the fallback when `process.env.APP_URL` is unset.

---

## 4. Barrel exports

Every layer re-exports through an `index.js`. **A new module is invisible until registered in the right barrel.**

```mermaid
flowchart LR
    M[models/*.js] --> MI[models/index.js<br/>named exports]
    MI --> C[controllers/*.js]
    C --> CI[controllers/index.js<br/>named exports]
    CI --> R[routes/*.js]
    R --> RI[routes/index.js<br/>named]
    RI --> I[index.js<br/>app.use]
    MW[middleware/*.js] --> MWI[middleware/index.js<br/>named exports]
    V[utils/validators/*.js] --> VI[validators/index.js<br/>namespaced]
    U[utils/*.js] --> UI[utils/index.js<br/>named]
```

### 4.1 All 6 barrels use explicit named / namespaced exports

| Barrel                      | Style                                                 | Collision risk |
| --------------------------- | ----------------------------------------------------- | -------------- |
| `models/index.js`           | Named: `{ Bootcamp, Course, Review, User }`           | Safe           |
| `utils/index.js`            | Named                                                 | Safe           |
| `utils/validators/index.js` | Namespaced: `{ authValidator, ... }`                  | Safe           |
| `routes/index.js`           | Named                                                 | Safe           |
| `controllers/index.js`      | Named (31 explicit exports)                           | Safe           |
| `middleware/index.js`       | Named (`protect`, `authorize`, `requestLogger`, etc.) | Safe           |

Object spreads previously in `controllers/index.js` and `middleware/index.js` were replaced with explicit named exports.

### 4.2 Actual import paths in use

Verified by grep — the barrels are used inconsistently:

| Import                           | Used by                          |
| -------------------------------- | -------------------------------- |
| `require("../utils")`            | All 5 controllers + 8 test files |
| `require("../utils/validators")` | All 5 route files                |
| `require("../models")`           | Controllers and tests            |
| `require("../middleware")`       | Route files                      |
| `require("./db")`                | `index.js`                       |

Barrels are the norm, which is good — but `utils/csrf/*` and `middleware/requestLogger.js` bypass them entirely.

---

## 5. Configuration

### 5.1 Environment variables

Loaded by `dotenv` at the top of `index.js`, and separately in `seeder.js` and `scripts/test_geocoder.js`.

| Variable                                                   | Default in `.env`                         | Required in prod |
| ---------------------------------------------------------- | ----------------------------------------- | ---------------- |
| `NODE_ENV`                                                 | `development`                             | —                |
| `PORT`                                                     | `4444` (code fallback `5000`)             | —                |
| `MONGO_URI`                                                | `mongodb://localhost:27017/bnodeapi`      | **Yes**          |
| `MONGO_URI_TEST`                                           | `mongodb://localhost:27017/bnodeapi_test` | —                |
| `GEOCODER_PROVIDER`                                        | `locationiq`                              | —                |
| `GEOCODER_API_KEY`                                         | _(real key present)_                      | —                |
| `FILE_UPLOAD_PATH`                                         | `./public/uploads`                        | —                |
| `MAX_FILE_UPLOAD`                                          | `1000000`                                 | —                |
| `JWT_SECRET`                                               | _(value present)_                         | **Yes**          |
| `JWT_EXPIRE`                                               | `30d`                                     | —                |
| `JWT_COOKIE_EXPIRE`                                        | `30` (days)                               | —                |
| `SESSION_SECRET`                                           | _(value present)_                         | **Yes**          |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_EMAIL` / `SMTP_PASSWORD` | Mailtrap                                  | —                |
| `FROM_EMAIL` / `FROM_NAME`                                 | —                                         | —                |

| `CORS_ORIGIN`, `APP_URL` | Optional / recommended | — |

Production hard-fails without `SESSION_SECRET` (`>=32` chars), `JWT_SECRET` (`>=32` chars), and `MONGO_URI`. Dev and test get safe fallbacks.

### 5.2 `.env.example` (scrubbed)

`.env.example` contains only safe `<...>` placeholder values (all commented Atlas credentials and API keys were scrubbed) and includes `CORS_ORIGIN` and `APP_URL`.

### 5.3 Removed Babel config

`babel.config.json` (and `jest.config.js`) were deleted when migrating from Jest + Babel to **Vitest 5.1.2**.

### 5.4 Port and host

`.env` sets `PORT=4444`; `index.js` falls back to `5000` if unset. `config/config.json` holds bare `"hostname": "bootcamps.vercel.app"` and is actively read by `controllers/authController.js` (`forgotPassword`) when `APP_URL` is unset.

---

## 6. Tests

### 6.1 Layout

**79** `*.test.js` files in `tests/` (plus `tests/globalSetup.mjs` and `tests/helpers/cjsMock.js`) and **1** test file in `utils/csrf/verify_csrf.test.js` (**80 total test files / 255 tests**). Runs on **Vitest 5.1.2** + Supertest 7 via `npm test` (`vitest run`) and `npm run test:watch` (`vitest`).

`vitest.config.mjs` wires `globalSetup: ["./tests/globalSetup.mjs"]`, which respects `MONGO_URI_TEST` in CI (`services: mongo:8`) and falls back to `mongodb-memory-server` (`12.1.0`) locally.

### 6.2 New production & security suites added

- `tests/production_security.test.js` — `/health`, JSON `404`, malformed JSON `400`, `CORS_ORIGIN`, `express-rate-limit` v8 + `trust proxy: 1`, `requestLogger` single-emit & redaction, `errorHandler` + `413` `fileUpload`, `advancedResults` operator/`+password`/limit/pagination.
- `tests/auth_jose_and_validators.test.js` — `jose` HS256 round-trip/tampered/expired/wrong-alg/orphan JWT; all 6 Zod 4 validator modules incl. `radiusParamsSchema` and `scholarshipsAvailable`.
- `tests/models_controllers_production.test.js` — `Bootcamp` cascade delete (courses + reviews), `slug` index, `no-photo.jpg`, `updateBootcamp` re-slugify/re-geocode, `User` timestamps/emails, `createUser` secret stripping, `forgotPassword` URL, SVG rejection & `mkdir`, `seeder.js` order.

### 6.3 Current suite state

|           | Files  | Tests   |
| --------- | ------ | ------- |
| Passing   | **80** | **255** |
| Failing   | **0**  | **0**   |
| **Total** | **80** | **255** |

Runtime: `73.05s`, exit code `0`, zero `ERR_ERL_*` / `WRN_ERL_*` / dotenv banner warnings.

### 6.4 Naming

Test files use snake_case with a `.test.js` suffix. The naming is descriptive but inconsistent (`pre_update_*` vs `preupdate_*`). No directory nesting — everything is flat in `tests/`.

---

## 7. Data and scripts

### 7.1 `_data/` — 6 files, 129 lines

| File             | Purpose                                                                    |
| ---------------- | -------------------------------------------------------------------------- |
| `users.json`     | Seed users                                                                 |
| `bootcamps.json` | Seed bootcamps                                                             |
| `courses.json`   | Seed courses                                                               |
| `reviews.json`   | Seed reviews                                                               |
| `bootcamp.js`    | Faker generator — 1,000 bootcamps in batches of 100. **Hardcoded URI**     |
| `seed.js`        | Faker generator for users — `uri = "String"` (**placeholder, cannot run**) |

The two `.js` generators are **not referenced by `seeder.js`**, which reads only the four JSON files. `seed.js` has `uri: "String"` as a literal placeholder and uses removed Mongoose options (`useNewUrlParser`, `useCreateIndex`, `useFindAndModify`, `useUnifiedTopology`) — it would throw if run.

`bootcamp.js` hardcodes `mongodb://127.0.0.1:27017/bnodeapi`, bypassing `MONGO_URI`.

### 7.2 `scripts/` — 1 file

`test_geocoder.js` — loads `.env` relative to `__dirname`, then calls `geocoder.geocode()` and prints the result. A manual diagnostic, not wired into `package.json`.

### 7.3 `backup/` — 2 files, unreferenced

| File            | Size   | Status                                                        |
| --------------- | ------ | ------------------------------------------------------------- |
| `pinoLogger.js` | 1.3 KB | Pino + pino-http logger — **`pino` is not in `package.json`** |
| `swagger.json`  | 34 KB  | Older copy of the spec                                        |

Neither is imported anywhere. `pinoLogger.js` cannot even run — its dependencies are not installed. The directory is a graveyard; delete it or move the logger into `middleware/` if Pino is adopted.

---

## 8. Tooling directories

| Directory    | Tracked         | Contents                                                                                |
| ------------ | --------------- | --------------------------------------------------------------------------------------- |
| `.idea/`     | No (gitignored) | JetBrains project files, data-source config                                             |
| `.jules/`    | Yes             | `bolt.md`, `sentinel.md` — dated engineering learnings (performance, security findings) |
| `.cursor/`   | Yes             | Empty                                                                                   |
| `.qodo/`     | Yes             | Empty                                                                                   |
| `.puku-cli/` | Yes             | `settings.local.json`                                                                   |

`.jules/` is genuinely useful — a dated log of performance and security learnings, including the `bootcamp.user` optional-chaining DoS fix and the `Promise.all` seeder optimisation. Worth keeping.

`.cursor/` and `.qodo/` are empty and can be removed.

---

## 9. Proposed lifecycle layout **[PROPOSED]**

From [SYSTEM_DESIGN.md §4.3](./SYSTEM_DESIGN.md) and [PRD_BOOTCAMP_LIFECYCLE.md](./PRD_BOOTCAMP_LIFECYCLE.md).

### 9.1 New `services/` layer

The single biggest structural change. Lifecycle rules currently have no home; without a service layer they would be duplicated across controllers.

```
services/                          # NEW
├── lifecycle/
│   ├── stageMachine.js            # STAGES + TRANSITIONS — single source of truth
│   ├── gates.js                   # One pure evaluator per transition
│   ├── transitions.js             # Transactional advance / rollback
│   └── policies.js                # Cohort.settings resolver + defaults
├── gradingService.js              # Rubric scoring, weighted averages
├── progressService.js             # Attendance %, progress %
├── auditService.js                # Append-only AuditLog writer
└── notificationService.js         # Post-commit email dispatch
```

**Justification rule:** a service exists only if it is called from more than one place **or** owns a transaction boundary. Single-collection CRUD stays in controllers, as today.

### 9.2 New models — 15 files

`CohortModel.js`, `EnrollmentModel.js`, `ApplicationModel.js`, `AssessmentModel.js`, `OnboardingModel.js`, `ClassSessionModel.js`, `AttendanceModel.js`, `AssignmentModel.js`, `SubmissionModel.js`, `ProjectModel.js`, `ProjectSubmissionModel.js`, `CodeReviewModel.js`, `FinalEvaluationModel.js`, `CareerSupportModel.js`, `AuditLogModel.js` — all registered in `models/index.js`.

> **`ClassSessionModel.js`, not `SessionModel.js`.** The existing `sessions` collection belongs to `connect-mongo`. Naming the lifecycle collection `sessions` would collide with it.

### 9.3 New controllers and routes — 12 each

`cohorts`, `enrollments`, `applications`, `assessments`, `classSessions`, `assignments`, `submissions`, `projects`, `codeReviews`, `finalEvaluations`, `careerSupport`, `analytics`.

Each needs registering in **three** places: `controllers/index.js`, `routes/index.js`, and `index.js` (`app.use`).

### 9.4 New middleware — 4 files

| File                    | Purpose                                                         |
| ----------------------- | --------------------------------------------------------------- |
| `cohortMember.js`       | Cohort-scoped authorisation; resolves cohort from any nested ID |
| `enrollmentOwner.js`    | Student ownership; returns **404** not 403 (anti-enumeration)   |
| `validateTransition.js` | Rejects illegal stage changes before the service                |
| `auditContext.js`       | Attaches `{ ip, userAgent, actor }` for `auditService`          |

### 9.5 Target tree

```
apiNodeJS/
├── index.js
├── seeder.js
├── config/  db/
├── models/          # 4 existing + 15 new
├── controllers/     # 5 existing + 12 new — thin
├── services/        # NEW — lifecycle rules live here
├── routes/          # 5 existing + 12 new
├── middleware/      # 7 existing + 4 new
├── utils/
│   ├── validators/  # + lifecycle schemas
│   └── csrf/
├── tests/           # consolidated — see §6.2
├── _data/           # + lifecycle fixtures
└── docs/
```

### 9.6 Additive only

No existing directory is restructured and no existing file is moved. The only mutations to existing code are the seven listed in [SYSTEM_DESIGN.md §14.2](./SYSTEM_DESIGN.md) — role enum, the one-bootcamp-per-publisher rule, and three barrel registrations.

---

## 10. Proposed conventions **[PROPOSED]**

### 10.1 Keep

| Convention                              | Example                                                           |
| --------------------------------------- | ----------------------------------------------------------------- |
| File naming                             | `BootcampModel.js`, `bootcampsController.js`, `bootcampsRoute.js` |
| One barrel per layer                    | `models/index.js`                                                 |
| `asyncHandler` on every controller      | No `try/catch` in handlers                                        |
| `next(new ErrorResponse(...))`          | Central error handling                                            |
| Zod 4 validator per resource and action | `utils/validators/`                                               |
| Route middleware order                  | params → auth → role → body → controller                          |
| Server-derived ownership fields         | `req.body.user = req.user.id`                                     |

### 10.2 Change

| Current                                   | Proposed                                    | Why                                              |
| ----------------------------------------- | ------------------------------------------- | ------------------------------------------------ |
| `controllers/index.js` spread             | **Done** — explicit named exports (31)      | Collision risk eliminated                        |
| `middleware/index.js` spread of `auth`    | **Done** — explicit named exports           | Same                                             |
| Flat `tests/` with overlapping lean tests | Consolidate to behavioural tests            | Optional maintenance cleanup                     |
| Business rules inline in controllers      | `services/`                                 | §9.1 **[PROPOSED]**                              |
| `utils/csrf/verify_csrf.test.js`          | Optional move to `tests/`                   | Included in `vitest.config.mjs` today            |
| Global test setup                         | **Done** — `tests/globalSetup.mjs` (Vitest) | Uses `MONGO_URI_TEST` or `mongodb-memory-server` |

### 10.3 Naming for new files

Follow existing patterns: `<Singular>Model.js`, `<plural>Controller.js`, `<plural>Route.js`, `<name>Validator.js`, `<name>Service.js`, `<name>.test.js`.

---

## 11. Structural issues status

**Resolved:** `requestLogger.js` is now wired in `index.js` (with double-fire fix and header redaction); `controllers/index.js` and `middleware/index.js` now use explicit named exports; `public/uploads` is auto-created recursively; `.env.example` is scrubbed; `config/config.json` is confirmed actively used by `forgotPassword` (bare hostname); dead commented code and `xss-clean` were removed from `index.js`; `package.json` `license` is aligned to `"MIT"`; `babel.config.json` and `jest.config.js` were removed; `.gitignore` leading space on `public` was fixed; and all `80/80` Vitest tests pass.

**Remaining low-priority cleanup items:** `backup/` (unreferenced), two legacy generators in `_data/`, empty `test/`/`.cursor/`/`.qodo/`, `app.log`/`demo.js`/`CMD.txt`, optional consolidation of overlapping lean-chaining test files in `tests/`, optional move of `utils/csrf/verify_csrf.test.js` into `tests/`, and adding a `description` field to `package.json`.

---

**Document version**: 3.0
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
**Supersedes**: v2.0 (2026-12-20)
