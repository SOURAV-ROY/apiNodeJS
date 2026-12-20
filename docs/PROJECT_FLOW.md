# Project Flow & Architecture

| Field            | Value                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| System           | bootcamp-api (`apiNodeJS`)                                                                                                                       |
| Document version | 2.0                                                                                                                                              |
| Status           | Draft — lifecycle flows proposed, not yet implemented                                                                                            |
| Owner            | SOURAV ROY                                                                                                                                       |
| Last updated     | 2026-12-20                                                                                                                                       |
| Companion docs   | [PRODUCT_OVERVIEW.md](./PRODUCT_OVERVIEW.md) · [PRD_BOOTCAMP_LIFECYCLE.md](./PRD_BOOTCAMP_LIFECYCLE.md) · [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) |

> **Reading this document.** This doc is about **flow** — how a request travels through the system, and how data moves between entities. Sections 1–5 describe the system **as it exists today**, verified against the code. Sections 6–8 are **[PROPOSED]** lifecycle flows. For architectural _reasoning_ (why a service layer, why transactions), see [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md).

---

## Table of Contents

1. [Request Lifecycle — Current](#1-request-lifecycle--current)
2. [Middleware Pipeline](#2-middleware-pipeline)
3. [Route → Controller → Model Map](#3-route--controller--model-map)
4. [Data Models — Current ERD](#4-data-models--current-erd)
5. [Key Components](#5-key-components)
6. [Lifecycle Flows](#6-lifecycle-flows) **[PROPOSED]**
7. [Lifecycle ERD](#7-lifecycle-erd) **[PROPOSED]**
8. [Lifecycle Components](#8-lifecycle-components) **[PROPOSED]**
9. [Data Flow: Seeding & Teardown](#9-data-flow-seeding--teardown)
10. [Test Flow](#10-test-flow)
11. [Corrections from v1](#11-corrections-from-v1)

---

## 1. Request Lifecycle — Current

### 1.1 End-to-end flow

```mermaid
---
config:
  theme: neutral
---
flowchart TD
    Client["Client"]
    Server["Server: index.js"]
    Router{"Router match?"}
    Ctrl["Controller — asyncHandler wrapped"]
    EH["errorHandler"]
    E404["404 — Express default"]

    subgraph GlobalMW["Global Middleware — runs on every request"]
        JSON["express.json()"] --> Proxy["trust proxy"]
        Proxy --> Cookie["cookie-parser"]
        Cookie --> Log["logger"]
        Log --> Morgan["morgan — dev only"]
        Morgan --> Upload["fileUpload"]
        Upload --> Sanitize["mongoSanitize — body, params, headers, query"]
        Sanitize --> Helmet["helmet"]
        Helmet --> Rate["rateLimit — 100 requests / 10 min"]
        Rate --> HPP["hpp"]
        HPP --> CORS["cors"]
        CORS --> Session["express-session + connect-mongo"]
        Session --> CSRF["lusca CSRF — non-dev only"]
        CSRF --> Static["express.static('/public')"]
    end

    subgraph RouteMW["Per-route middleware — declared in route file"]
        VParams["validate idSchema — params"] --> Protect["protect — verify JWT"]
        Protect --> Authz["authorize — check role"]
        Authz --> VBody["validate bodySchema — body"]
        VBody --> AdvR["advancedResults — list routes only"]
    end

    subgraph DataLayer["Data layer"]
        Model["Mongoose model"] --> DB[("MongoDB")]
    end

    subgraph External["External services"]
        Geo["Geocoder API"]
        Mail["SMTP"]
        FS["Local filesystem"]
    end

    Client -->|"HTTP Request"| Server
    Server --> JSON
    Static --> Router
    Router -->|"Match"| VParams
    Router -->|"No match"| E404
    AdvR --> Ctrl

    Ctrl --> Model
    Ctrl -.->|"Create or update bootcamp"| Geo
    Ctrl -.->|"Forgot password"| Mail
    Ctrl -.->|"Photo upload"| FS

    Ctrl -->|"200 — success, data"| Client
    Ctrl -->|"next(ErrorResponse)"| EH
    EH -->|"4xx/5xx — success: false, error, source"| Client
```

### 1.2 Middleware ordering rules

The order is not arbitrary. Each stage depends on the previous one:

| Order | Middleware          | Why it must be here                                         |
| ----- | ------------------- | ----------------------------------------------------------- |
| 1     | `express.json`      | Parses body before anything reads `req.body`                |
| 2     | `trust proxy`       | Must precede rate limiting so `req.ip` is the real client   |
| 3     | `cookieParser`      | Populates `req.cookies` before session and `protect`        |
| 4     | `logger` / `morgan` | Logs the parsed request                                     |
| 5     | `fileUpload`        | Populates `req.files` before sanitisation inspects the body |
| 6     | `mongoSanitize`     | Strips `$` operators before any query is built              |
| 7     | `helmet`            | Headers set before any response can be sent                 |
| 8     | `rateLimit`         | After proxy trust so the key is correct                     |
| 9     | `hpp`               | Deduplicates query arrays before routes read `req.query`    |
| 10    | `cors`              | Must precede routes to answer preflight `OPTIONS`           |
| 11    | `session`           | Needs cookies parsed; must precede CSRF                     |
| 12    | `lusca.csrf`        | Needs session; must precede any mutating route              |
| 13    | `express.static`    | Serves `/public` before routers claim paths                 |
| 14    | Routers             | Matched in mount order                                      |
| 15    | `errorHandler`      | Last — four-arity `(err, req, res, next)`                   |

### 1.3 Per-route middleware order

Route files compose middleware in a fixed sequence. Example from `routes/bootcampsRoute.js`:

```js
router.put(
  "/:id",
  protect, // 1. who are you?
  authorize("admin", "publisher"), // 2. what may you do?
  validate(idSchema, "params"), // 3. is the ID well-formed?
  validate(bootcampSchema), // 4. is the body valid?
  updateBootcamp, // 5. do the work
);
```

**Cheapest checks first.** Rejecting a malformed ID costs nothing; loading a user costs a database round trip. `protect` before `authorize` because `authorize` reads `req.user.role` and would throw on an unauthenticated request.

Note the ordering varies slightly between route files — `bootcampsRoute.js` puts `protect`/`authorize` before param validation on `PUT /:id`, while `GET /:id` validates params with no auth at all. Both work; the sequence above is the intended pattern.

### 1.4 List endpoint flow

`advancedResults` intercepts before the controller and attaches `res.advancedResults`:

```mermaid
sequenceDiagram
    participant C as Client
    participant R as Router
    participant V as validate(querySchema, "query")
    participant AR as advancedResults
    participant DB as MongoDB
    participant Ctrl as Controller

    C->>R: GET /api/v1/bootcamps?select=name&sort=-createdAt&page=2&limit=10
    R->>V: validate query
    V->>AR: pass
    AR->>AR: copy req.query, strip select/sort/page/limit
    AR->>AR: mongoSanitize.sanitize(reqQuery)
    AR->>AR: gt|gte|lt|lte|in → $gt|$gte|$lt|$lte|$in
    AR->>AR: apply .select(), .sort(), .skip(), .limit(≤50)
    AR->>AR: .lean() — plain objects, no hydration
    par concurrent
        AR->>DB: countDocuments(parsedQuery)
    and
        AR->>DB: find(parsedQuery)
    end
    DB-->>AR: total + results
    AR->>AR: build pagination { next, prev }
    AR->>Ctrl: next() with res.advancedResults set
    Ctrl-->>C: { success, total, totalPages, count, pagination, data }
```

The controller is a one-liner — it just returns `res.advancedResults`. All list logic lives in the middleware, so every list endpoint behaves identically.

### 1.5 Error flow

```mermaid
flowchart TD
    A[Controller throws / next ErrorResponse] --> B[asyncHandler catches rejection]
    B --> C[errorHandler — 4 args]
    C --> D{err.name / err.code?}
    D -->|CastError| E[404 Resource Not Found]
    D -->|11000 duplicate key| F[400 Duplicate field value entered]
    D -->|ValidationError| G[400 field messages array]
    D -->|ErrorResponse| H[its own statusCode]
    D -->|other| I[500 Server error]
    E --> J[console.error structured JSON log]
    F --> J
    G --> J
    H --> J
    I --> J
    J --> K["res.status(code).json({ success: false, error, source })"]
```

The structured log includes `timestamp`, `level`, `message`, `name`, `code`, `stack`, `path`, `method`, `ip`, `source`, and `validationErrors` — shaped for Elastic APM / Grafana ingestion.

`validate` failures carry a `{ path: message }` map in `errors` and the validated property in `source`, so a client can tell a body error from a params error:

```json
{
  "success": false,
  "error": { "email": "must be a valid email", "password": "is required" },
  "source": "body"
}
```

### 1.6 Authentication flow

```mermaid
sequenceDiagram
    participant C as Client
    participant A as protect
    participant DB as MongoDB
    participant AZ as authorize

    C->>A: Request with Authorization: Bearer #lt;jwt#gt; (or token cookie)
    alt no token
        A-->>C: 401 Not Authorized
    else token present
        A->>A: jwt.verify(token, JWT_SECRET)
        alt invalid / expired
            A-->>C: 401 Not Authorized
        else valid
            A->>DB: User.findById(decoded.id).lean()
            alt user not found
                A-->>C: 401 — defense against orphaned JWTs
            else found
                A->>A: req.user = lean doc, req.user.id = _id.toString()
                A->>AZ: next()
                AZ->>AZ: roles.includes(req.user.role)?
                alt not allowed
                    AZ-->>C: 403 User Role X is Not Authorized
                else allowed
                    AZ-->>C: next() → controller
                end
            end
        end
    end
```

Two deliberate defences: the token is verified **before** the database hit, and the user is re-fetched **after** — so a valid signature for a deleted account still fails closed.

---

## 2. Middleware Pipeline

### 2.1 Registered in `index.js`

| Middleware         | Config                                                     | Notes                                                |
| ------------------ | ---------------------------------------------------------- | ---------------------------------------------------- |
| `express.json`     | default                                                    | Body parsing                                         |
| `trust proxy`      | `true`                                                     | Real client IP behind proxies                        |
| `cookieParser`     | —                                                          | Populates `req.cookies`                              |
| `logger`           | —                                                          | Coloured console line per request                    |
| `morgan`           | `"short"`                                                  | `development` only                                   |
| `fileUpload`       | default                                                    | Populates `req.files`                                |
| `mongoSanitize`    | in-place on `body`, `params`, `headers`, `query`           | Express 5 compatible — mutates rather than reassigns |
| `helmet`           | default                                                    | Security headers                                     |
| `expressRateLimit` | 100 req / 10 min                                           | Keyed on `req.ip` + `x-forwarded-for`                |
| `hpp`              | default                                                    | Query pollution                                      |
| `cors`             | default — **all origins**                                  | Should be restricted                                 |
| `express-session`  | `resave: false`, `saveUninitialized: false`, 14-day cookie | `connect-mongo` store outside test                   |
| `lusca.csrf`       | —                                                          | Skipped in `development`                             |
| `express.static`   | `/public`                                                  | Static assets                                        |

### 2.2 Exported from `middleware/index.js`

| Export            | Source               | Purpose                                                  |
| ----------------- | -------------------- | -------------------------------------------------------- |
| `protect`         | `auth.js`            | JWT verification + user load                             |
| `authorize`       | `auth.js`            | Role gate, returns 403                                   |
| `advancedResults` | `advancedResults.js` | Filter/select/sort/paginate for lists                    |
| `validate`        | `validate.js`        | Joi, `abortEarly: false`, builds `{ path: message }` map |
| `asyncHandler`    | `async.js`           | Forwards async rejections to `next`                      |
| `errorHandler`    | `error.js`           | Central error translation + structured log               |
| `logger`          | `logger.js`          | Request console log                                      |

### 2.3 Present but not wired

| Module                        | Status                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `middleware/requestLogger.js` | **Not imported anywhere.** Structured JSON request logger with sensitive-field redaction, timing, and status-based log levels. Exists but is dead code — `index.js` uses the simple `logger` instead |

Worth deciding: either wire it in (it is strictly better than `logger` for observability) or delete it. See §11.

---

## 3. Route → Controller → Model Map

### 3.1 Mounting tree

```mermaid
graph LR
    App[index.js] -->|/api/v1/bootcamps| BR[bootcampsRoute]
    App -->|/api/v1/courses| CR[coursesRoute]
    App -->|/api/v1/auth| AR[authRoute]
    App -->|/api/v1/users| UR[usersRoute]
    App -->|/api/v1/reviews| RR[reviewsRoute]
    App -->|/docs| SW[Swagger UI]

    BR -->|/:bootcampId/courses| CR2[coursesRoute — mergeParams]
    BR -->|/:bootcampId/reviews| RR2[reviewsRoute — mergeParams]

    CR -.->|same module| CR2
    RR -.->|same module| RR2
```

`coursesRoute` and `reviewsRoute` are mounted **twice** — standalone and nested under a bootcamp. Both use `express.Router({ mergeParams: true })`, so `:bootcampId` reaches the controller. This is why `getReviews` can scope by `req.params.bootcampId` when present.

### 3.2 Endpoint map

| Method              | Path                                   | Auth             | Middleware chain                                                | Controller                                    |
| ------------------- | -------------------------------------- | ---------------- | --------------------------------------------------------------- | --------------------------------------------- |
| GET                 | `/bootcamps`                           | public           | `validate(query)` → `advancedResults(Bootcamp, "courses")`      | `getBootcamps`                                |
| POST                | `/bootcamps`                           | admin, publisher | `protect` → `authorize` → `validate(body)`                      | `creteBootcamp`                               |
| GET                 | `/bootcamps/:id`                       | public           | `validate(params)`                                              | `getBootcamp`                                 |
| PUT                 | `/bootcamps/:id`                       | admin, publisher | `protect` → `authorize` → `validate(params)` → `validate(body)` | `updateBootcamp`                              |
| DELETE              | `/bootcamps/:id`                       | admin, publisher | `protect` → `authorize` → `validate(params)`                    | `deleteBootcamp`                              |
| GET                 | `/bootcamps/radius/:zipcode/:distance` | public           | `validate(query)`                                               | `getBootcampsInRadius`                        |
| PUT                 | `/bootcamps/:id/photo`                 | admin, publisher | `protect` → `authorize` → `validate(params)`                    | `bootcampPhotoUpload`                         |
| GET                 | `/bootcamps/:bootcampId/courses`       | public           | `validate(query)` → `advancedResults(Course, "bootcamp")`       | `getCourses`                                  |
| POST                | `/bootcamps/:bootcampId/courses`       | admin, publisher | `protect` → `authorize` → `validate(body)`                      | `createCourse`                                |
| GET                 | `/courses`                             | public           | `validate(query)` → `advancedResults`                           | `getCourses`                                  |
| GET/PUT/DELETE      | `/courses/:id`                         | mixed            | `protect` → `authorize` → `validate`                            | `getCourse` / `updateCourse` / `deleteCourse` |
| GET                 | `/bootcamps/:bootcampId/reviews`       | public           | `validate(query)` → `advancedResults(Review, bootcamp)`         | `getReviews`                                  |
| POST                | `/bootcamps/:bootcampId/reviews`       | admin, user      | `protect` → `authorize` → `validate(body)`                      | `addReview`                                   |
| GET                 | `/reviews`                             | public           | `validate(query)` → `advancedResults`                           | `getReviews`                                  |
| GET                 | `/reviews/:id`                         | public           | `validate(params)`                                              | `getReview`                                   |
| PUT/DELETE          | `/reviews/:id`                         | user, admin      | `protect` → `authorize` → `validate`                            | `updateReview` / `deleteReview`               |
| POST                | `/auth/register`                       | public           | `registerLimiter` (10/10min) → `validate`                       | `register`                                    |
| POST                | `/auth/login`                          | public           | `loginLimiter` (10/10min) → `validate`                          | `login`                                       |
| GET                 | `/auth/logout`                         | public           | —                                                               | `logout`                                      |
| GET                 | `/auth/csrf-token`                     | public           | —                                                               | `getCsrfToken`                                |
| GET                 | `/auth/me`                             | any              | `protect`                                                       | `getMe`                                       |
| PUT                 | `/auth/updatedetails`                  | any              | `protect` → `validate`                                          | `updateDetails`                               |
| PUT                 | `/auth/updatepassword`                 | any              | `protect` → `validate`                                          | `updatePassword`                              |
| POST                | `/auth/forgotpassword`                 | public           | `forgotPasswordLimiter` (5/15min) → `validate`                  | `forgotPassword`                              |
| PUT                 | `/auth/resetpassword/:resettoken`      | public           | `resetPasswordLimiter` (10/15min) → `validate`                  | `resetPassword`                               |
| GET/POST/PUT/DELETE | `/users/*`                             | admin            | `protect` → `authorize("admin")` → `validate`                   | `usersController.*`                           |

### 3.3 Barrel export chain

Each layer re-exports through an index file. **A new module is invisible until it is registered in the right barrel.**

```mermaid
flowchart LR
    M[models/*.js] --> MI[models/index.js]
    MI -->|named exports| C[controllers/*.js]
    C --> CI[controllers/index.js — spread]
    CI --> R[routes/*.js]
    R --> RI[routes/index.js]
    RI --> I[index.js — app.use]
    MW[middleware/*.js] --> MWI[middleware/index.js — spread auth]
    V[utils/validators/*.js] --> VI[utils/validators/index.js]
    U[utils/*.js] --> UI[utils/index.js]
```

`controllers/index.js` uses object spread, producing a **flat namespace**. Two controllers exporting the same function name would silently collide — the later spread wins. `middleware/index.js` does the same for `auth.js`. Worth watching when adding lifecycle controllers.

---

## 4. Data Models — Current ERD

```mermaid
erDiagram
    User ||--o{ Bootcamp : "publishes"
    User ||--o{ Review : "writes"
    User ||--o{ Course : "creates"
    Bootcamp ||--o{ Course : "offers"
    Bootcamp ||--o{ Review : "receives"

    User {
        ObjectId _id PK
        string name
        string email UK "unique, regex-validated"
        string password "select: false, bcrypt"
        string role "user|publisher|admin"
        string resetPasswordToken "SHA-256 hashed"
        date resetPasswordExpire "10 min"
        date createdAt
    }

    Bootcamp {
        ObjectId _id PK
        string name
        string slug UK "auto-generated"
        string description
        string website
        string phone
        string email
        string address
        object location "GeoJSON Point, 2dsphere"
        string[] careers
        number averageRating "derived from reviews"
        number averageCost
        string photo "filename only"
        boolean housing
        boolean jobAssistance
        boolean jobGuarantee
        boolean acceptGi
        ObjectId user FK
        date createdAt
    }

    Course {
        ObjectId _id PK
        string title
        string description
        string weeks
        number tuition
        string minimumSkill
        boolean scholarshipAvailable
        ObjectId bootcamp FK "required"
        ObjectId user FK
        date createdAt
    }

    Review {
        ObjectId _id PK
        string title
        string text
        number rating "1-10"
        ObjectId bootcamp FK "required"
        ObjectId user FK
        date createdAt
    }
```

### 4.1 Model behaviours

| Model      | Hooks                                                         | Virtuals                     | Cascade                                | Indexes                            |
| ---------- | ------------------------------------------------------------- | ---------------------------- | -------------------------------------- | ---------------------------------- |
| `User`     | `pre("save")` — bcrypt hash when password changed             | —                            | —                                      | `email` unique                     |
| `Bootcamp` | `pre("save")` — slugify name; geocode address into `location` | `courses` (reverse populate) | `pre("deleteOne")` removes its courses | `location` 2dsphere; `user`        |
| `Course`   | `post("save")` + `post("deleteOne")` — recalculate `averageCost` | —                         | removed with parent bootcamp           | `bootcamp`; `user`                 |
| `Review`   | `post("save")` + `post("deleteOne")` — recalculate `averageRating` | —                       | —                                      | `(bootcamp, user)` **unique**      |

The `(bootcamp, user)` unique index is what enforces one review per user per bootcamp at the database level rather than in application code.

### 4.2 Constraints that block the lifecycle

| #   | Location                                   | Constraint                                                   | Impact                                                  |
| --- | ------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------- |
| C1  | `models/UserModel.js:19-23`                | `role` enum `["user","publisher","admin"]`, default `"user"` | Needs `student`, `instructor`, `mentor`, `career_coach` |
| C2  | `controllers/bootcampsController.js:55-63` | Non-admin publishers may create exactly one bootcamp         | Blocks multi-cohort operation                           |

Full analysis in [SYSTEM_DESIGN.md §5.3](./SYSTEM_DESIGN.md).

---

## 5. Key Components

### 5.1 Controllers

| Controller            | Responsibility                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `authController`      | Register, login, logout, `getMe`, forgot/reset password, update details/password, CSRF token |
| `bootcampsController` | Bootcamp CRUD, photo upload, radius search, ownership checks                                 |
| `coursesController`   | Course CRUD scoped to a bootcamp                                                             |
| `usersController`     | Admin user management                                                                        |
| `reviewsController`   | Public review CRUD, ownership checks                                                         |

All handlers are wrapped in `asyncHandler`, so none contains a `try/catch` — rejections reach `errorHandler` automatically.

### 5.2 Validators

One Joi schema per resource in `utils/validators/`, re-exported through `utils/validators/index.js`:

| Validator           | Exports                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `commonValidator`   | `idSchema` (24-char hex), `querySchema` (`.unknown(true)` for filters)                                                        |
| `authValidator`     | `registerSchema`, `loginSchema`, `forgotPasswordSchema`, `resetPasswordSchema`, `updateDetailsSchema`, `updatePasswordSchema` |
| `bootcampValidator` | `bootcampSchema`                                                                                                              |
| `courseValidator`   | course schemas                                                                                                                |
| `reviewValidator`   | `createReviewSchema`, `updateReviewSchema`                                                                                    |
| `userValidator`     | user schemas                                                                                                                  |

> `querySchema` allows unknown keys so clients can filter on any field. That is correct for reads and **must not** be copied into write schemas — it would reopen mass assignment.

### 5.3 Utilities

| Utility         | Purpose                                                            |
| --------------- | ------------------------------------------------------------------ |
| `ErrorResponse` | `ErrorResponse(message, statusCode, errors = null, source = null)` |
| `geocoder`      | `node-geocoder` wrapper; stubbed in test seeding                   |
| `sendMail`      | Nodemailer transport                                               |
| `utils/csrf/`   | Standalone CSRF reproduction and verification scripts              |

### 5.4 Database connection

`db/db.js` sets `strictQuery: false` and `strictPopulate: false`, then connects to `MONGO_URI` — or `MONGO_URI_TEST` (default `mongodb://127.0.0.1:27017/bnodeapi_test`) when `NODE_ENV === "test"`. Connection failure calls `process.exit(1)`. The connection is skipped entirely when `NODE_ENV === "test"`, letting each suite manage its own.

---

## 6. Lifecycle Flows **[PROPOSED]**

The lifecycle adds a **service layer** between controllers and models. Controllers stay thin; anything enforcing a lifecycle rule or spanning collections moves into `services/`.

```mermaid
graph TD
    Client[Client] --> MW[Global Middleware — unchanged]
    MW --> Router{Router}
    Router --> RM[Per-Route Middleware]
    RM --> CM[cohortMember — NEW]
    CM --> Ctrl[Controller — thin]

    Ctrl --> Svc[Service Layer — NEW]
    Svc --> Gate[Gate Engine]
    Svc --> Audit[Audit Service]
    Svc --> Notify[Notification Service]
    Gate --> Model[(Models)]
    Audit --> Model
    Svc --> Model
    Model --> DB[(MongoDB — replica set)]

    Notify -.->|post-commit, best-effort| SMTP[SMTP]

    style CM fill:#e8f4ea
    style Svc fill:#e8f4ea
    style Gate fill:#e8f4ea
    style Audit fill:#e8f4ea
    style Notify fill:#e8f4ea
```

### 6.1 Application → enrollment

The funnel entry point. Accepting an application creates four documents atomically.

```mermaid
sequenceDiagram
    participant S as Student
    participant I as Instructor
    participant API as API
    participant DB as MongoDB (session)

    S->>API: POST /cohorts/:id/applications
    API->>DB: create Application (status: draft)
    API-->>S: 201 { success, data }

    S->>API: PUT /applications/:id/submit
    API->>DB: status = submitted, submittedAt
    API-->>S: 200

    I->>API: GET /cohorts/:id/applications?status=submitted
    API->>DB: advancedResults(Application)
    API-->>I: review queue

    I->>API: PUT /applications/:id/decision { decision: "accepted", reason }
    API->>API: validate decision payload (strict)
    API->>DB: BEGIN TRANSACTION
    API->>DB: Application.status = accepted, reviewedBy, reviewedAt, decisionReason
    API->>DB: create Enrollment (currentStage: assessment)
    API->>DB: create Onboarding (empty checklist)
    API->>DB: create CareerSupport (empty)
    API->>DB: append AuditLog (application.decision)
    API->>DB: COMMIT
    API->>S: email "application accepted" (post-commit)
    API-->>I: 200 { success, data }
```

A second application to the same cohort hits the `(user, cohort)` unique index → `11000` → `400`. No application-level race to guard.

### 6.2 Stage transition

Every transition — automatic or manual — runs through one function in `services/lifecycle/transitions.js`.

```mermaid
flowchart TD
    A["Trigger: grading, review approval, admin override"] --> B{"Transition legal?<br/>TRANSITIONS from → to"}
    B -->|"no"| E400["400 Illegal transition"]
    B -->|"yes"| C["Load gate inputs<br/>.select + .lean"]
    C --> D["Evaluate gate — pure function"]
    D --> E{"Gate satisfied?"}
    E -->|"no"| F{"Admin override?"}
    F -->|"no"| E422["422 Gate not satisfied<br/>+ failures array"]
    F -->|"yes"| G["Record override reason"]
    E -->|"yes"| H["BEGIN TRANSACTION"]
    G --> H
    H --> I["Conditional update:<br/>_id AND currentStage = from"]
    I --> J{"Modified count?"}
    J -->|"0 — concurrent write won"| E409["409 Conflict"]
    J -->|"1"| K["Push stageHistory entry"]
    K --> L["Append AuditLog"]
    L --> M["COMMIT"]
    M --> N["Notify — post-commit, best-effort"]
    N --> O["200 { success, data }"]
```

The conditional update on `currentStage` is what makes concurrent transitions safe: two writers cannot both advance the same student.

### 6.3 Grading flow

The canonical transactional write. Note that the grade commits **whether or not** the stage advances — they are independent outcomes in one transaction.

```mermaid
sequenceDiagram
    participant I as Instructor
    participant MW as Middleware
    participant Ctrl as gradeSubmission
    participant GS as gradingService
    participant LS as lifecycle/transitions
    participant G as gates
    participant DB as MongoDB (session)
    participant N as notificationService

    I->>MW: PUT /submissions/:id/grade { rubric: [...] }
    MW->>MW: validate(params) → protect → authorize(instructor, admin)
    MW->>MW: cohortMember(instructor) → validate(gradeSubmissionSchema)
    MW->>Ctrl: request
    Ctrl->>Ctrl: already graded? → 409 (immutable)
    Ctrl->>GS: compute score from rubric
    GS-->>Ctrl: { score, maxScore, percentage }
    Ctrl->>DB: session.withTransaction()
    Note over Ctrl,DB: BEGIN
    Ctrl->>DB: Submission: status=graded, score, gradedBy, gradedAt
    Ctrl->>LS: advanceStage(enrollment, "projects")
    LS->>G: evaluate assignments_to_projects
    G-->>LS: { ok, failures }
    alt gate satisfied
        LS->>DB: Enrollment.currentStage = projects (conditional)
        LS->>DB: stageHistory + AuditLog
    else gate not satisfied
        LS-->>Ctrl: no transition — student stays at assignments
    end
    Note over Ctrl,DB: COMMIT
    Ctrl->>N: dispatch "submission graded"
    N-->>Ctrl: fire-and-forget
    Ctrl-->>I: 200 { success, data: submission }
```

### 6.4 Auto-advance trigger map

| Event                                          | May trigger                                       |
| ---------------------------------------------- | ------------------------------------------------- |
| Application decision → `accepted`              | `application → assessment` (creates `Enrollment`) |
| Assessment result → `passed`                   | `assessment → onboarding`                         |
| Onboarding item completed / agreement accepted | `onboarding → training`                           |
| Attendance marked (bulk)                       | `training → assignments`                          |
| Submission graded                              | `assignments → projects`                          |
| Project submission submitted                   | `projects → code_reviews`                         |
| Code review → `approved`                       | `code_reviews → final_evaluation`                 |
| Final evaluation published                     | `final_evaluation → career_support`               |
| Career checklist item completed                | `career_support → graduated`                      |

Auto-advance is **idempotent** and **best-effort**. If the gate passes but the transition fails for an unrelated reason, the triggering write still succeeds and the student stays put — a manual advance or the nightly reconciliation job closes the gap.

### 6.5 Bulk attendance flow

```mermaid
sequenceDiagram
    participant I as Instructor
    participant API as API
    participant DB as MongoDB (session)

    I->>API: POST /sessions/:id/attendance { records: [{ user, status, minutes }] }
    API->>API: validate — every user must be enrolled in the cohort
    API->>DB: BEGIN TRANSACTION
    API->>DB: Attendance.bulkWrite(updateOne + upsert on (session, user))
    API->>DB: recompute attendance % for affected enrollments
    API->>DB: evaluate training_to_assignments gate per affected student
    API->>DB: conditional stage updates where satisfied
    API->>DB: append AuditLog
    API->>DB: COMMIT
    API-->>I: 200 { updated, advanced: [...] }
```

A single `bulkWrite` inside one transaction — not N round trips. The `(session, user)` unique index makes the upsert idempotent, so re-submitting the same register is safe.

### 6.6 Lifecycle middleware additions

| Middleware               | Position in chain                         | Purpose                                                                                                                                   |
| ------------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `cohortMember(...roles)` | after `authorize`, before body validation | Verifies the actor is assigned to the cohort, or is admin. Resolves the cohort from `:cohortId`, `:enrollmentId`, or a nested resource ID |
| `enrollmentOwner`        | after `cohortMember`                      | Verifies the student owns the enrollment. Returns **404**, not 403, to prevent ID enumeration                                             |
| `validateTransition`     | before controller                         | Rejects a manual stage change absent from `TRANSITIONS` before it reaches the service                                                     |
| `auditContext`           | early, after `protect`                    | Attaches `{ ip, userAgent, actor }` for `auditService`                                                                                    |

### 6.7 Authorisation flow

```mermaid
flowchart TD
    R[Request] --> P[protect — valid JWT?]
    P -->|no| E401[401]
    P -->|yes| A[authorize — role allowed?]
    A -->|no| E403[403]
    A -->|yes| C[cohortMember — assigned to this cohort?]
    C -->|no| E403b[403]
    C -->|yes| O{Owns the resource?}
    O -->|not owner, not admin| E404[404 — anti-enumeration]
    O -->|owner or admin| OK[Controller]

    style C fill:#e8f4ea
    style O fill:#e8f4ea
```

Role answers _what kind_ of actor you are; cohort membership answers _where_ you may act. Both are required.

---

## 7. Lifecycle ERD **[PROPOSED]**

### 7.1 Full entity diagram

```mermaid
erDiagram
    User ||--o{ Bootcamp : publishes
    Bootcamp ||--o{ Cohort : runs
    Cohort ||--o{ Enrollment : has
    User ||--o{ Enrollment : enrolls
    Cohort ||--o{ Application : receives
    User ||--o{ Application : submits
    Application ||--o{ Assessment : evaluated_by
    Enrollment ||--|| Onboarding : has
    Enrollment ||--|| FinalEvaluation : has
    Enrollment ||--|| CareerSupport : has
    Cohort ||--o{ Session : schedules
    Session ||--o{ Attendance : records
    User ||--o{ Attendance : attends
    Cohort ||--o{ Assignment : assigns
    Assignment ||--o{ Submission : receives
    User ||--o{ Submission : submits
    Cohort ||--o{ Project : assigns
    Project ||--o{ ProjectSubmission : receives
    User ||--o{ ProjectSubmission : submits
    Submission ||--o{ CodeReview : reviewed_in
    ProjectSubmission ||--o{ CodeReview : reviewed_in
    User ||--o{ CodeReview : performs
    User ||--o{ AuditLog : acts
```

### 7.2 Stage → entity ownership

Which entities each stage reads and writes:

| Stage              | Reads                             | Writes                                                   |
| ------------------ | --------------------------------- | -------------------------------------------------------- |
| 1 Application      | `Cohort`                          | `Application`, `AuditLog`                                |
| 2 Assessment       | `Application`, `Cohort.settings`  | `Assessment`, `Enrollment`, `AuditLog`                   |
| 3 Onboarding       | `Enrollment`                      | `Onboarding`, `Enrollment`, `AuditLog`                   |
| 4 Training         | `Cohort`, `Enrollment`            | `Session`, `Attendance`, `Enrollment`, `AuditLog`        |
| 5 Assignments      | `Cohort.settings`                 | `Assignment`, `Submission`, `Enrollment`, `AuditLog`     |
| 6 Projects         | `Cohort`                          | `Project`, `ProjectSubmission`, `Enrollment`, `AuditLog` |
| 7 Code reviews     | `Submission`, `ProjectSubmission` | `CodeReview`, `Enrollment`, `AuditLog`                   |
| 8 Final evaluation | `Enrollment`, prior records       | `FinalEvaluation`, `Enrollment`, `AuditLog`              |
| 9 Career support   | `Enrollment`                      | `CareerSupport`, `Enrollment`, `AuditLog`                |

`Enrollment` and `AuditLog` appear in every stage — the first is the spine, the second is the trail.

### 7.3 Lifecycle state on `Enrollment`

```mermaid
erDiagram
    Enrollment {
        ObjectId _id PK
        ObjectId user FK "unique with cohort"
        ObjectId cohort FK "unique with user"
        string currentStage "10 ordered stages"
        string status "active|paused|withdrawn|rejected|graduated|dropped"
        array stageHistory "from, to, changedBy, reason, changedAt"
        number progressPercent "cached, derived"
        number version "optimistic concurrency"
        date graduatedAt
        date createdAt
    }
```

`progressPercent` is a **cache**, not a source of truth. Gates always re-evaluate from raw records; the cache exists so dashboards do not recompute on every read.

---

## 8. Lifecycle Components **[PROPOSED]**

### 8.1 New directory layout

```
services/                          # NEW
├── lifecycle/
│   ├── stageMachine.js            # STAGES + TRANSITIONS — single source of truth
│   ├── gates.js                   # one pure evaluator per transition
│   ├── transitions.js             # transactional advance / rollback
│   └── policies.js                # Cohort.settings resolver + defaults
├── gradingService.js              # rubric scoring, weighted averages
├── progressService.js             # attendance %, progress %
├── auditService.js                # append-only AuditLog writer
└── notificationService.js         # post-commit email dispatch
```

### 8.2 Component responsibilities

| Component                | Responsibility                          | Constraint                                                                     |
| ------------------------ | --------------------------------------- | ------------------------------------------------------------------------------ |
| `stageMachine.js`        | Stage order and legal transitions       | No controller may hard-code a stage name                                       |
| `gates.js`               | Evaluate one transition                 | **Pure** — no database access. Takes loaded data, returns `{ ok, failures[] }` |
| `transitions.js`         | Execute a transition                    | Owns the transaction boundary; writes `stageHistory` + `AuditLog` together     |
| `policies.js`            | Resolve `Cohort.settings` with defaults | Gates never read `undefined`                                                   |
| `gradingService.js`      | Compute scores from rubric entries      | Client sends rubric scores only — totals are server-derived                    |
| `progressService.js`     | Derived percentages                     | Recompute on write + nightly job                                               |
| `auditService.js`        | Append audit records                    | Participates in the caller's session; PII-redacted; no update or delete path   |
| `notificationService.js` | Email dispatch                          | Post-commit, best-effort, rate-limited; never fails the request                |

### 8.3 New model files

`CohortModel.js`, `EnrollmentModel.js`, `ApplicationModel.js`, `AssessmentModel.js`, `OnboardingModel.js`, `SessionModel.js`, `AttendanceModel.js`, `AssignmentModel.js`, `SubmissionModel.js`, `ProjectModel.js`, `ProjectSubmissionModel.js`, `CodeReviewModel.js`, `FinalEvaluationModel.js`, `CareerSupportModel.js`, `AuditLogModel.js` — all registered in `models/index.js`.

### 8.4 New routers

`cohortsRoute`, `enrollmentsRoute`, `applicationsRoute`, `assessmentsRoute`, `sessionsRoute`, `assignmentsRoute`, `submissionsRoute`, `projectsRoute`, `codeReviewsRoute`, `finalEvaluationsRoute`, `careerSupportRoute`, `analyticsRoute` — registered in `routes/index.js` and mounted in `index.js`.

> `/api/v1/reviews` stays reserved for **public bootcamp reviews**. Mentor code reviews live at `/api/v1/code-reviews`. Conflating them would break existing clients.

---

## 9. Data Flow: Seeding & Teardown

### 9.1 Current seed order

`seeder.js` reads `_data/*.json` and runs **ordered batches** — each depends on the previous, so a failure stops the dependents rather than cascading.

```mermaid
flowchart LR
    A[users.json] --> B[bootcamps.json]
    B --> C[courses.json]
    C --> D[reviews.json]
    D --> E[Done]
```

Each batch uses `Model.create(docs, { aggregateErrors: true })`, so per-document failures come back inside the result array instead of throwing. The seeder inspects each result for `Error` instances and breaks on the first failed batch — a failed prerequisite would only produce more failures downstream.

Teardown deletes all four collections **concurrently** via `Promise.all`.

Scripts: `npm run seed`, `seed:destroy`, `seed:test`, `seed:test:destroy`. The `--test` flag or `NODE_ENV=test` switches to `MONGO_URI_TEST` **and stubs the geocoder** with a fixed Boston coordinate, so seeding never calls the live geocoding API.

### 9.2 Lifecycle seed order **[PROPOSED]**

```mermaid
flowchart TD
    Core[Core: users → bootcamps → courses → reviews] --> C1[cohorts]
    C1 --> C2[applications → assessments]
    C2 --> C3[enrollments]
    C3 --> C4[onboarding + careerSupport]
    C4 --> C5[sessions → attendance]
    C5 --> C6[assignments → submissions]
    C6 --> C7[projects → projectSubmissions]
    C7 --> C8[codeReviews]
    C8 --> C9[finalEvaluations]
    C9 --> C10[auditLogs]
```

Teardown reverses the order. Lifecycle documents reference users and bootcamps, so **core collections must be deleted last**.

Fixtures should include at least one student per stage, so every gate and every queue is exercisable from seed data alone.

---

## 10. Test Flow

### 10.1 Current setup

Jest 30 + Supertest 7. `jest.config.js` sets `testEnvironment: "node"`, `verbose: true`, `forceExit: true`. `setupFilesAfterEnv` is present but **commented out** — there is no global setup file, so each suite handles its own connection and fixtures.

Roughly 80 suites in `tests/`, weighted heavily toward security and optimisation regressions: mass assignment, path traversal, photo extension allowlist, mongo sanitisation, ownership checks, `.lean()` usage, rate limiting, session store, cookie security.

`npm test` runs `jest --detectOpenHandles`.

### 10.2 Lifecycle test flow **[PROPOSED]**

```mermaid
flowchart TD
    U[Unit — no database] --> U1[Each gate: pass, each failure, boundary values]
    U --> U2[stageMachine: legal + illegal transitions]
    U --> U3[policies: defaults applied]

    I[Integration — replica set] --> I1[Happy path per endpoint]
    I --> I2[400 validation per write schema]
    I --> I3[401 / 403 role / 403 cohort / 404 owner]
    I --> I4[Mass assignment rejected]
    I --> I5[409 duplicate + attempt cap]
    I --> I6[422 gate not satisfied]
    I --> I7[Transaction rollback — no partial write]
    I --> I8[Exactly one AuditLog per sensitive mutation]

    E[E2E] --> E1[One student: 9 stages → graduated]
    E --> E2[Stage skip rejected]
    E --> E3[Concurrent grading → one transition, 409 for loser]

    R[Regression] --> R1[Existing bootcamp/course/review/auth/user suites green]
```

Integration tests need a **replica set** — a standalone `mongod` rejects transactions with `Transaction numbers are only allowed on a replica set member`. `mongodb-memory-server` can provide one in CI.

---

## 11. Corrections from v1

The previous version of this document contained several inaccuracies. Corrected here:

| #   | v1 claim                                         | Reality                                                                                                         |
| --- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 1   | Security middleware runs **before** body parsers | `express.json` and `cookieParser` run **first**; sanitisation, helmet, rate limiting, HPP, and CORS come after  |
| 2   | `xss-clean` protects the app                     | `xss-clean` is **commented out** in `index.js` — incompatible with Express 5. XSS defence rests on Helmet's CSP |
| 3   | `role` is `"user\|publisher"`                    | Three roles: `user`, `publisher`, `admin` (`models/UserModel.js:19-23`)                                         |
| 4   | Auth middleware is a global pipeline stage       | `protect` and `authorize` are **per-route**, declared in each route file                                        |
| 5   | Session, CSRF, and file upload omitted           | All three are registered globally and materially affect flow                                                    |
| 6   | `Course` has no `user` field                     | `Course.user` exists alongside `bootcamp`                                                                       |
| 7   | `Review` rating unconstrained                    | `rating` is 1–10, with a unique `(bootcamp, user)` index                                                        |
| 8   | No mention of `requestLogger.js`                 | It exists, is fully written, and is **not wired in** — see §2.3                                                 |

### 11.1 Issues noticed while tracing the flow

Not blocking, but worth fixing before the lifecycle adds load:

| Issue                                                 | Location                                   | Impact                                                                                                             |
| ----------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `console.log(decoded)` on every authenticated request | `middleware/auth.js`                       | Logs the decoded JWT payload — user ID and expiry — to stdout on every request. Noise plus avoidable data exposure |
| `requestLogger.js` unused                             | `middleware/`                              | A better logger than the one in use, sitting idle                                                                  |
| `console.log(fields)` in the select path              | `middleware/advancedResults.js`            | Logs on every list request using `?select=`                                                                        |
| `cors()` with no origin restriction                   | `index.js`                                 | Every origin allowed — should be restricted before lifecycle data is exposed                                       |
| Rate-limit key includes `x-forwarded-for`             | `index.js`                                 | Spoofable. `trust proxy` already makes `req.ip` correct, so the header term only weakens the key                   |
| Flat controller namespace                             | `controllers/index.js`                     | Spread exports collide silently if two controllers share a function name                                           |
| Six stacked duplicate optimisation comments           | `controllers/bootcampsController.js:49-54` | Same comment repeated six times above one `.select("_id").lean()`                                                  |

---

**Document version**: 2.0
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
**Supersedes**: v1 (undated)
