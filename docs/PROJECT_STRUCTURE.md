# Project Structure

| Field | Value |
| --- | --- |
| System | bootcamp-api (`apiNodeJS`) |
| Document version | 2.0 |
| Status | Sections 1–8 current state · Sections 9–10 proposed, not yet built |
| Owner | SOURAV ROY |
| Last updated | 2026-12-20 |
| Module system | CommonJS (`type` unset) |
| Companion docs | [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) · [PROJECT_FLOW.md](./PROJECT_FLOW.md) · [API_REFERENCE.md](./API_REFERENCE.md) · [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) · [DEPENDENCIES.md](./DEPENDENCIES.md) |

> **How to read this.** Sections 1–8 describe the repository **as it exists**, with every path, line count, and import verified. Sections 9–10 are **[PROPOSED]** lifecycle additions. Section 11 lists structural problems found while mapping the tree — including dead code, an unused logger, and 26 near-duplicate test files.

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

| Area | Files | Lines |
| --- | --- | --- |
| `tests/` | 76 | 6,592 |
| `controllers/` | 6 | 1,007 |
| `models/` | 5 | 456 |
| `index.js` | 1 | 435 |
| `routes/` | 6 | 407 |
| `utils/` (incl. subdirs) | 14 | 401 |
| `middleware/` | 8 | 392 |
| `seeder.js` | 1 | 139 |
| `_data/` | 6 | 129 |
| `scripts/` | 1 | 36 |
| `db/` | 2 | 29 |
| **Application total** | **~50** | **~3,400** |

Tests outweigh application code roughly 2:1 — but see §6.2 before reading that as quality.

### 1.2 Top-level tree

```
apiNodeJS/
├── index.js                  # App wiring, middleware, router mounting, server start
├── seeder.js                 # Data import / destroy
├── package.json              # main: index.js, CommonJS
├── package-lock.json
├── jest.config.js
├── babel.config.json
├── vercel.json
├── .prettierrc  .prettierignore
├── .env  .env.example        # Both untracked
├── .gitignore
├── README.md  LICENSE        # MIT
├── app.log                   # 124 KB, gitignored
├── CMD.txt                   # Ad-hoc command scratchpad
├── demo.js                   # Standalone HTTP demo — not part of the app
│
├── config/                   # 1 file
├── controllers/              # 6 files
├── db/                       # 2 files
├── docs/                     # 10 files
├── middleware/               # 8 files
├── models/                   # 5 files
├── routes/                   # 6 files
├── scripts/                  # 1 file
├── tests/                    # 76 files
├── utils/                    # 14 files
│   ├── csrf/
│   └── validators/
├── _data/                    # 6 files — seed fixtures
├── backup/                   # 2 files — not referenced anywhere
├── test/                     # Empty directory
│
├── .cursor/  .jules/  .qodo/ .puku-cli/   # Tooling
├── .idea/                    # JetBrains — gitignored
└── node_modules/
```

### 1.3 The `public/` directory does not exist

Two things depend on it:

| Consumer | Expects |
| --- | --- |
| `index.js:185` | `express.static(path.join(__dirname, "public"))` |
| `controllers/bootcampsController.js:275` | `FILE_UPLOAD_PATH` → `./public/uploads` |

**Nothing creates either directory.** A photo upload to a fresh checkout fails with `ENOENT` → `500 "Problem With File Upload"`. Express `static` on a missing directory is harmless (404s), but uploads genuinely break.

`.gitignore` line 71 ignores `public` (leading space, so it is an active rule) — meaning the directory is intentionally untracked. It must be created at deploy time or by an `ensureDir` call that does not currently exist.

---

## 2. Root files

### 2.1 Application entry

| File | Lines | Purpose |
| --- | --- | --- |
| `index.js` | 435 | The whole application wiring: middleware stack, router mounting, Swagger, error handler, `app.listen`. Also exports `app` for Supertest |
| `seeder.js` | 139 | `node seeder.js -i` / `-d`, with `--test` / `NODE_ENV=test` switching to `MONGO_URI_TEST` and stubbing the geocoder |

`index.js` guards the listener so importing it in tests does not bind a port:

```js
if (require.main === module) {
  const server = app.listen(PORT, () => { /* ... */ });
}
```

`PORT` falls back to `5000`, but `.env` sets `4444`.

### 2.2 `index.js` structure

