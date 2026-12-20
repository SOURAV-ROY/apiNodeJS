# System Design Document

| Field            | Value                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| System           | bootcamp-api (`apiNodeJS`)                                                                                 |
| Document version | 3.0                                                                                                        |
| Status           | Sections 1–5, 8–10, 12.1, 15.1 reflect implemented production codebase · lifecycle sections **[PROPOSED]** |
| Owner            | SOURAV ROY                                                                                                 |
| Last updated     | 2026-12-20                                                                                                 |
| Base API         | `/api/v1`                                                                                                  |
| Companion docs   | [PRODUCT_OVERVIEW.md](./PRODUCT_OVERVIEW.md) · [PRD_BOOTCAMP_LIFECYCLE.md](./PRD_BOOTCAMP_LIFECYCLE.md)    |

> **Reading this document.** Sections 1–5 and 8–10 describe the system **as it exists today**, verified against the code. Sections 6, 7, and 11–14 describe the **proposed lifecycle architecture**. Anything marked **[PROPOSED]** is not yet implemented. Anything marked **[CONFLICT]** is an existing constraint that must change.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Architecture](#2-architecture)
3. [Technology Stack](#3-technology-stack)
4. [System Components](#4-system-components)
5. [Data Models — Current](#5-data-models--current)
6. [Lifecycle Engine Design](#6-lifecycle-engine-design) **[PROPOSED]**
7. [Data Models — Lifecycle](#7-data-models--lifecycle) **[PROPOSED]**
8. [API Design](#8-api-design)
9. [Security Architecture](#9-security-architecture)
10. [Request Flow & Middleware Pipeline](#10-request-flow--middleware-pipeline)
11. [Data Management & Seeding](#11-data-management--seeding)
12. [Deployment Architecture](#12-deployment-architecture)
13. [Performance & Scalability](#13-performance--scalability)
14. [Migration & Rollout](#14-migration--rollout)
15. [Testing Strategy](#15-testing-strategy)
16. [Risks & Open Questions](#16-risks--open-questions)

---

## 1. System Overview

### 1.1 What exists today

A RESTful API for a **bootcamp directory**. Publishers list schools, attach courses, users leave public reviews. Built on Express 5 + Mongoose 9 with `jose` HS256 JWT auth, RBAC (`403`), Zod 4 validation, geospatial search, SVG-rejecting bounded file upload, structured `requestLogger`, `/health`, JSON `404`, and Swagger docs.

Current capabilities:

- Bootcamp CRUD with geocoded location and radius search
- Course CRUD scoped to a bootcamp
- Public reviews with one-review-per-user-per-bootcamp
- JWT auth (Bearer + cookie), password reset via email
- Role-based access control (`user`, `publisher`, `admin`)
- Advanced querying: filter, select, sort, paginate
- Photo upload to local filesystem
- Centralised error handling, structured JSON error logs

### 1.2 What is being added

A **lifecycle engine** that models a student progressing through a bootcamp — application → assessment → onboarding → training → assignments → projects → code reviews → final evaluation → career support → graduation.

This is not a feature addition. It introduces:

- **16 new collections** and a new spine entity (`Enrollment`)
- A **state machine** with enforced gates and audited transitions
- A **service layer** (`services/`) — the current codebase has none
- **Transactions** — the current codebase uses none
- **Four new roles** and cohort-scoped authorisation
- An **audit trail** for sensitive mutations

### 1.3 Architectural impact summary

| Concern        | Today                         | After                                                        |
| -------------- | ----------------------------- | ------------------------------------------------------------ |
| Layers         | Routes → Controllers → Models | Routes → Controllers → **Services** → Models                 |
| Business rules | Inline in controllers         | Explicit gate engine in `services/lifecycle/`                |
| Writes         | Single-document               | **Multi-document transactions** for graded/audited mutations |
| Roles          | 3 global                      | 7, with **cohort-scoped** membership                         |
| Audit          | None                          | `AuditLog` on every sensitive mutation                       |
| Collections    | 4                             | 20                                                           |
| Read model     | Direct queries                | Direct queries + aggregation pipelines for analytics         |

---

## 2. Architecture

### 2.1 Current architecture

```mermaid
graph TD
    subgraph ClientLayer [Client Layer]
        C1[Web App]
        C2[Mobile App]
        C3[Postman / Swagger UI]
    end

    subgraph AppLayer [Application Layer]
        subgraph Express [Express.js Server]
            MW[Middleware Pipeline]
            RH[Routes]
            CL[Controllers]

            MW --> RH
            RH --> CL
        end

        subgraph BusinessLogic [Inline Business Logic]
            Auth[protect / authorize]
            Val[Zod 4 validate]
            Geo[Geocoder]
            File[File Upload]
            Mail[Nodemailer]

            CL --> Auth
            CL --> Val
            CL --> Geo
            CL --> File
            CL --> Mail
        end
    end

    subgraph DataLayer [Data Layer]
        DB[(MongoDB)]
        Coll1(Users)
        Coll2(Bootcamps)
        Coll3(Courses)
        Coll4(Reviews)

        DB --- Coll1
        DB --- Coll2
        DB --- Coll3
        DB --- Coll4
    end

    subgraph ExternalServices [External Services]
        ExtGeo[Geocoding API]
        ExtMail[SMTP]
        ExtFile[Local Filesystem]
        ExtSess[(Mongo Session Store)]
    end

    ClientLayer -->|HTTP/HTTPS| AppLayer
    BusinessLogic --> DataLayer
    Geo -.-> ExtGeo
    Mail -.-> ExtMail
    File -.-> ExtFile
```

**Pattern:** layered MVC. Business logic lives in controllers; models own schema validation and hooks. There is no service layer, so cross-entity rules are duplicated wherever they are needed.

### 2.2 Target architecture **[PROPOSED]**

```mermaid
graph TD
    subgraph ClientLayer [Client Layer]
        C1[Student App]
        C2[Instructor Console]
        C3[Admin Dashboard]
    end

    subgraph AppLayer [Application Layer]
        MW[Middleware Pipeline]
        RH[Routes]
        CL[Controllers — thin]

        MW --> RH
        RH --> CL

        subgraph ServiceLayer [Service Layer — NEW]
            LS[Lifecycle Service]
            GE[Gate Engine]
            AS[Audit Service]
            NS[Notification Service]
            GS[Grading Service]
            PS[Progress Service]

            CL --> LS
            LS --> GE
            LS --> AS
            LS --> NS
            CL --> GS
            GS --> LS
            CL --> PS
        end

        subgraph DomainLayer [Domain — NEW]
            SM[Stage State Machine]
            POL[Cohort Policy Resolver]

            GE --> SM
            GE --> POL
        end
    end

    subgraph DataLayer [Data Layer]
        DB[(MongoDB Replica Set)]
        Core[Core: Users / Bootcamps / Courses / Reviews]
        Life[Lifecycle: 16 collections]

        DB --- Core
        DB --- Life
    end

    subgraph ExternalServices [External Services]
        ExtMail[SMTP]
        ExtFile[Object Storage — v2]
        ExtSess[(Mongo Session Store)]
    end

    ClientLayer -->|HTTP/HTTPS| AppLayer
    ServiceLayer -->|Transactions| DataLayer
    NS -.->|best-effort, post-commit| ExtMail

    style ServiceLayer fill:#e8f4ea
    style DomainLayer fill:#e8f4ea
```

### 2.3 Why a service layer

The lifecycle has rules that must not be duplicated:

- "Advancing to `projects` requires all required assignments graded and passing" is used by the manual advance endpoint, the auto-advance after grading, the progress calculator, and the cohort funnel report.
- Without a service layer, that rule would be written four times and drift.

**Rule:** controllers stay thin — validate, authorise, delegate, respond. Anything that touches more than one collection, or that enforces a lifecycle rule, belongs in `services/`.

**Guard against over-abstraction:** a service is only justified when it is called from more than one place or owns a transaction boundary. Single-collection CRUD stays in controllers, as today.

### 2.4 Transaction boundaries **[PROPOSED]**

Multi-document writes run inside a MongoDB session. This requires a **replica set** — a standalone `mongod` does not support transactions.

| Operation                | Documents touched                                 | Transactional           |
| ------------------------ | ------------------------------------------------- | ----------------------- |
| Grade submission         | `Submission`, `Enrollment`, `AuditLog`            | Yes                     |
| Stage transition         | `Enrollment`, `AuditLog`                          | Yes                     |
| Accept application       | `Application`, `Enrollment`, `Cohort`, `AuditLog` | Yes                     |
| Publish final evaluation | `FinalEvaluation`, `Enrollment`, `AuditLog`       | Yes                     |
| Bulk attendance upsert   | N × `Attendance`                                  | Yes (single batch)      |
| Create bootcamp          | `Bootcamp`                                        | No                      |
| Create review            | `Review`, `Bootcamp` (rating recalc)              | No — existing behaviour |

> **Deployment prerequisite:** staging and production must run MongoDB as a replica set (Atlas does by default). Local dev must use a single-node replica set (`--replSet rs0` + `rs.initiate()`), or lifecycle tests will fail. See §12.

---

## 3. Technology Stack

### 3.1 Runtime

| Component | Installed version (`package-lock.json`) |
| --------- | --------------------------------------- |
| Node.js   | `>=22.18.0` (`.nvmrc`: `22.18.0`)       |
| Express   | `5.3.0` (`^5.3.0`)                      |
| Mongoose  | `9.13.6` (`mongodb@7.9.1`)              |
| Zod       | `4.6.7` (`^4.6.7`)                      |
| Vitest    | `5.1.2` (`^5.1.2`)                      |
| Supertest | `7.3.2` (`^7.3.2`)                      |

### 3.2 Security dependencies

| Package                                              | Purpose                                                     |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| `helmet` `9.0.0`                                     | Security headers (requires Node `>=22.0.0`)                 |
| `express-rate-limit` `8.7.6`                         | Named `rateLimit`, `trust proxy: 1` (global: 100 / 10 min)  |
| `hpp` `0.2.3`                                        | HTTP parameter pollution                                    |
| `cors` `2.8.6`                                       | Configurable `CORS_ORIGIN` allowlist (`credentials: true`)  |
| `lusca` `1.7.0`                                      | CSRF (enabled when `NODE_ENV !== "development"`)            |
| `express-mongo-sanitize` `2.2.0`                     | In-place NoSQL operator injection defense (Express 5 safe)  |
| `bcryptjs` `3.0.3`                                   | Password hashing                                            |
| `jose` `5.10.0`                                      | Async HS256 JWT (`SignJWT` / `jwtVerify`, pinned algorithm) |
| `express-session` `1.19.0` + `connect-mongo` `6.0.0` | Encrypted MongoDB session store                             |

> `xss-clean` was **removed**. XSS defence relies on JSON-only API responses, `helmet` 9 headers, and rejecting `image/svg+xml` uploads.

### 3.3 Utility dependencies

`dotenv` (`18.0.10`, `quiet: true`), `morgan`, `express-fileupload` (`1.6.0`, bounded `413`), `node-geocoder`, `nodemailer` (`10.6.8`), `slugify` (`1.6.9`), `chalk` (`4.1.2`), `cookie-parser`, `swagger-ui-express`.

Dev: `vitest` (`5.1.2`), `mongodb-memory-server` (`12.1.0`, fallback), `nodemon` (`3.1.14`), `prettier` (`3.10.3`), `supertest` (`7.3.2`), `@faker-js/faker` (`10.6.0`). Jest and Babel were removed.

### 3.4 New dependencies **[PROPOSED]**

| Need                                   | Options                          | Notes                                                           |
| -------------------------------------- | -------------------------------- | --------------------------------------------------------------- |
| Transactions                           | Built into Mongoose 9            | No new package; needs replica set                               |
| Scheduled jobs (reminders, SLA checks) | `node-cron`, or a queue (BullMQ) | Required for due-date reminders and review SLA breach detection |
| Object storage                         | `@aws-sdk/client-s3`             | v2 — local filesystem does not survive serverless deploys       |
| Test transactions                      | `mongodb-memory-server`          | Provides a replica set for integration tests                    |

Do not add a dependency until the phase that needs it (see §14).

---

## 4. System Components

### 4.1 Current layout

```
apiNodeJS/
├── index.js                  # App wiring, env checks, /health, requireDb, routes, JSON 404, graceful shutdown
├── db/db.js                  # Cached Mongoose connection (global.__mongooseConn)
├── config/config.json        # Bare hostname fallback ("bootcamps.vercel.app") — USED by forgotPassword
├── routes/                   # bootcamps, courses, auth, users, reviews, named index barrel
├── controllers/              # matching controllers + explicit named index barrel
├── models/                   # Bootcamp, Course, Review, User + index barrel
├── middleware/               # auth (jose), advancedResults, validate (zod), error, requestLogger, logger, async, named index
├── utils/                    # ErrorResponse, geocoder, sendMail, validators/ (Zod 4), csrf/
├── vitest.config.mjs         # Vitest 5 config
├── .github/workflows/ci.yml  # GitHub Actions CI
└── _data/                    # Seed JSON
```

**Barrel exports:** `models/index.js`, `controllers/index.js`, `middleware/index.js`, `routes/index.js`, `utils/index.js`, and `utils/validators/index.js` all use **explicit named/namespaced exports**.

### 4.2 Component responsibilities

#### Routes (`routes/`)

Declare HTTP method + path, and compose middleware in order: `validate(idSchema, "params")` → `protect` → `authorize(...)` → `validate(bodySchema)` → `advancedResults(Model, populate)` → controller. Sub-resources use `express.Router({ mergeParams: true })`.

#### Controllers (`controllers/`)

Business logic, ownership checks, response shaping. All wrapped in `asyncHandler`. Ownership follows one pattern:

```js
if (doc.user?.toString() !== req.user.id && req.user.role !== "admin") {
  return next(new ErrorResponse("Not authorised to update this resource", 403));
}
```

#### Models (`models/`)

Mongoose schemas, indexes, hooks (password hashing, slug generation, geocoding), virtuals (reverse populate), cascade deletes.

#### Middleware (`middleware/`)

| Module               | Exports                               | Behaviour                                                                                                                         |
| -------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `auth.js`            | `protect`, `authorize`                | `jose` HS256 JWT from header/cookie; `403` role gate                                                                              |
| `validate.js`        | `validate(schema, property = "body")` | Zod 4 `safeParse`, collects `{ path: message }` map into `ErrorResponse(msg, 400, errors, property)` without mutating `req.query` |
| `advancedResults.js` | `advancedResults(model, populate)`    | Sanitises query, transforms only nested operator keys, blocks `+password`, single `.lean()`, `Promise.all`, caps `limit` at 50    |
| `error.js`           | `errorHandler`                        | `CastError` → 404, `11000` → 400, `ValidationError` → 400, bad JSON → 400, `413` → 413; hides `stack` in HTTP response            |
| `async.js`           | `asyncHandler`                        | Returns Promise and forwards async rejections to `next`                                                                           |
| `requestLogger.js`   | `requestLogger`                       | Structured JSON logger with single-emit guard & header/body redaction (**wired in `index.js`**, skips `test`)                     |
| `logger.js`          | `logger`                              | Legacy `chalk` logger (exported, not mounted)                                                                                     |

#### Utilities (`utils/`)

`ErrorResponse(message, statusCode, errors = null, source = null)`, `geocoder`, `sendMail`, `validators/*`.

### 4.3 New components **[PROPOSED]**

```
services/
├── lifecycle/
│   ├── stageMachine.js       # Allowed transitions + stage constants
│   ├── gates.js              # One gate evaluator per transition
│   ├── transitions.js        # Transactional advance/rollback + history
│   └── policies.js           # Cohort settings resolver with defaults
├── gradingService.js         # Score computation, weighted averages
├── progressService.js        # Derived progress %, attendance %
├── auditService.js           # Append-only AuditLog writer
└── notificationService.js    # Post-commit email dispatch
```

#### `stageMachine.js`

Single source of truth for stage order and legal transitions. No controller may hard-code a stage name.

```js
const STAGES = [
  "application",
  "assessment",
  "onboarding",
  "training",
  "assignments",
  "projects",
  "code_reviews",
  "final_evaluation",
  "career_support",
  "graduated",
];

const TRANSITIONS = {
  application: ["assessment", "rejected"],
  assessment: ["onboarding", "rejected"],
  onboarding: ["training"],
  training: ["assignments"],
  assignments: ["projects"],
  projects: ["code_reviews"],
  code_reviews: ["final_evaluation"],
  final_evaluation: ["career_support", "dropped"],
  career_support: ["graduated"],
  graduated: [],
  rejected: [],
  dropped: [],
};
```

#### `gates.js`

One pure function per transition. Pure — takes loaded data, returns `{ ok: boolean, failures: string[] }`. No database access inside a gate; the caller loads what is needed. This makes gates trivially unit-testable and safe to call from both the auto-advance path and the manual-override path.

```js
const gates = {
  assignments_to_projects: ({ enrollment, submissions, policy }) => {
    const failures = [];
    const required = submissions.filter((s) => s.assignment.required);
    const ungraded = required.filter((s) => s.status !== "graded");
    if (ungraded.length)
      failures.push(`${ungraded.length} required assignment(s) ungraded`);

    const avg = weightedAverage(required, policy);
    if (avg < policy.passPercent)
      failures.push(`average ${avg}% below pass mark ${policy.passPercent}%`);

    return { ok: failures.length === 0, failures };
  },
};
```

#### `policies.js`

Resolves `Cohort.settings` with defaults so gates never read `undefined`:

```js
const DEFAULTS = {
  minAttendancePercent: 80,
  passPercent: 60,
  maxSubmissionAttempts: 3,
  allowLateSubmissions: true,
  reviewSlaHours: 48,
};
```

#### `auditService.js`

`record({ actor, action, entityType, entityId, before, after, reason, req })` — append-only, PII-redacted, must participate in the caller's transaction session.

#### `notificationService.js`

Post-commit, best-effort. Never throws into the request path; a failed email logs and continues. Rate-limited per recipient to prevent bombing.

### 4.4 New middleware **[PROPOSED]**

| Middleware               | Purpose                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cohortMember(...roles)` | Verifies `req.user` is listed on the cohort (instructor/mentor/career_coach) or is admin. Loads cohort from `:cohortId`, or resolves it from `:enrollmentId` / `:assignmentId`. |
| `enrollmentOwner`        | Verifies the student owns the enrollment; returns **404** (not 403) on mismatch to prevent ID enumeration                                                                       |
| `auditContext`           | Attaches `req.audit = { ip, userAgent, actor }` for `auditService`                                                                                                              |
| `validateTransition`     | Rejects a manual stage change that is not in `TRANSITIONS` before it reaches the service                                                                                        |

---

## 5. Data Models — Current

### 5.1 ERD

```mermaid
erDiagram
    USER ||--o{ BOOTCAMP : "publishes"
    USER ||--o{ REVIEW : "writes"
    BOOTCAMP ||--o{ COURSE : "contains"
    BOOTCAMP ||--o{ REVIEW : "receives"

    USER {
        ObjectId _id PK
        string name
        string email UK
        string password
        string role "user|publisher|admin"
        string resetPasswordToken
        date resetPasswordExpire
    }

    BOOTCAMP {
        ObjectId _id PK
        string name
        string slug
        string description
        string website
        string phone
        string email
        string address
        object location "GeoJSON Point, 2dsphere"
        array careers
        number averageRating
        number averageCost
        string photo
        boolean housing
        boolean jobAssistance
        boolean jobGuarantee
        boolean acceptGi
        ObjectId user FK
    }

    COURSE {
        ObjectId _id PK
        string title
        string description
        string weeks
        number tuition
        string minimumSkill
        boolean scholarshipsAvailable
        ObjectId bootcamp FK
        ObjectId user FK
    }

    REVIEW {
        ObjectId _id PK
        string title
        string text
        number rating "1-10"
        ObjectId bootcamp FK
        ObjectId user FK
    }
```

### 5.2 Model notes

| Model      | Key behaviours                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`     | `timestamps: true`, RFC email regex, `bcryptjs` 3 hook, `jose` `async getSignedJwtToken()`, `matchPassword()`, `getResetPasswordToken()`; `password` is `select: false`         |
| `Bootcamp` | guarded slug + fail-open geocode pre-save hooks; `slug` index; `photo: "no-photo.jpg"`; `2dsphere` index on `location`; virtual `courses`; cascade delete **courses & reviews** |
| `Course`   | `scholarshipsAvailable` (plural); `bootcamp` ref required; cascade on bootcamp delete                                                                                           |
| `Review`   | unique compound index `(bootcamp, user)`; cascade on bootcamp delete                                                                                                            |

### 5.3 Existing constraints that block the lifecycle **[CONFLICT]**

| #   | Location                                   | Constraint                                                        | Required change                                                                                                                                              |
| --- | ------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1  | `models/UserModel.js:19-23`                | `role` enum is `["user", "publisher", "admin"]`, default `"user"` | Add `student`, `instructor`, `mentor`, `career_coach`. Default for **new** registrations → `student`; existing `user` records unchanged                      |
| C2  | `controllers/bootcampsController.js:55-63` | Non-admin publishers may create exactly **one** bootcamp, ever    | A platform running multiple cohorts across multiple bootcamps cannot work. Relax behind a feature flag, or introduce an `Organization` layer (open question) |
| C3  | `models/index.js`                          | Exports 4 models                                                  | Register all 16 new models                                                                                                                                   |
| C4  | `controllers/index.js`                     | **Explicit named exports (31)**                                   | Register new controllers (collision risk removed)                                                                                                            |
| C5  | `db/db.js`                                 | Plain `mongoose.connect`, no replica-set requirement              | Document and enforce replica set for transaction support                                                                                                     |
| C6  | `seeder.js`                                | Deletes 4 collections concurrently                                | Extend with lifecycle collections in dependency order                                                                                                        |
| C7  | `routes/index.js`                          | Mounts 5 routers                                                  | Mount lifecycle routers                                                                                                                                      |

C1 and C2 are the two that block Phase 0. Everything else is mechanical.

---

## 6. Lifecycle Engine Design **[PROPOSED]**

### 6.1 Stage model

`Enrollment.currentStage` holds one of ten ordered stages. Terminal states live on `Enrollment.status` (`rejected`, `dropped`, `withdrawn`, `graduated`) and are not stages.

```mermaid
stateDiagram-v2
    [*] --> application
    application --> assessment: application accepted
    application --> rejected: rejected / withdrawn
    assessment --> onboarding: assessment passed
    assessment --> rejected: assessment failed
    onboarding --> training: checklist complete + agreement signed
    training --> assignments: attendance >= minimum
    assignments --> projects: required work graded + passing
    projects --> code_reviews: required submissions delivered
    code_reviews --> final_evaluation: no open change requests
    final_evaluation --> career_support: published, not "not_ready"
    final_evaluation --> dropped: not_ready (admin decision)
    career_support --> graduated: resume + portfolio + mock interview
    graduated --> [*]
    rejected --> [*]
    dropped --> [*]
```

### 6.2 Gate table

| Transition                          | Gate                                                                                           | Data required                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------- |
| `application → assessment`          | `Application.status === "accepted"`; cohort has capacity or waitlist policy allows             | `Application`, `Cohort`                |
| `assessment → onboarding`           | ≥ 1 `Assessment` with `status === "passed"` (score ≥ `passThreshold` or recommendation `pass`) | `Assessment[]`, policy                 |
| `onboarding → training`             | All `Onboarding.items` with `required: true` completed; `agreementAcceptedAt` set              | `Onboarding`                           |
| `training → assignments`            | Attendance % ≥ `Cohort.settings.minAttendancePercent`                                          | `Attendance[]`, `Session[]`, policy    |
| `assignments → projects`            | All required assignments graded; weighted average ≥ `passPercent`                              | `Assignment[]`, `Submission[]`, policy |
| `projects → code_reviews`           | All required `ProjectSubmission` in `submitted` or later                                       | `Project[]`, `ProjectSubmission[]`     |
| `code_reviews → final_evaluation`   | No `CodeReview` in `changes_requested`; required approvals met                                 | `CodeReview[]`                         |
| `final_evaluation → career_support` | `FinalEvaluation.status === "published"` and `recommendation !== "not_ready"`                  | `FinalEvaluation`                      |
| `career_support → graduated`        | Resume approved, portfolio published, ≥ 1 completed mock interview                             | `CareerSupport`                        |

Thresholds resolve from `Cohort.settings` via `policies.js`, so different cohorts enforce different standards without code changes.

### 6.3 Transition execution

Every transition — automatic or manual — runs through one function:

```js
// services/lifecycle/transitions.js
async function advanceStage({ enrollment, to, actor, reason, session }) {
  const from = enrollment.currentStage;

  if (!TRANSITIONS[from]?.includes(to)) {
    throw new ErrorResponse(`Illegal transition ${from} → ${to}`, 400);
  }

  const { ok, failures } = await evaluateGate(from, to, enrollment, session);
  if (!ok) throw new ErrorResponse("Stage gate not satisfied", 422, failures);

  enrollment.currentStage = to;
  enrollment.stageHistory.push({
    from,
    to,
    changedBy: actor.id,
    reason,
    changedAt: new Date(),
  });
  if (to === "graduated") enrollment.graduatedAt = new Date();
  await enrollment.save({ session });

  await auditService.record({
    actor,
    action: "enrollment.stage_advanced",
    entityType: "Enrollment",
    entityId: enrollment._id,
    before: { currentStage: from },
    after: { currentStage: to },
    reason,
    session,
  });
}
```

**Invariants:**

1. A transition is never written without its `stageHistory` entry and its `AuditLog` entry — they share a transaction.
2. Gates are evaluated inside the transaction, so a concurrent write cannot slip a student through.
3. Manual advance requires `role === "admin"` and a non-empty `reason`.
4. `admin` may force-advance past a failing gate only via an explicit override flag, which is recorded in the audit entry.
5. Rollback is a forward transition to a previous stage, audited identically — history is never rewritten.

### 6.4 Auto-advance triggers

A transition fires automatically when the event that satisfies its gate commits:

| Event                                          | May trigger                                         |
| ---------------------------------------------- | --------------------------------------------------- |
| Application decision → `accepted`              | `application → assessment` (+ creates `Enrollment`) |
| Assessment result → `passed`                   | `assessment → onboarding`                           |
| Onboarding item completed / agreement accepted | `onboarding → training`                             |
| Attendance marked (bulk)                       | `training → assignments`                            |
| Submission graded                              | `assignments → projects`                            |
| Project submission submitted                   | `projects → code_reviews`                           |
| Code review → `approved`                       | `code_reviews → final_evaluation`                   |
| Final evaluation published                     | `final_evaluation → career_support`                 |
| Career checklist item completed                | `career_support → graduated`                        |

Auto-advance is **idempotent** and **best-effort**: if the gate is satisfied but the transition fails for an unrelated reason, the triggering write still succeeds and the student stays put. A retry path (manual advance, or a periodic reconciliation job) covers the gap.

### 6.5 Concurrency

Two instructors grading the last two required assignments simultaneously could both observe an unmet gate, or both attempt the transition. Mitigations:

- Gate evaluation and the stage write occur in one transaction.
- The stage update uses a conditional update — `{ _id, currentStage: from }` — so only one writer wins; the loser gets `0` modified documents and returns `409`.
- `Enrollment` carries a `version` field (Mongoose optimistic concurrency) for read-modify-write paths.

### 6.6 Derived data

`Enrollment.progressPercent` and attendance percentages are **cached, derived values**, recomputed on write and by a nightly reconciliation job. They are never the source of truth — gates always re-evaluate from raw records.

```mermaid
flowchart LR
    Raw[Raw records: Attendance, Submission, CodeReview] --> Calc[progressService]
    Calc --> Cache[Enrollment.progressPercent]
    Cache --> Read[Dashboard / timeline reads]
    Raw --> Gate[Gate evaluation]
    style Cache fill:#fff4e5
```

---

## 7. Data Models — Lifecycle **[PROPOSED]**

### 7.1 Full ERD

```mermaid
erDiagram
    USER ||--o{ BOOTCAMP : publishes
    BOOTCAMP ||--o{ COHORT : runs
    COHORT ||--o{ ENROLLMENT : has
    USER ||--o{ ENROLLMENT : enrolls
    COHORT ||--o{ APPLICATION : receives
    USER ||--o{ APPLICATION : submits
    APPLICATION ||--o{ ASSESSMENT : evaluated_by
    ENROLLMENT ||--|| ONBOARDING : has
    ENROLLMENT ||--|| FINAL_EVALUATION : has
    ENROLLMENT ||--|| CAREER_SUPPORT : has
    COHORT ||--o{ SESSION : schedules
    SESSION ||--o{ ATTENDANCE : records
    USER ||--o{ ATTENDANCE : attends
    COHORT ||--o{ ASSIGNMENT : assigns
    ASSIGNMENT ||--o{ SUBMISSION : receives
    USER ||--o{ SUBMISSION : submits
    COHORT ||--o{ PROJECT : assigns
    PROJECT ||--o{ PROJECT_SUBMISSION : receives
    USER ||--o{ PROJECT_SUBMISSION : submits
    SUBMISSION ||--o{ CODE_REVIEW : reviewed_in
    PROJECT_SUBMISSION ||--o{ CODE_REVIEW : reviewed_in
    USER ||--o{ CODE_REVIEW : performs
    USER ||--o{ AUDIT_LOG : acts
```

### 7.2 Collection inventory

| Collection          | Purpose                                              | Unique indexes                |
| ------------------- | ---------------------------------------------------- | ----------------------------- |
| `Cohort`            | Scheduled run of a bootcamp; owns policy settings    | `(bootcamp, slug)`            |
| `Enrollment`        | **Spine** — one student's journey through one cohort | `(user, cohort)`              |
| `Application`       | Stage 1 — eligibility questionnaire and decision     | `(user, cohort)`              |
| `Assessment`        | Stage 2 — test/interview and rubric result           | —                             |
| `Onboarding`        | Stage 3 — checklist, agreement, schedule             | `(enrollment)`                |
| `Session`           | Stage 4 — lessons and workshops                      | —                             |
| `Attendance`        | Stage 4 — per-session attendance                     | `(session, user)`             |
| `Assignment`        | Stage 5 — exercise definition and rubric             | —                             |
| `Submission`        | Stage 5 — student work and grade                     | `(assignment, user, attempt)` |
| `Project`           | Stage 6 — project brief and milestones               | —                             |
| `ProjectSubmission` | Stage 6 — delivered project                          | `(project, user)`             |
| `CodeReview`        | Stage 7 — mentor feedback                            | —                             |
| `FinalEvaluation`   | Stage 8 — panel rubric and recommendation            | `(enrollment)`                |
| `CareerSupport`     | Stage 9 — resume, portfolio, interviews, placement   | `(enrollment)`                |
| `AuditLog`          | Append-only mutation trail                           | —                             |

Full field lists are in the PRD §6.2. This section covers the design decisions behind them.

### 7.3 Design decisions

#### `Enrollment` is the spine, not `User`

A student can attend two cohorts, and a user can apply without enrolling. Keying lifecycle state to `Enrollment` keeps re-enrolment and multiple cohorts clean. Everything stage-related hangs off `enrollment`, not `user`.

#### `CodeReview` uses a polymorphic target

`targetType: "submission" | "project_submission"` plus `targetId`. Two alternatives were considered:

| Option                                                | Trade-off                                                                                                  |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Polymorphic (chosen)**                              | One collection, one queue, one review API. No FK integrity — existence must be validated in the controller |
| Two collections (`SubmissionReview`, `ProjectReview`) | Referential integrity, but duplicated queue logic and a split mentor view                                  |

Polymorphism is chosen because the mentor queue is the primary read pattern and must be a single query. The integrity cost is mitigated by controller-level existence checks and a reconciliation job for orphans.

#### Immutability for graded and published records

A graded `Submission` and a published `FinalEvaluation` are **not editable**. A correction creates a new revision (`revision` field, `supersedes` ref) and the original stays readable. This is what makes the audit trail trustworthy — without it, "who changed this grade" is unanswerable.

#### `Cohort.settings` over global constants

Policy lives on the cohort, not in code:

```js
settings: {
  minAttendancePercent: { type: Number, default: 80, min: 0, max: 100 },
  passPercent:            { type: Number, default: 60, min: 0, max: 100 },
  maxSubmissionAttempts:  { type: Number, default: 3, min: 1 },
  allowLateSubmissions:   { type: Boolean, default: true },
  reviewSlaHours:         { type: Number, default: 48, min: 1 },
}
```

#### `Course` vs curriculum **[OPEN]**

`Course` today is a marketing record (title, weeks, tuition). Cohort curriculum needs module ordering and week mapping. Three options: repurpose `Course`, add a `curriculum[]` array on `Cohort`, or introduce a new `Module` model. **Unresolved — see §16.**

### 7.4 Index strategy

Beyond the unique constraints above, the hot read paths need:

```
Enrollment:       { cohort: 1, currentStage: 1 }        # cohort roster + funnel
                  { user: 1, status: 1 }                 # "my enrollments"
Application:      { cohort: 1, status: 1 }               # review queue
Submission:       { assignment: 1, status: 1 }           # grading queue
                  { user: 1, submittedAt: -1 }           # student history
CodeReview:       { reviewer: 1, status: 1, slaDueAt: 1 }# mentor queue + SLA
                  { targetType: 1, targetId: 1 }         # reviews for a target
Session:          { cohort: 1, scheduledAt: 1 }          # chronological schedule
AuditLog:         { entityType: 1, entityId: 1, createdAt: -1 }
                  { actor: 1, createdAt: -1 }
```

Analytics endpoints use aggregation pipelines with `$match` on indexed fields first — never N+1 per-student queries.

---

## 8. API Design

### 8.1 Conventions (existing, unchanged)

- Base URL `/api/v1`; resource-based paths; JSON in/out
- Success envelope `{ success: true, data }`
- List envelope from `advancedResults`: `{ success, total, totalPages, count, pagination, data }`
- Error envelope `{ success: false, error, source }` — `error` is the `errors` map when present, else the message
- Query: `select`, `sort`, `page`, `limit` (capped at 50, default 5); filters with `gt|gte|lt|lte|in` operators
- Auth: `Authorization: Bearer <jwt>` or `token` cookie
- Docs: `docs/swagger.json` served at `/docs`

### 8.2 Route map

**Existing** (unchanged, backward compatible):

```
/api/v1/bootcamps   /api/v1/courses   /api/v1/reviews
/api/v1/auth        /api/v1/users
```

**Lifecycle** **[PROPOSED]**:

```
/api/v1/bootcamps/:bootcampId/cohorts
/api/v1/cohorts                     /api/v1/cohorts/:id/roster
/api/v1/cohorts/:id/progress        /api/v1/cohorts/:id/sessions
/api/v1/cohorts/:id/applications    /api/v1/cohorts/:id/assignments
/api/v1/cohorts/:id/projects

/api/v1/enrollments/me              /api/v1/enrollments/:id
/api/v1/enrollments/:id/stage       /api/v1/enrollments/:id/status
/api/v1/enrollments/:id/timeline    /api/v1/enrollments/:id/onboarding
/api/v1/enrollments/:id/attendance  /api/v1/enrollments/:id/final-evaluation
/api/v1/enrollments/:id/career-support

/api/v1/applications/:id            /api/v1/applications/:id/decision
/api/v1/assessments/:id/result
/api/v1/sessions/:id/attendance
/api/v1/assignments/:id/submissions /api/v1/assignments/:id/grading-queue
/api/v1/submissions/:id/grade
/api/v1/projects/:id/submissions    /api/v1/project-submissions/:id
/api/v1/code-reviews                /api/v1/code-reviews/queue
/api/v1/final-evaluations/:id/publish
/api/v1/analytics/cohorts/:id/funnel
/api/v1/audit-logs
```

Full method-level table with per-route roles: PRD §7.

> `/api/v1/reviews` stays reserved for **public bootcamp reviews**. Mentor code reviews live at `/api/v1/code-reviews`. Conflating the two would break existing clients and muddle the domain.

### 8.3 Middleware composition pattern

```js
router.route("/:id/grade").put(
  validate(idSchema, "params"),
  protect,
  authorize("instructor", "admin"),
  cohortMember("instructor"), // NEW: cohort-scoped check
  validate(gradeSubmissionSchema), // strict — no unknown keys
  gradeSubmission,
);
```

Order matters: params validation first (cheap, fails fast), then authentication, then role, then resource-scoped membership, then body validation, then controller.

### 8.4 Validation strategy

- One **Zod 4** schema per resource **and per action** — `create`, `update`, `grade`, `decision`, `publish`
- Params and query reuse `commonValidator.idSchema` / `querySchema` / `radiusParamsSchema`
- **Write schemas reject unknown keys** in new lifecycle endpoints (strict `z.object`). Existing controllers also explicitly whitelist fields
- Every `:id` param validated as 24-char hex

> `querySchema` uses `z.looseObject` to permit arbitrary filters. That is correct for reads. Do **not** copy the pattern into lifecycle write schemas.

### 8.5 Server-derived fields

These are never read from the request body: `user`, `createdBy`, `reviewedBy`, `evaluator`, `gradedBy`, `markedBy`, `publishedBy`, `reviewer`, `changedBy`. Controllers assign them from `req.user.id`, matching the existing `req.body.user = req.user.id` pattern.

---

## 9. Security Architecture

### 9.1 Middleware stack (current, in order)

```
trust proxy (1) → express.json → cookieParser → requestLogger (non-test) → morgan(dev)
  → bounded fileUpload (413) → mongoSanitize → helmet 9 → rateLimit v8 → hpp → cors (CORS_ORIGIN)
  → session → csrf(non-dev) → static → /health & requireDb+routes & /docs → JSON 404 → errorHandler
```

Notes:

- `mongoSanitize` runs **in place** on `body`, `params`, `headers`, `query` (Express 5 compatible)
- CSRF via `lusca` is active in every environment except `development`
- Session store is `connect-mongo` outside test, avoiding `MemoryStore` leaks
- Global rate limit: 100 requests / 10 min under `trust proxy: 1` (default `req.ip` key, no spoofable header)

### 9.2 Authentication

`jose` HS256 JWT (pinned algorithm verification), 30-day default expiry, delivered as Bearer header or `httpOnly`, `sameSite: "strict"` cookie (`secure` in production). `bcryptjs` 3 hashing. Password reset tokens are SHA-256 hashed with a 10-minute expiry (`APP_URL` or bare `config.hostname`).

### 9.3 Authorisation model **[PROPOSED]**

Two layers. Role says _what kind_ of actor you are; cohort membership says _where_ you may act.

```mermaid
flowchart TD
    R[Request] --> P[protect: valid JWT?]
    P -->|no| E401[401]
    P -->|yes| A[authorize: role allowed?]
    A -->|no| E403[403]
    A -->|yes| C[cohortMember: on this cohort?]
    C -->|no| E403b[403]
    C -->|yes| O[Ownership: own resource?]
    O -->|not owner, not admin| E404[404 — anti-enumeration]
    O -->|owner or admin| OK[Controller]
```

**Role matrix:**

| Role           | Scope            | May                                                  |
| -------------- | ---------------- | ---------------------------------------------------- |
| `student`      | Own records      | Apply, submit, view own progress and feedback        |
| `publisher`    | Own bootcamps    | Manage bootcamps, courses, cohorts                   |
| `instructor`   | Assigned cohorts | Sessions, assignments, projects, grading, evaluation |
| `mentor`       | Assigned cohorts | Code reviews, comments                               |
| `career_coach` | Assigned cohorts | Resume/portfolio review, mock interviews, placement  |
| `admin`        | Global           | Everything, plus audited overrides                   |
| `user`         | Legacy           | Existing behaviour only                              |

**Anti-enumeration:** a student requesting another student's resource ID receives **404**, not 403. A 403 confirms the ID exists.

**Field-level redaction:** student responses strip `gradedBy`, internal rubric notes, other students' scores, and reviewer identities where appropriate. Implement as an explicit projection per role, not by forgetting to exclude fields.

### 9.4 Lifecycle-specific controls

| Risk                       | Control                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mass assignment on grading | Strict Zod 4 schemas, server-derived `gradedBy`                                                                                                  |
| Score tampering            | Scores computed server-side from rubric entries; client sends rubric scores only                                                                 |
| Cross-student data leak    | `enrollmentOwner` middleware returns 404 on mismatch                                                                                             |
| Cohort scope escape        | `cohortMember` resolves cohort from any nested ID                                                                                                |
| Gate bypass                | Gate evaluated inside the transaction; admin override requires reason and is audited                                                             |
| Polymorphic target abuse   | Validate `targetType`/`targetId` pair and target existence                                                                                       |
| File upload abuse          | MIME prefix + extension allowlist, `path.basename`, server-generated names, size cap. Resumes get a separate PDF/DOCX allowlist and stricter cap |
| Email bombing              | Per-event rate limits on notification triggers                                                                                                   |
| Audit tampering            | `AuditLog` is append-only — no update or delete routes exist                                                                                     |
| PII in logs                | `auditService` redacts resume URLs, contact fields, and tokens before writing                                                                    |

### 9.5 Security debt status

Previously identified items **now resolved**: `xss-clean` removed, `CORS_ORIGIN` allowlist added, spoofable `x-forwarded-for` rate-limit key removed (`trust proxy: 1` + `express-rate-limit` v8), `console.log(decoded)` removed, `image/svg+xml` rejected, `413` `fileUpload` cap added, `advancedResults` operator/`+password` hardened, `createUser` secret stripping, ownership `403`, `APP_URL`/bare `config.hostname`, and `>=32`-char production secret checks.

Remaining items for lifecycle: add per-endpoint limits for uploads/submissions/comments, and consolidate repeated comments in `bootcampsController.js` when relaxing the one-bootcamp-per-publisher rule.

---

## 10. Request Flow & Middleware Pipeline

### 10.1 Current request lifecycle

```mermaid
sequenceDiagram
    participant Client
    participant MW as Middleware Stack
    participant Router
    participant Auth as protect / authorize
    participant Val as validate
    participant AR as advancedResults
    participant Ctrl as Controller
    participant DB as MongoDB
    participant Ext as External Services

    Client->>MW: HTTP Request
    MW->>MW: json, cookies, logger, fileUpload
    MW->>MW: mongoSanitize, helmet, rateLimit, hpp, cors
    MW->>MW: session, CSRF
    MW->>Router: Match route
    Router->>Val: validate(params)
    Router->>Auth: verify JWT, check role
    Router->>Val: validate(body)
    Router->>AR: build filtered, paginated query
    AR->>DB: countDocuments + find (concurrent)
    DB-->>AR: total + results
    Router->>Ctrl: invoke handler
    Ctrl->>DB: write / read
    Ctrl-->>Ext: geocode / email (where needed)
    Ctrl-->>Client: { success, data } or ErrorResponse
```

### 10.2 Lifecycle write flow **[PROPOSED]**

Grading a submission — the canonical transactional path:

```mermaid
sequenceDiagram
    participant Client
    participant MW as Middleware
    participant Ctrl as gradeSubmission
    participant GS as gradingService
    participant LS as lifecycle/transitions
    participant GE as gates
    participant DB as MongoDB (session)
    participant NS as notificationService

    Client->>MW: PUT /submissions/:id/grade
    MW->>MW: validate params, protect, authorize, cohortMember
    MW->>MW: validate(gradeSubmissionSchema)
    MW->>Ctrl: request
    Ctrl->>Ctrl: ownership / cohort scope check
    Ctrl->>GS: compute score from rubric
    Ctrl->>DB: session.withTransaction()
    Note over Ctrl,DB: BEGIN
    Ctrl->>DB: save Submission (status=graded, gradedBy)
    Ctrl->>LS: advanceStage(enrollment, "projects")
    LS->>GE: evaluate assignments_to_projects
    GE-->>LS: { ok, failures }
    alt gate satisfied
        LS->>DB: update Enrollment (conditional on currentStage)
        LS->>DB: append AuditLog
    else gate not satisfied
        LS-->>Ctrl: no transition — student stays
    end
    Note over Ctrl,DB: COMMIT
    Ctrl->>NS: dispatch "submission graded" (post-commit, best-effort)
    NS-->>Ctrl: fire-and-forget
    Ctrl-->>Client: { success, data: submission }
```

Key properties:

- The grade is committed **even if** the stage does not advance — they are independent outcomes in one transaction.
- A failed conditional stage update returns `409`, not a silent overwrite.
- Notification happens **after** commit, so a rolled-back grade never triggers an email.

### 10.3 Application → enrollment flow **[PROPOSED]**

```mermaid
sequenceDiagram
    participant S as Student
    participant I as Instructor
    participant API
    participant DB as MongoDB (session)

    S->>API: POST /cohorts/:id/applications (draft)
    API->>DB: create Application(status=draft)
    S->>API: PUT /applications/:id/submit
    API->>DB: status=submitted
    I->>API: GET /cohorts/:id/applications?status=submitted
    I->>API: PUT /applications/:id/decision { decision: accepted }
    API->>DB: BEGIN
    API->>DB: Application.status = accepted, reviewedBy, reviewedAt
    API->>DB: create Enrollment(currentStage=assessment)
    API->>DB: create Onboarding (empty checklist)
    API->>DB: create CareerSupport (empty)
    API->>DB: append AuditLog
    API->>DB: COMMIT
    API->>S: email "application accepted" (post-commit)
```

A second application to the same cohort is rejected by the `(user, cohort)` unique index → `409`, not a caught race.

---

## 11. Data Management & Seeding

### 11.1 Current seeder

`seeder.js` reads `_data/*.json` and runs ordered batches — `users → bootcamps → courses → reviews` — with `{ aggregateErrors: true }`, breaking on the first failed prerequisite. `deleteData` purges all four collections concurrently via `Promise.all`.

Scripts: `npm run seed`, `seed:destroy`, `seed:test`, `seed:test:destroy`. The `--test` flag (or `NODE_ENV=test`) switches to `MONGO_URI_TEST` and stubs the geocoder.

### 11.2 Lifecycle seeding **[PROPOSED]**

Dependency-ordered batches, extended:

```
users → bootcamps → courses → reviews
  → cohorts → applications → assessments
  → enrollments → onboarding → careerSupport
  → sessions → attendance
  → assignments → submissions
  → projects → projectSubmissions
  → codeReviews → finalEvaluations
  → auditLogs
```

Teardown reverses the order, or deletes all lifecycle collections concurrently after the core four — lifecycle documents reference users and bootcamps, so **core must be deleted last**.

Demo fixtures should include at least one student per stage, so every gate and every queue is exercisable from seed data alone.

---

## 12. Deployment Architecture

### 12.1 Current

```mermaid
graph TD
    subgraph Vercel [Vercel Platform]
        Node[Node.js Runtime]
        Express[Express App]
        Node --> Express
    end

    subgraph Atlas [MongoDB Atlas]
        DB[(Cluster)]
        Express -->|MongoDB Connection| DB
    end

    Express --> Static[Local Filesystem — ephemeral]
```

Environment config: `.env` (gitignored), `config/config.json` (bare hostname fallback), `vercel.json` (v2 `rewrites` → `/index.js`, use **Express** Framework Preset), `.nvmrc` (`22.18.0`), and `.github/workflows/ci.yml` (Node `22.x`/`24.x`, `mongo:8`). Production hard-fails without `MONGO_URI`, `SESSION_SECRET` (`>=32` chars), and `JWT_SECRET` (`>=32` chars). `db/db.js` caches the Mongoose connection across serverless invocations and `requireDb` skips `/`, `/health`, `/docs`, and `/api/v1/auth/csrf-token`.

### 12.2 Lifecycle requirements **[PROPOSED]**

| Requirement              | Reason                                                                          | Status                                          |
| ------------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------- |
| **MongoDB replica set**  | Transactions (§2.4)                                                             | Atlas: satisfied. Local: needs `--replSet rs0`  |
| **Durable file storage** | Serverless filesystems are ephemeral; resumes and submission files must persist | Local FS inadequate — S3 or equivalent in v2    |
| **Scheduled jobs**       | Due reminders, SLA breach detection, progress reconciliation                    | Not present; serverless cron or a worker needed |
| **Connection pooling**   | Transactions hold sessions; serverless cold starts multiply connections         | Tune `maxPoolSize`; consider a connection proxy |

Local development must be updated in `docs/SETUP_AND_CONFIGURATION.md` to describe the single-node replica set, or every lifecycle integration test fails on `Transaction numbers are only allowed on a replica set member`.

---

## 13. Performance & Scalability

### 13.1 Implemented optimisations

| Optimisation                                 | Location                                              |
| -------------------------------------------- | ----------------------------------------------------- |
| `.lean()` on read-only queries               | `advancedResults`, `authController.getMe`             |
| Concurrent `countDocuments` + `find`         | `advancedResults` via `Promise.all`                   |
| Existence checks select `_id` only           | `bootcampsController`                                 |
| `limit` capped at 50                         | `advancedResults`                                     |
| Query sanitisation before operator injection | `advancedResults`, global `mongoSanitize`             |
| Indexes on hot fields                        | `2dsphere` location, unique `(bootcamp, user)` review |

### 13.2 Lifecycle performance risks

| Risk                                           | Mitigation                                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------------------- |
| Gate evaluation loads many documents           | Load only the fields the gate needs; `.select()` + `.lean()`; index per §7.4 |
| Bulk attendance writes N documents             | Single `bulkWrite` with `updateOne`/`upsert` inside one transaction          |
| Funnel analytics over a large cohort           | Aggregation pipeline with indexed `$match` first; never per-student queries  |
| Timeline endpoint unbounded                    | Paginate; cap history page size                                              |
| `progressPercent` read on every dashboard load | Cached on `Enrollment`, recomputed on write + nightly job                    |
| Transaction contention on cohort-wide writes   | Keep transactions short; do not perform email or external calls inside them  |
| `AuditLog` growth                              | TTL index on `createdAt` once retention is decided (§16)                     |

### 13.3 Known limitations

1. **File storage** — local filesystem; does not survive serverless deploys
2. **No caching layer** — every request hits MongoDB
3. **No background job queue** — email is sent inline (acceptable now; not for reminders)
4. **IP-based rate limiting** — ineffective across multiple instances without a shared store
5. **Single database** — no read replicas for analytics-heavy reads

---

## 14. Migration & Rollout **[PROPOSED]**

### 14.1 Phase plan

| Phase               | Adds                                                                                                              | Exit criteria                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **0 — Foundations** | Role enum, `Cohort`, `Enrollment`, `AuditLog`, `services/` skeleton, `cohortMember`, validators, replica-set docs | Existing suites green; new models migrate cleanly |
| **1 — Funnel**      | `Application`, `Assessment`, decision flow, enrollment auto-creation                                              | Seeded applicant reaches `onboarding`             |
| **2 — Delivery**    | `Onboarding`, `Session`, `Attendance`                                                                             | Seeded student reaches `assignments`              |
| **3 — Grading**     | `Assignment`, `Submission`, grading queue, `gradingService`                                                       | Seeded student reaches `projects`                 |
| **4 — Quality**     | `Project`, `ProjectSubmission`, `CodeReview`, mentor queue                                                        | Seeded student reaches `final_evaluation`         |
| **5 — Outcomes**    | `FinalEvaluation`, `CareerSupport`, graduation                                                                    | Full lifecycle end-to-end                         |
| **6 — Insights**    | Analytics, notification scheduling, Swagger sweep, perf pass                                                      | Dashboards meet latency targets                   |

### 14.2 Migration strategy

**Additive only.** No existing collection is restructured, no existing route changes behaviour. The only mutations to existing code are:

| Change                             | File                                 | Risk                                                                |
| ---------------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| Role enum extended                 | `models/UserModel.js`                | Low — existing values remain valid                                  |
| Default role for new registrations | `models/UserModel.js`                | Medium — changes behaviour for new signups; gate behind flag        |
| One-bootcamp-per-publisher relaxed | `controllers/bootcampsController.js` | Medium — behaviour change for existing publishers; gate behind flag |
| New models registered              | `models/index.js`                    | None                                                                |
| New routers mounted                | `routes/index.js`, `index.js`        | None                                                                |
| Seeder extended                    | `seeder.js`                          | Low — must preserve existing batch order                            |

### 14.3 Feature flags

Each phase is gated by `FEATURE_LIFECYCLE_<STAGE>`. Routers mount conditionally:

```js
if (process.env.FEATURE_LIFECYCLE_APPLICATIONS === "true") {
  app.use("/api/v1/cohorts", cohortsRoute);
}
```

This keeps unfinished stages unreachable in production without shipping a broken half-lifecycle.

### 14.4 Backward compatibility

- All existing endpoints, response envelopes, and status codes are unchanged.
- `user` role retains its current permissions exactly.
- Existing seed data continues to import.
- The `Course`/`Review`/`Bootcamp` schemas are untouched.

---

## 15. Testing Strategy

### 15.1 Current

**Vitest 5.1.2** + Supertest 7 (`79` files in `tests/` + `utils/csrf/verify_csrf.test.js` = **80/80 files, 255/255 tests passing** in `73.05s`). `npm test` runs `vitest run` and `npm run test:watch` runs `vitest`. `vitest.config.mjs` uses `tests/globalSetup.mjs` (respecting `MONGO_URI_TEST` in CI `services: mongo:8` and falling back to `mongodb-memory-server` locally) and `tests/helpers/cjsMock.js`. `@faker-js/faker` is available for fixtures. Jest and Babel were removed.

### 15.2 Lifecycle additions **[PROPOSED]**

**Unit — pure, no database:**

- Every gate: satisfied, each individual failure, boundary values (e.g. attendance exactly at threshold)
- `stageMachine`: legal and illegal transitions, terminal states
- `policies`: defaults applied when cohort settings are absent

**Integration — real database, replica set:**

- Happy path per endpoint
- Validation failure (400) per write schema
- Unauthenticated (401), wrong role (403), wrong cohort (403), wrong owner (404)
- Mass assignment attempt — extra body fields rejected
- Duplicate conflict (409) — second application, submission attempt over cap
- Gate failure (422) on manual advance
- Transaction rollback — simulate a mid-transaction failure, assert no partial write
- Audit assertions — every sensitive mutation writes exactly one `AuditLog` entry with correct `before`/`after`

**End-to-end:**

- One seeded student traverses all nine stages to `graduated`
- Stage skip attempt is rejected
- Concurrent grading race resolves to a single transition (409 for the loser)

**Regression:** existing bootcamp, course, review, auth, and user suites must stay green at every phase boundary.

---

## 16. Risks & Open Questions

### 16.1 Technical risks

| Risk                                          | Impact                                        | Mitigation                                                                                  |
| --------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Standalone MongoDB in dev/CI                  | Transactions fail; lifecycle tests unrunnable | Document replica set; `mongodb-memory-server` for CI                                        |
| Role enum change breaks `authorize()` callers | Auth regression                               | Audit every `authorize(...)` site; per-role tests                                           |
| Polymorphic `CodeReview.targetId`             | Orphaned reviews                              | Controller existence checks + reconciliation job                                            |
| Gate duplication across controllers           | Rule drift                                    | Gates only in `services/lifecycle/gates.js`; enforced by review                             |
| Long transactions                             | Contention, timeouts                          | No external calls inside transactions; keep them to the documents that must change together |
| `AuditLog` unbounded growth                   | Storage cost                                  | TTL index once retention is agreed                                                          |
| Ephemeral serverless filesystem               | Lost uploads                                  | Object storage in v2; local FS accepted for v1 only                                         |
| Feature-flag sprawl                           | Dead code paths                               | Remove each flag one phase after its stage stabilises                                       |

### 16.2 Open questions

1. **Multi-tenancy** — many bootcamps per publisher, or an `Organization` layer above `Bootcamp`? Blocks C2 resolution.
2. **`Course` vs curriculum** — repurpose `Course`, add `Cohort.curriculum[]`, or a new `Module` model?
3. **Team projects** — individual only in v1, or teams from day one? Affects `ProjectSubmission` and gate logic.
4. **Assessment retakes** — how many, and does a retake reset the stage?
5. **Grading scale** — points, percentage, or letter grade? Where is the weighted average stored?
6. **Curriculum versioning** — can a cohort's curriculum change mid-run?
7. **Late policy** — hard cut-off, grace period, or penalty? Per-cohort or global?
8. **Mentor assignment** — manual, round-robin, or load-balanced?
9. **Data retention** — how long are applications, resumes, and audit logs kept? GDPR deletion path?
10. **Roster visibility** — are cohort schedules and rosters public or enrolled-only?
11. **Notifications** — synchronous post-commit, or queued with retries?
12. **Payments** — confirmed out of scope for v1?

---

## 17. Conclusion

The existing system is a well-structured directory API: clean layering, consistent middleware composition, centralised error handling, and a solid security baseline. Its limitation is not quality — it is scope. It models a bootcamp from the outside.

The lifecycle extension changes the architecture in four specific ways:

1. **A service layer** so lifecycle rules exist once, not per controller.
2. **Transactions** so multi-document mutations are atomic and auditable.
3. **Cohort-scoped authorisation** so staff act only where they are assigned.
4. **An append-only audit trail** so every consequential action is attributable.

Everything else is additive: new collections, new routers, new validators, following the conventions already in place. Existing clients are unaffected.

The two blocking constraints are the role enum (`UserModel.js:19-23`) and the one-bootcamp-per-publisher rule (`bootcampsController.js:55-63`). Resolve those plus the §16.2 questions — particularly multi-tenancy and `Course` vs curriculum — before Phase 0 begins.

---

**Document version**: 3.0
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
**Supersedes**: v2.0 (2026-12-20)