| Lines | Section |
| --- | --- |
| 1–~30 | Imports — env, Express, security packages, local modules |
| ~30–180 | Global middleware in fixed order |
| 185 | Static folder |
| 188 | `GET /` home route |
| ~200 | Router mounting (`/api/v1/*`) |
| ~205 | Swagger UI at `/docs` |
| 207 | `const PORT = process.env.PORT \|\| 5000` |
| 210 | `app.listen` (guarded) |
| ~330–435 | **Commented-out code** — an older static config and a duplicate server-start block |

The file has ~105 lines of commented-out code at the bottom. See §11.4.

### 2.3 Configuration files

| File | Contents | Notes |
| --- | --- | --- |
| `package.json` | `main: index.js`, `type` unset (CommonJS), `license: ISC` | No `description` field |
| `jest.config.js` | `testEnvironment: "node"`, `verbose: true`, `forceExit: true` | `setupFilesAfterEach` commented out — **no global setup file** |
| `babel.config.json` | `@babel/preset-env`, target `node: "22"`, `module-resolver` plugin with `root: ["./**/.js"]` | The `root` glob is unusual — see §5.3 |
| `vercel.json` | `builds: [{ src: "./index.js", use: "@vercel/node" }]`, catch-all route to `/` | **No Node runtime pinned** — inherits the platform default |
| `.prettierrc` | `{}` | All defaults |
| `.prettierignore` | 15 entries incl. `**/swagger.json`, `_data/**.json`, `CMD.txt` | `.env.example` listed **without a trailing newline** — may be ignored by Prettier |
| `.gitignore` | Standard Node ignore list | Ignores `.env`, `.env.test`, `public`, `*.log`, `.idea/` |

**Licence mismatch:** `LICENSE` is MIT, `package.json` declares ISC. Pick one.

### 2.4 Untracked files

| File | Status |
| --- | --- |
| `.env` | Untracked (correct — gitignored) |
| `.env.example` | **Untracked and NOT gitignored** — sits in `git status` as `??` |

`.env.example` contains a **real LocationIQ API key** and plausible secrets. It is not committed, so it is not leaked yet — but it is one `git add .` away from being. Either gitignore it or scrub the values before committing.

### 2.5 Files that should not be in the repo

| File | Size | Issue |
| --- | --- | --- |
| `app.log` | 124 KB | Gitignored by `*.log`, but present on disk |
| `CMD.txt` | — | Ad-hoc command scratchpad, not documentation |
| `demo.js` | — | Standalone `http.createServer` todo demo — unrelated to the API |
| `backup/` | 2 files | `pinoLogger.js` + a 34 KB `swagger.json` — **not imported anywhere** |

None of these are referenced by the application.

---

## 3. Application source

### 3.1 `models/` — 5 files, 456 lines

Mongoose schemas. Registered in `models/index.js`.

| File | Collection | Exports |
| --- | --- | --- |
| `BootcampModel.js` | `bootcamps` | `Bootcamp` — slug + geocode `pre("save")`, course cascade, `courses` virtual |
| `CourseModel.js` | `courses` | `Course` — `getAverageCost` static, recalculation hooks |
| `ReviewModel.js` | `reviews` | `Review` — `getAverageRating` static, compound unique index |
| `UserModel.js` | `users` | `User` — bcrypt hook, JWT / reset-token methods |
| `index.js` | — | Barrel: `{ Bootcamp, Course, Review, User }` |

**Naming convention:** `<Singular>Model.js`. Follow it for new models.

Schema details: [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md).

### 3.2 `controllers/` — 6 files, 1,007 lines

Request handlers. All wrapped in `asyncHandler`, so none contains `try/catch`.

| File | Handles | Notable |
| --- | --- | --- |
| `authController.js` | register, login, logout, `getMe`, forgot/reset password, update details/password, CSRF token | Largest surface — 8 endpoints |
| `bootcampsController.js` | Bootcamp CRUD, photo upload, radius search | Includes the one-bootcamp-per-publisher guard |
| `coursesController.js` | Course CRUD scoped to a bootcamp | Ownership via parent bootcamp |
| `reviewsController.js` | Review CRUD | One review per user per bootcamp |
| `usersController.js` | Admin user management | Self-demotion / self-delete guards |
| `index.js` | — | Barrel via **object spread** — flat namespace |

### 3.3 `routes/` — 6 files, 407 lines

Route definitions and middleware composition.

| File | Mounted at | Also mounted at |
| --- | --- | --- |
| `bootcampsRoute.js` | `/api/v1/bootcamps` | — |
| `coursesRoute.js` | `/api/v1/courses` | `/api/v1/bootcamps/:bootcampId/courses` |
| `reviewsRoute.js` | `/api/v1/reviews` | `/api/v1/bootcamps/:bootcampId/reviews` |
| `authRoute.js` | `/api/v1/auth` | — |
| `usersRoute.js` | `/api/v1/users` | — |
| `index.js` | — | Barrel |

`coursesRoute` and `reviewsRoute` use `express.Router({ mergeParams: true })` so `:bootcampId` reaches the controller when nested.

**Naming convention:** `<plural>Route.js`.

### 3.4 `middleware/` — 8 files, 392 lines

| File | Exports | Used by `index.js`? |
| --- | --- | --- |
| `auth.js` | `protect`, `authorize` | Yes |
| `advancedResults.js` | `advancedResults(model, populate)` | Yes |
| `validate.js` | `validate(schema, property)` | Yes |
| `error.js` | `errorHandler` | Yes |
| `async.js` | `asyncHandler` | Yes |
| `logger.js` | `logger` | Yes |
| `requestLogger.js` | `requestLogger` | **No — dead code** |
| `index.js` | Barrel | Yes |

`requestLogger.js` is a complete structured JSON logger — request ID, duration, status-based log levels, sensitive-field redaction — and **nothing imports it**. `index.js` uses the simple `logger` instead. See §11.1.

### 3.5 `utils/` — 14 files, 401 lines

```
utils/
├── index.js                  # Barrel: ErrorResponse, geocoder, sendMail
├── ErrorResponse.js          # ErrorResponse(message, statusCode, errors, source)
├── geocoder.js               # node-geocoder wrapper (LocationIQ by default)
├── sendMail.js               # Nodemailer transport
├── validators/
│   ├── index.js              # Barrel: 6 validator namespaces
│   ├── commonValidator.js    # idSchema (24-hex), querySchema (.unknown(true))
│   ├── authValidator.js
│   ├── bootcampValidator.js
│   ├── courseValidator.js
│   ├── reviewValidator.js
│   └── userValidator.js
└── csrf/
    ├── reproduce_csrf.js
    ├── verify_csrf.test.js   # A test file inside utils/
    └── verify_manual.js
```

**`utils/csrf/verify_csrf.test.js` is a Jest test living outside `tests/`.** Jest's default `testMatch` scans the whole tree, so it does run — but it is undiscoverable and inconsistent with the other 76 tests.

### 3.6 `db/` — 2 files, 29 lines

| File | Purpose |
| --- | --- |
| `db.js` | `connectDB()` — sets `strictQuery: false`, `strictPopulate: false`, connects to `MONGO_URI` or `MONGO_URI_TEST`, `process.exit(1)` on failure, **skips entirely when `NODE_ENV === "test"`** |
| `index.js` | Re-exports `connectDB` |

`config/config.json` contains only `{ "hostname": "https://bootcamps.vercel.app" }`. It is not imported by any application file — verified by grep. Dead configuration.

---

## 4. Barrel exports

Every layer re-exports through an `index.js`. **A new module is invisible until registered in the right barrel.**

```mermaid
flowchart LR
    M[models/*.js] --> MI[models/index.js<br/>named exports]
    MI --> C[controllers/*.js]
    C --> CI[controllers/index.js<br/>SPREAD]
    CI --> R[routes/*.js]
    R --> RI[routes/index.js<br/>named]
    RI --> I[index.js<br/>app.use]
    MW[middleware/*.js] --> MWI[middleware/index.js<br/>SPREAD auth]
    V[utils/validators/*.js] --> VI[validators/index.js<br/>namespaced]
    U[utils/*.js] --> UI[utils/index.js<br/>named]
```

### 4.1 Two barrel styles — one of them is risky

| Barrel | Style | Collision risk |
| --- | --- | --- |
| `models/index.js` | Named: `{ Bootcamp, Course, ... }` | Explicit — safe |
| `utils/index.js` | Named | Explicit — safe |
| `utils/validators/index.js` | Namespaced: `{ authValidator, ... }` | Explicit — safe |
| `routes/index.js` | Named | Explicit — safe |
| **`controllers/index.js`** | **Spread: `...authController, ...bootcampsController, ...`** | **Silent overwrite** |
| **`middleware/index.js`** | **Spread: `...auth`** | **Silent overwrite** |

`controllers/index.js` flattens every controller export into one namespace. Two controllers exporting the same function name would **silently overwrite** — the later spread wins, with no error. `getBootcamp` and `getCourse` are distinct today, so nothing is broken, but the lifecycle adds 12 controllers. See §11.2.

### 4.2 Actual import paths in use

Verified by grep — the barrels are used inconsistently:

| Import | Used by |
| --- | --- |
| `require("../utils")` | All 5 controllers + 8 test files |
| `require("../utils/validators")` | All 5 route files |
| `require("../models")` | Controllers and tests |
| `require("../middleware")` | Route files |
| `require("./db")` | `index.js` |

Barrels are the norm, which is good — but `utils/csrf/*` and `middleware/requestLogger.js` bypass them entirely.

---

## 5. Configuration

### 5.1 Environment variables

Loaded by `dotenv` at the top of `index.js`, and separately in `seeder.js` and `scripts/test_geocoder.js`.

| Variable | Default in `.env` | Required in prod |
| --- | --- | --- |
| `NODE_ENV` | `development` | — |
| `PORT` | `4444` (code fallback `5000`) | — |
| `MONGO_URI` | `mongodb://localhost:27017/bnodeapi` | **Yes** |
| `MONGO_URI_TEST` | `mongodb://localhost:27017/bnodeapi_test` | — |
| `GEOCODER_PROVIDER` | `locationiq` | — |
| `GEOCODER_API_KEY` | *(real key present)* | — |
| `FILE_UPLOAD_PATH` | `./public/uploads` | — |
| `MAX_FILE_UPLOAD` | `1000000` | — |
| `JWT_SECRET` | *(value present)* | **Yes** |
| `JWT_EXPIRE` | `30d` | — |
| `JWT_COOKIE_EXPIRE` | `30` (days) | — |
| `SESSION_SECRET` | *(value present)* | **Yes** |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_EMAIL` / `SMTP_PASSWORD` | Mailtrap | — |
| `FROM_EMAIL` / `FROM_NAME` | — | — |

Production hard-fails without `SESSION_SECRET`, `JWT_SECRET`, and `MONGO_URI`. Dev and test get safe fallbacks.

### 5.2 `.env.example` is untracked and holds a real key

`.env.example` exists on disk, is **not tracked by git**, and is **not gitignored** — it shows as `??` in `git status`. It contains a real LocationIQ key (`pk.44f1fda6...`) and plausible JWT/session secrets.

Because it is untracked, nothing is leaked yet. But `git add .` would commit it. Scrub the values and commit it as a template, or gitignore it.

### 5.3 `babel.config.json` — the `module-resolver` root is unusual

```json
{ "plugins": [["module-resolver", { "root": ["./**/.js"] }]] }
```

`root` expects **directory** paths; `["./**/.js"]` is a glob matching files. It resolves to essentially nothing, so the plugin is effectively inert. The project uses relative `require()` paths throughout, so nothing depends on it — but it is misleading configuration that suggests an alias system that does not exist.

### 5.4 Port and host

`.env` sets `PORT=4444`; `index.js` falls back to `5000` if unset. `config/config.json` holds `hostname` but is never read.

---

## 6. Tests

### 6.1 Layout

76 files in `tests/`, 6,592 lines, plus 1 in `utils/csrf/`. Jest + Supertest, `npm test` runs `jest --detectOpenHandles`.

`jest.config.js` has `setupFilesAfterEach` commented out — **there is no global setup file**, so each suite manages its own connection and fixtures.

### 6.2 The suite is heavily duplicated

**26 of 76 files (34%) are near-duplicate "lean / optimize" tests** covering the same behaviour with slightly different names:

```
pre_update_authorization_lean.test.js
pre_update_authorization_optimization.test.js
pre_update_authorization_optimize.test.js
pre_update_lean_select_optimization.test.js
preupdate_authorization_lean.test.js
preupdate_authorization_optimize.test.js
preupdate_ownership_select_lean.test.js
```

All seven assert that `.select("user").lean()` is chained onto `findById` in the update controllers. Two verified side by side — different mocking strategies, identical intent. `pre_update_authorization_lean` mocks `../models`; `preupdate_authorization_lean` mocks `../middleware` instead.

There are also two spellings of the same concept (`pre_update_*` and `preupdate_*`), and both `bootcamps_radius_security` and `bootcamp_radius_security` exist.

**Why it matters:** these tests assert on **implementation** (which query methods are chained), not behaviour. They break on any refactor that preserves correctness — which is exactly what the lifecycle's service layer will do. Consolidating to one behavioural test per concern would cut ~26 files and remove a large maintenance tax.

### 6.3 Current suite state

| | Suites | Tests |
| --- | --- | --- |
| Passing | 57 | 177 |
| Failing | 19 | 40 |
| **Total** | **76** | **217** |

The 19 failures are **pre-existing and unrelated to dependency versions** — verified by running the identical suite against pinned original dependencies and against all-latest. See [DEPENDENCIES.md §7.6](./DEPENDENCIES.md).

### 6.4 Naming

Test files use snake_case with a `.test.js` suffix. The naming is descriptive but inconsistent (`pre_update_*` vs `preupdate_*`). No directory nesting — everything is flat in `tests/`.

---

## 7. Data and scripts

### 7.1 `_data/` — 6 files, 129 lines

| File | Purpose |
| --- | --- |
| `users.json` | Seed users |
| `bootcamps.json` | Seed bootcamps |
| `courses.json` | Seed courses |
| `reviews.json` | Seed reviews |
| `bootcamp.js` | Faker generator — 1,000 bootcamps in batches of 100. **Hardcoded URI** |
| `seed.js` | Faker generator for users — `uri = "String"` (**placeholder, cannot run**) |

The two `.js` generators are **not referenced by `seeder.js`**, which reads only the four JSON files. `seed.js` has `uri: "String"` as a literal placeholder and uses removed Mongoose options (`useNewUrlParser`, `useCreateIndex`, `useFindAndModify`, `useUnifiedTopology`) — it would throw if run.

`bootcamp.js` hardcodes `mongodb://127.0.0.1:27017/bnodeapi`, bypassing `MONGO_URI`.

### 7.2 `scripts/` — 1 file

`test_geocoder.js` — loads `.env` relative to `__dirname`, then calls `geocoder.geocode()` and prints the result. A manual diagnostic, not wired into `package.json`.

### 7.3 `backup/` — 2 files, unreferenced

| File | Size | Status |
| --- | --- | --- |
| `pinoLogger.js` | 1.3 KB | Pino + pino-http logger — **`pino` is not in `package.json`** |
| `swagger.json` | 34 KB | Older copy of the spec |

Neither is imported anywhere. `pinoLogger.js` cannot even run — its dependencies are not installed. The directory is a graveyard; delete it or move the logger into `middleware/` if Pino is adopted.

---

## 8. Tooling directories

| Directory | Tracked | Contents |
| --- | --- | --- |
| `.idea/` | No (gitignored) | JetBrains project files, data-source config |
| `.jules/` | Yes | `bolt.md`, `sentinel.md` — dated engineering learnings (performance, security findings) |
| `.cursor/` | Yes | Empty |
| `.qodo/` | Yes | Empty |
| `.puku-cli/` | Yes | `settings.local.json` |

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

| File | Purpose |
| --- | --- |
| `cohortMember.js` | Cohort-scoped authorisation; resolves cohort from any nested ID |
| `enrollmentOwner.js` | Student ownership; returns **404** not 403 (anti-enumeration) |
| `validateTransition.js` | Rejects illegal stage changes before the service |
| `auditContext.js` | Attaches `{ ip, userAgent, actor }` for `auditService` |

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

| Convention | Example |
| --- | --- |
| File naming | `BootcampModel.js`, `bootcampsController.js`, `bootcampsRoute.js` |
| One barrel per layer | `models/index.js` |
| `asyncHandler` on every controller | No `try/catch` in handlers |
| `next(new ErrorResponse(...))` | Central error handling |
| Joi validator per resource and action | `utils/validators/` |
| Route middleware order | params → auth → role → body → controller |
| Server-derived ownership fields | `req.body.user = req.user.id` |

### 10.2 Change

| Current | Proposed | Why |
| --- | --- | --- |
| `controllers/index.js` spread | Named exports per controller | Silent collision risk with 17 controllers |
| `middleware/index.js` spread of `auth` | Named | Same |
| Flat `tests/` with 26 duplicates | Consolidate to behavioural tests | §6.2 |
| Business rules inline in controllers | `services/` | §9.1 |
| `utils/csrf/verify_csrf.test.js` | Move to `tests/` | Discoverability |
| No global Jest setup | Add `tests/setup.js` | Shared connection and fixtures |

### 10.3 Naming for new files

Follow existing patterns: `<Singular>Model.js`, `<plural>Controller.js`, `<plural>Route.js`, `<name>Validator.js`, `<name>Service.js`, `<name>.test.js`.

---

## 11. Structural issues found

Ordered by impact.

### 11.1 `middleware/requestLogger.js` is dead code — **medium**

A complete structured JSON logger — request ID, duration, status-based levels, sensitive-field redaction — that **nothing imports**. `index.js` uses the trivial `logger` instead.

It is strictly better than what is wired in. Either adopt it or delete it. Leaving it invites a future contributor to assume request logging is structured when it is not.

### 11.2 Spread barrels silently collide — **medium**

`controllers/index.js` flattens all controller exports into one namespace via object spread. Two controllers exporting the same name overwrite each other with no warning. Safe today (5 controllers, distinct names); risky at 17.

### 11.3 26 near-duplicate test files — **medium**

34% of the test suite asserts the same implementation detail (`.select().lean()` chaining) across seven differently-named files. They break on any refactor that preserves correctness. See §6.2.

### 11.4 `public/` is never created — **medium**

`FILE_UPLOAD_PATH=./public/uploads` and `express.static("public")` both assume a directory that does not exist and that nothing creates. Photo upload fails with `ENOENT` → `500` on a fresh checkout. See §1.3.

### 11.5 `.env.example` holds a real API key and is untracked — **medium**

Not committed, so not leaked — but one `git add .` away. Contains a real LocationIQ key and plausible secrets. See §5.2.

### 11.6 `backup/` is unreferenced and partly unrunnable — **low**

`pinoLogger.js` imports `pino` and `pino-http`, which are **not in `package.json`**. Neither file is imported. Delete the directory.

### 11.7 `config/config.json` is dead configuration — **low**

Contains `{ "hostname": ... }`; no application file imports it.

### 11.8 Two broken generators in `_data/` — **low**

`seed.js` has `uri: "String"` as a literal placeholder and uses four Mongoose options removed in v6+. `bootcamp.js` hardcodes a URI. Neither is wired into `seeder.js`.

### 11.9 ~105 lines of commented-out code in `index.js` — **low**

Lines ~330–435: an older static-file config and a duplicate server-start block. Dead weight in the most-read file in the repo.

### 11.10 Empty and stray directories — **low**

`test/` (singular) is empty; `.cursor/` and `.qodo/` are empty; `app.log` is 124 KB on disk; `demo.js` and `CMD.txt` are unrelated to the API.

### 11.11 Licence mismatch — **low**

`LICENSE` is MIT; `package.json` declares ISC.

### 11.12 No `description` in `package.json` — **low**

`npm view` and any registry listing show nothing.

---

## 12. Verification performed

Every path, count, and import claim was verified against the repository.

| Check | Result |
| --- | --- |
| Root file listing | 34 entries incl. dotfiles |
| Directory tree | 23 directories excluding `node_modules`/`.git` |
| File counts per directory | Verified — matches §1.1 |
| Line counts per directory | Verified via `wc -l` |
| All 6 barrel files read | Confirmed 2 use spread, 4 use named exports |
| `requestLogger` imports | **Zero** outside its own file |
| `backup/` references | **Zero** |
| `config/config.json` imports | **Zero** |
| `utils/index.js` usage | 5 controllers + 8 test files |
| `validators/index.js` usage | All 5 route files |
| `public/` existence | **Does not exist** |
| `.env` / `.env.example` tracked | **Neither** — both untracked |
| `.env.example` secrets | Real LocationIQ key present |
| `pino` in `package.json` | **Absent** — `backup/pinoLogger.js` cannot run |
| `_data/seed.js` URI | Literal `"String"` placeholder |
| Near-duplicate test count | 26 of 76 (34%) |
| `pre_update_authorization_lean` vs `preupdate_authorization_lean` | Same intent, different mocking strategy |
| Test suite state | 57 pass / 19 fail — pre-existing, version-independent |
| Live endpoints | `/api/v1/bootcamps` 200, `/api/v1/auth/csrf-token` 200, `/docs` 301 |
| `PORT` resolution | `.env` 4444, code fallback 5000 |

**Not verified:** production directory layout (only the local checkout was mapped), and whether `public/` is created by the Vercel build step.

---

**Document version**: 2.0
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
**Supersedes**: v1 (undated)
