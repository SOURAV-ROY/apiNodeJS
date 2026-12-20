# PRD — Full Bootcamp Lifecycle Management

| Field        | Value                      |
| ------------ | -------------------------- |
| Product      | bootcamp-api (`apiNodeJS`) |
| Version      | 1.0 (draft)                |
| Status       | Proposed                   |
| Owner        | SOURAV ROY                 |
| Last updated | 2026-12-20                 |
| Base API     | `/api/v1`                  |

---

## 1. Background & Problem

Today the API models a bootcamp as a **static directory listing**: a school (`Bootcamp`) that owns `Course` records and receives `Review` records from users. There is no concept of a _student going through a program_.

There is no way to answer questions like:

- Who applied, and where are they in the funnel?
- Which applicants passed the technical assessment?
- Has a student finished onboarding?
- Which lessons did a student attend?
- How many assignments are late or ungraded?
- Who has pending code reviews?
- Is this student ready to graduate?
- What career support has been delivered?

The goal is to turn the API into a **fully manageable bootcamp platform** covering the end-to-end student journey:

| #   | Stage            | What happens                                 |
| --- | ---------------- | -------------------------------------------- |
| 1   | Application      | Apply and demonstrate basic eligibility      |
| 2   | Assessment       | Technical test or interview                  |
| 3   | Onboarding       | Learn tools, expectations, and schedule      |
| 4   | Training         | Attend lessons and workshops                 |
| 5   | Assignments      | Complete practical exercises                 |
| 6   | Projects         | Build real-world applications                |
| 7   | Code reviews     | Receive feedback from mentors                |
| 8   | Final evaluation | Demonstrate acquired skills                  |
| 9   | Career support   | Resume, portfolio, and interview preparation |

---

## 2. Goals & Non-Goals

### Goals

1. Model the complete 9-stage lifecycle with an explicit, auditable **state machine** per student.
2. Provide REST endpoints for every stage that follow the existing conventions (envelope, validation, auth, pagination).
3. Support the operational roles needed to run a bootcamp: student, instructor, mentor, career coach, admin.
4. Make every stage **queryable and reportable** (funnel, progress, bottlenecks).
5. Preserve backward compatibility for existing `bootcamps`, `courses`, `reviews`, `auth`, `users` endpoints.
6. Keep security posture at or above the current baseline (mass-assignment protection, ownership checks, rate limiting, sanitization, CSRF).

### Non-Goals (v1)

- Payments, tuition collection, refunds, invoicing.
- Video hosting / streaming / live-class infrastructure (store links only).
- Full LMS content authoring (rich-text WYSIWYG, SCORM).
- Plagiarism detection.
- Job board / employer marketplace.
- Frontend or mobile clients (API only).
- Multi-language / i18n content.
- Native team/collaboration workspaces (see Open Questions).

---

## 3. Personas & Roles

### 3.1 Role model

`User.role` currently allows `user | publisher | admin`. Extend to:

| Role           | Purpose                                                                |
| -------------- | ---------------------------------------------------------------------- |
| `user`         | Legacy default; unchanged behaviour                                    |
| `student`      | Applicant / enrolled learner                                           |
| `publisher`    | Owns and publishes `Bootcamp` records (existing)                       |
| `instructor`   | Runs cohorts, creates sessions/assignments/projects, grades, evaluates |
| `mentor`       | Performs code reviews, gives feedback                                  |
| `career_coach` | Owns career-support stage                                              |
| `admin`        | Full access, overrides, configuration                                  |

**Migration:** existing `user` accounts keep working. New registrations default to `student`. `authorize()` middleware usage stays unchanged; only the allowed enum grows.

### 3.2 Persona needs

- **Student** — "Where am I? What's next? What's due? What feedback do I have?"
- **Instructor** — "Who is behind? What's ungraded? Who should I flag?"
- **Mentor** — "What is in my review queue?"
- **Career coach** — "Who is placement-ready? What prep is outstanding?"
- **Admin / Publisher** — "How healthy is this cohort? Where do we lose people?"

---

## 4. Current State (As-Is)

| Area       | Today                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------- |
| Entities   | `User`, `Bootcamp`, `Course`, `Review`                                                      |
| Auth       | JWT (Bearer + cookie), `protect`, `authorize(...roles)`                                     |
| Validation | Joi via `validate(schema, source)` in `utils/validators/*`                                  |
| Listing    | `advancedResults(Model, populate)` — filter/sort/select/paginate, `limit` capped at 50      |
| Errors     | `ErrorResponse` + central `errorHandler`                                                    |
| Security   | helmet, CORS, HPP, mongo-sanitize, rate limiting, lusca CSRF, bcrypt, file-upload allowlist |
| Docs       | `docs/swagger.json` served at `/docs`                                                       |
| Tests      | Jest + Supertest in `tests/`                                                                |

### Known constraints that conflict with this PRD

1. **One bootcamp per publisher** — `creteBootcamp` rejects a second bootcamp for the same non-admin user. A "fully manageable" platform needs multiple bootcamps per publisher and multiple cohorts per bootcamp. **Must be relaxed or scoped** (see Open Questions).
2. **No cohort concept** — a `Course` belongs to a `Bootcamp` but has no schedule, capacity, or enrolment.
3. **`Review` is public feedback, not assessment** — new grading entities must not overload it.

---

## 5. Proposed Lifecycle

### 5.1 Stages

Ordered pipeline stored on `Enrollment.currentStage`:

```
application → assessment → onboarding → training → assignments
            → projects → code_reviews → final_evaluation → career_support → graduated
```

Terminal / off-ramp states on `Enrollment.status`: `active`, `paused`, `withdrawn`, `rejected`, `graduated`, `dropped`.

### 5.2 State machine

```mermaid
stateDiagram-v2
    [*] --> application
    application --> assessment: application accepted
    application --> rejected: application rejected / withdrawn
    assessment --> onboarding: assessment passed
    assessment --> rejected: assessment failed
    onboarding --> training: required checklist complete + agreement signed
    training --> assignments: attendance >= cohort minimum
    assignments --> projects: required assignments submitted & passing average
    projects --> code_reviews: required project submissions delivered
    code_reviews --> final_evaluation: all required reviews approved
    final_evaluation --> career_support: recommendation != not_ready
    final_evaluation --> dropped: not_ready (admin decision)
    career_support --> graduated: career checklist complete
    graduated --> [*]
    rejected --> [*]
    dropped --> [*]
```

**Rules**

- Transitions are **gated** (see 5.3) and **atomic** (MongoDB transaction: update `currentStage` + append `stageHistory` + write `AuditLog`).
- `admin` may force-advance or roll back a stage with a mandatory `reason`.
- Automatic advancement is triggered by the event that satisfies the gate (e.g. grading the last required assignment). A manual `PUT /enrollments/:id/stage` endpoint exists for admin override only.
- Every transition is recorded in `Enrollment.stageHistory[]` and in `AuditLog`.

### 5.3 Gate definitions

| From → To                         | Gate (all must be true)                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| application → assessment          | `Application.status === "accepted"` and cohort has open seats or waitlist policy allows                                              |
| assessment → onboarding           | At least one `Assessment` with `status === "passed"` (score ≥ `passThreshold` or `recommendation === "pass"`)                        |
| onboarding → training             | All `Onboarding.items` with `required: true` completed **and** `agreementAcceptedAt` set                                             |
| training → assignments            | Attendance % ≥ `Cohort.settings.minAttendancePercent` (default 80)                                                                   |
| assignments → projects            | All assignments with `required: true` have a graded submission **and** weighted average ≥ `Cohort.settings.passPercent` (default 60) |
| projects → code_reviews           | All required `ProjectSubmission` records exist (status `submitted` or later)                                                         |
| code_reviews → final_evaluation   | No `CodeReview` in `changes_requested` **and** required approvals count met                                                          |
| final_evaluation → career_support | `FinalEvaluation.status === "published"` and `recommendation !== "not_ready"`                                                        |
| career_support → graduated        | Resume approved, portfolio published, ≥ 1 mock interview completed                                                                   |

Gate thresholds are per-cohort configurable (`Cohort.settings`), so different bootcamps can enforce different policies without code changes.

---

## 6. Data Model

### 6.1 Modified collections

**`User`** — extend `role` enum; add optional profile fields:

```js
role: { type: String, enum: ["user","student","publisher","instructor","mentor","career_coach","admin"], default: "student" }
headline, bio, githubUrl, linkedinUrl, portfolioUrl, timezone
```

**`Bootcamp`** — unchanged fields; add `settings` defaults and virtual `cohorts`.

### 6.2 New collections

#### `Cohort`

A scheduled run of a bootcamp.

| Field                                           | Notes                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `bootcamp`                                      | ref `Bootcamp`, required, indexed                                                                        |
| `name`                                          | e.g. "Full-Stack Web — Spring 2027"                                                                      |
| `slug`                                          | slugified, unique per bootcamp                                                                           |
| `startDate`, `endDate`                          | required                                                                                                 |
| `capacity`                                      | max seats                                                                                                |
| `status`                                        | `draft \| open \| full \| in_progress \| completed \| archived`                                          |
| `instructors[]`, `mentors[]`, `careerCoaches[]` | ref `User`                                                                                               |
| `curriculum[]`                                  | `{ moduleKey, title, order, weeks }`                                                                     |
| `settings`                                      | `minAttendancePercent`, `passPercent`, `maxSubmissionAttempts`, `allowLateSubmissions`, `reviewSlaHours` |
| `user`                                          | creator (ref `User`)                                                                                     |

Indexes: `{ bootcamp: 1, status: 1 }`, `{ bootcamp: 1, slug: 1 }` (unique), `{ startDate: 1 }`.

#### `Enrollment`

The spine of the lifecycle. One per (student, cohort).

| Field             | Notes                                                               |
| ----------------- | ------------------------------------------------------------------- |
| `user`            | ref `User`, required                                                |
| `cohort`          | ref `Cohort`, required                                              |
| `currentStage`    | enum of the 10 stages                                               |
| `status`          | `active \| paused \| withdrawn \| rejected \| graduated \| dropped` |
| `stageHistory[]`  | `{ from, to, changedBy, reason, changedAt }`                        |
| `progressPercent` | derived, cached                                                     |
| `graduatedAt`     |                                                                     |

Indexes: `{ user: 1, cohort: 1 }` **unique**, `{ cohort: 1, currentStage: 1 }`, `{ user: 1, status: 1 }`.

#### `Application`

| Field                                        | Notes                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `user`, `cohort`                             | required, unique pair                                                                                  |
| `status`                                     | `draft \| submitted \| under_review \| shortlisted \| accepted \| rejected \| waitlisted \| withdrawn` |
| `answers[]`                                  | `{ questionKey, label, value }` — eligibility questionnaire                                            |
| `resumeUrl`, `portfolioUrl`, `githubUrl`     |                                                                                                        |
| `experienceLevel`                            | `none \| beginner \| intermediate \| advanced`                                                         |
| `reviewedBy`, `reviewedAt`, `decisionReason` | reviewer fields                                                                                        |

Indexes: `{ cohort: 1, status: 1 }`, `{ user: 1, cohort: 1 }` unique.

#### `Assessment`

| Field                                          | Notes                                                                               |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| `application`                                  | ref `Application`, required                                                         |
| `type`                                         | `quiz \| coding_challenge \| interview \| pair_programming`                         |
| `status`                                       | `scheduled \| in_progress \| submitted \| evaluated \| passed \| failed \| no_show` |
| `scheduledAt`, `durationMinutes`, `meetingUrl` |                                                                                     |
| `score`, `maxScore`, `passThreshold`           |                                                                                     |
| `rubric[]`                                     | `{ criterion, weight, score, comment }`                                             |
| `evaluator`, `feedback`, `evaluatedAt`         |                                                                                     |

Index: `{ application: 1, status: 1 }`.

#### `Onboarding`

One per enrollment.

| Field                                     | Notes                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| `enrollment`                              | ref `Enrollment`, unique                                                   |
| `items[]`                                 | `{ key, title, description, required, completedAt, completedBy, linkUrl }` |
| `agreementAcceptedAt`, `agreementVersion` |                                                                            |
| `orientationSession`                      | ref `Session` (optional)                                                   |
| `schedule`                                | `{ timezone, weeklyHours, cohortCalendarUrl }`                             |
| `status`                                  | `pending \| in_progress \| completed`                                      |

#### `Session` (Training)

| Field                                                          | Notes                                               |
| -------------------------------------------------------------- | --------------------------------------------------- |
| `cohort`                                                       | ref `Cohort`, required                              |
| `moduleKey`, `title`, `type`                                   | `lesson \| workshop \| office_hours \| orientation` |
| `scheduledAt`, `durationMinutes`, `meetingUrl`, `recordingUrl` |                                                     |
| `materials[]`                                                  | `{ title, url, kind }`                              |
| `instructor`                                                   | ref `User`                                          |

Indexes: `{ cohort: 1, scheduledAt: 1 }`.

#### `Attendance`

| Field                                 | Notes                                  |
| ------------------------------------- | -------------------------------------- |
| `session`, `user`                     | unique pair                            |
| `status`                              | `present \| late \| absent \| excused` |
| `minutesAttended`, `note`, `markedBy` |                                        |

Index: `{ session: 1, user: 1 }` unique; `{ user: 1, session: 1 }`.

#### `Assignment`

| Field                                 | Notes                                   |
| ------------------------------------- | --------------------------------------- |
| `cohort`, `moduleKey`                 | required                                |
| `title`, `description`                |                                         |
| `dueAt`                               |                                         |
| `maxScore`, `weight`, `required`      |                                         |
| `rubric[]`                            | `{ criterion, maxPoints, description }` |
| `type`                                | `individual \| team`                    |
| `allowedFileTypes[]`, `maxFileSizeMb` |                                         |

Indexes: `{ cohort: 1, dueAt: 1 }`.

#### `Submission`

| Field                                       | Notes                                                      |
| ------------------------------------------- | ---------------------------------------------------------- |
| `assignment`, `user`                        | required                                                   |
| `attempt`                                   | 1-based; capped by `Cohort.settings.maxSubmissionAttempts` |
| `repoUrl`, `liveUrl`, `notes`               |                                                            |
| `files[]`                                   | `{ name, url, size, mimeType }`                            |
| `submittedAt`, `isLate`                     |                                                            |
| `status`                                    | `submitted \| graded \| changes_requested \| resubmitted`  |
| `score`, `feedback`, `gradedBy`, `gradedAt` |                                                            |

Indexes: `{ assignment: 1, user: 1, attempt: 1 }` unique; `{ assignment: 1, status: 1 }`; `{ user: 1, submittedAt: -1 }`.

#### `Project`

| Field                               | Notes                   |
| ----------------------------------- | ----------------------- |
| `cohort`, `title`, `brief`, `dueAt` |                         |
| `milestones[]`                      | `{ key, title, dueAt }` |
| `required`, `maxScore`, `weight`    |                         |
| `teamAllowed`, `maxTeamSize`        |                         |

#### `ProjectSubmission`

| Field                                          | Notes                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| `project`, `user`                              | required                                                                 |
| `teamMembers[]`                                | refs `User` (optional)                                                   |
| `repoUrl`, `demoUrl`, `deployedUrl`, `docsUrl` |                                                                          |
| `milestoneStatus[]`                            | `{ key, completedAt }`                                                   |
| `status`                                       | `in_progress \| submitted \| in_review \| approved \| changes_requested` |
| `score`, `submittedAt`                         |                                                                          |

Indexes: `{ project: 1, user: 1 }` unique; `{ project: 1, status: 1 }`.

#### `CodeReview`

| Field                                   | Notes                                                         |
| --------------------------------------- | ------------------------------------------------------------- |
| `targetType`                            | `submission \| project_submission`                            |
| `targetId`                              | ObjectId (polymorphic; validated in controller)               |
| `reviewer`                              | ref `User` (mentor)                                           |
| `status`                                | `pending \| in_review \| changes_requested \| approved`       |
| `overallFeedback`, `rating` (1–5)       |                                                               |
| `comments[]`                            | `{ file, line, body, severity, resolved, createdAt, author }` |
| `assignedAt`, `completedAt`, `slaDueAt` |                                                               |

Indexes: `{ targetType: 1, targetId: 1 }`, `{ reviewer: 1, status: 1 }`, `{ status: 1, slaDueAt: 1 }`.

#### `FinalEvaluation`

| Field                                       | Notes                                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `enrollment`                                | ref `Enrollment`, unique                                                                                  |
| `rubric[]`                                  | `{ criterion (technical/communication/collaboration/problem_solving), weight, score, maxScore, comment }` |
| `totalScore`, `maxTotalScore`, `percentage` |                                                                                                           |
| `recommendation`                            | `hire_ready \| needs_work \| not_ready`                                                                   |
| `panel[]`                                   | refs `User`                                                                                               |
| `status`                                    | `draft \| published`                                                                                      |
| `publishedAt`, `publishedBy`, `summary`     |                                                                                                           |

#### `CareerSupport`

| Field                        | Notes                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `enrollment`                 | ref `Enrollment`, unique                                                             |
| `resume`                     | `{ url, status: draft \| in_review \| approved, reviewedBy, feedback, updatedAt }`   |
| `portfolio`                  | `{ url, status, feedback }`                                                          |
| `mockInterviews[]`           | `{ scheduledAt, interviewer, focus, score, feedback, status }`                       |
| `targetRoles[]`, `placement` | `{ status: seeking \| interviewing \| placed \| declined, company, role, placedAt }` |
| `checklist[]`                | `{ key, title, required, completedAt }`                                              |

#### `AuditLog`

Append-only record of sensitive actions.

| Field                                    | Notes                                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `actor`, `actorRole`                     |                                                                               |
| `action`                                 | e.g. `enrollment.stage_advanced`, `submission.graded`, `application.decision` |
| `entityType`, `entityId`                 |                                                                               |
| `before`, `after`                        | snapshots (PII-redacted)                                                      |
| `reason`, `ip`, `userAgent`, `createdAt` |                                                                               |

Indexes: `{ entityType: 1, entityId: 1, createdAt: -1 }`, `{ actor: 1, createdAt: -1 }`, TTL policy TBD.

### 6.3 ERD

```mermaid
erDiagram
    User ||--o{ Bootcamp : publishes
    Bootcamp ||--o{ Cohort : runs
    Cohort ||--o{ Enrollment : has
    User ||--o{ Enrollment : enrolls
    Enrollment ||--|| Onboarding : has
    Enrollment ||--|| FinalEvaluation : has
    Enrollment ||--|| CareerSupport : has
    User ||--o{ Application : submits
    Cohort ||--o{ Application : receives
    Application ||--o{ Assessment : evaluated_by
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
```

---

## 7. API Surface

All routes mount under `/api/v1` and follow existing conventions:

- **Envelope:** `{ success: true, data }`; lists via `advancedResults` → `{ success, total, totalPages, count, pagination, data }`.
- **Errors:** `next(new ErrorResponse(msg, status))` → central `errorHandler`.
- **Validation:** `validate(schema)` for body, `validate(schema, "params")`, `validate(schema, "query")`; schemas live in `utils/validators/`.
- **Auth:** `protect` then `authorize(...roles)`.
- **Ownership:** controllers verify `doc.user`/`reviewer`/`gradedBy` against `req.user.id`, with `admin` bypass — same pattern as `bootcampsController`.

### 7.1 Cohorts & enrollments

| Method | Path                             | Access                                    |
| ------ | -------------------------------- | ----------------------------------------- |
| POST   | `/bootcamps/:bootcampId/cohorts` | publisher (owner), admin                  |
| GET    | `/bootcamps/:bootcampId/cohorts` | public                                    |
| GET    | `/cohorts`                       | public (advancedResults)                  |
| GET    | `/cohorts/:id`                   | public                                    |
| PUT    | `/cohorts/:id`                   | publisher (owner), admin                  |
| DELETE | `/cohorts/:id`                   | publisher (owner), admin                  |
| GET    | `/cohorts/:id/roster`            | instructor, mentor, admin                 |
| GET    | `/cohorts/:id/progress`          | instructor, admin                         |
| GET    | `/enrollments/me`                | student                                   |
| GET    | `/enrollments/:id`               | owner, instructor, admin                  |
| PUT    | `/enrollments/:id/stage`         | admin (override, reason required)         |
| PUT    | `/enrollments/:id/status`        | owner (withdraw/pause), instructor, admin |
| GET    | `/enrollments/:id/timeline`      | owner, instructor, admin                  |

### 7.2 Stage 1 — Application

| Method | Path                              | Access                     |
| ------ | --------------------------------- | -------------------------- |
| POST   | `/cohorts/:cohortId/applications` | student                    |
| GET    | `/applications/me`                | student                    |
| GET    | `/cohorts/:cohortId/applications` | instructor, admin          |
| GET    | `/applications/:id`               | owner, instructor, admin   |
| PUT    | `/applications/:id`               | owner while `draft`        |
| PUT    | `/applications/:id/submit`        | owner                      |
| PUT    | `/applications/:id/decision`      | instructor, admin          |
| DELETE | `/applications/:id`               | owner while `draft`, admin |

### 7.3 Stage 2 — Assessment

| Method | Path                                       | Access                   |
| ------ | ------------------------------------------ | ------------------------ |
| POST   | `/applications/:applicationId/assessments` | instructor, admin        |
| GET    | `/applications/:applicationId/assessments` | owner, instructor, admin |
| GET    | `/assessments/:id`                         | owner, evaluator, admin  |
| PUT    | `/assessments/:id/schedule`                | instructor, admin        |
| PUT    | `/assessments/:id/result`                  | evaluator, admin         |
| POST   | `/assessments/:id/submission`              | owner                    |

### 7.4 Stage 3 — Onboarding

| Method | Path                                                   | Access                              |
| ------ | ------------------------------------------------------ | ----------------------------------- |
| GET    | `/enrollments/:enrollmentId/onboarding`                | owner, instructor, admin            |
| PUT    | `/enrollments/:enrollmentId/onboarding`                | instructor, admin (configure items) |
| PUT    | `/enrollments/:enrollmentId/onboarding/items/:itemKey` | owner (complete), instructor        |
| PUT    | `/enrollments/:enrollmentId/onboarding/agreement`      | owner                               |

### 7.5 Stage 4 — Training

| Method | Path                                    | Access                              |
| ------ | --------------------------------------- | ----------------------------------- |
| POST   | `/cohorts/:cohortId/sessions`           | instructor, admin                   |
| GET    | `/cohorts/:cohortId/sessions`           | enrolled student, instructor, admin |
| GET    | `/sessions/:id`                         | enrolled student, instructor, admin |
| PUT    | `/sessions/:id`                         | instructor, admin                   |
| DELETE | `/sessions/:id`                         | instructor, admin                   |
| POST   | `/sessions/:id/attendance`              | instructor, admin (bulk upsert)     |
| GET    | `/sessions/:id/attendance`              | instructor, admin                   |
| GET    | `/enrollments/:enrollmentId/attendance` | owner, instructor, admin            |

### 7.6 Stage 5 — Assignments

| Method | Path                             | Access                              |
| ------ | -------------------------------- | ----------------------------------- |
| POST   | `/cohorts/:cohortId/assignments` | instructor, admin                   |
| GET    | `/cohorts/:cohortId/assignments` | enrolled student, instructor, admin |
| GET    | `/assignments/:id`               | enrolled student, instructor, admin |
| PUT    | `/assignments/:id`               | instructor, admin                   |
| DELETE | `/assignments/:id`               | instructor, admin                   |
| POST   | `/assignments/:id/submissions`   | enrolled student                    |
| GET    | `/assignments/:id/submissions`   | instructor, mentor, admin           |
| GET    | `/submissions/me`                | student                             |
| GET    | `/submissions/:id`               | owner, instructor, mentor, admin    |
| PUT    | `/submissions/:id`               | owner (resubmit while allowed)      |
| PUT    | `/submissions/:id/grade`         | instructor, admin                   |
| GET    | `/assignments/:id/grading-queue` | instructor, admin                   |

### 7.7 Stage 6 — Projects

| Method | Path                              | Access                              |
| ------ | --------------------------------- | ----------------------------------- |
| POST   | `/cohorts/:cohortId/projects`     | instructor, admin                   |
| GET    | `/cohorts/:cohortId/projects`     | enrolled student, instructor, admin |
| GET    | `/projects/:id`                   | enrolled student, instructor, admin |
| PUT    | `/projects/:id`                   | instructor, admin                   |
| POST   | `/projects/:id/submissions`       | enrolled student                    |
| GET    | `/projects/:id/submissions`       | instructor, mentor, admin           |
| GET    | `/project-submissions/:id`        | owner, instructor, mentor, admin    |
| PUT    | `/project-submissions/:id`        | owner (update while `in_progress`)  |
| PUT    | `/project-submissions/:id/submit` | owner                               |

### 7.8 Stage 7 — Code reviews

| Method | Path                                    | Access                                                  |
| ------ | --------------------------------------- | ------------------------------------------------------- |
| POST   | `/code-reviews`                         | instructor, mentor, admin                               |
| GET    | `/code-reviews`                         | filtered by `targetType`/`targetId`/`reviewer`/`status` |
| GET    | `/code-reviews/queue`                   | mentor (own pending), admin                             |
| GET    | `/code-reviews/:id`                     | owner of target, reviewer, instructor, admin            |
| PUT    | `/code-reviews/:id`                     | reviewer, admin                                         |
| POST   | `/code-reviews/:id/comments`            | reviewer, instructor, admin                             |
| PUT    | `/code-reviews/:id/comments/:commentId` | reviewer (resolve), admin                               |

> Note: `/api/v1/reviews` stays reserved for public bootcamp reviews. Code reviews live under `/api/v1/code-reviews`.

### 7.9 Stage 8 — Final evaluation

| Method | Path                                          | Access                            |
| ------ | --------------------------------------------- | --------------------------------- |
| POST   | `/enrollments/:enrollmentId/final-evaluation` | instructor, admin                 |
| GET    | `/enrollments/:enrollmentId/final-evaluation` | owner, instructor, admin          |
| PUT    | `/final-evaluations/:id`                      | instructor, admin (while `draft`) |
| PUT    | `/final-evaluations/:id/publish`              | instructor, admin                 |

### 7.10 Stage 9 — Career support

| Method | Path                                                        | Access                                |
| ------ | ----------------------------------------------------------- | ------------------------------------- |
| GET    | `/enrollments/:enrollmentId/career-support`                 | owner, career_coach, admin            |
| PUT    | `/enrollments/:enrollmentId/career-support/resume`          | owner (upload), career_coach (review) |
| PUT    | `/enrollments/:enrollmentId/career-support/portfolio`       | owner, career_coach                   |
| POST   | `/enrollments/:enrollmentId/career-support/mock-interviews` | career_coach, admin                   |
| PUT    | `/career-support/mock-interviews/:id`                       | career_coach, admin                   |
| PUT    | `/enrollments/:enrollmentId/career-support/placement`       | career_coach, admin                   |
| PUT    | `/enrollments/:enrollmentId/career-support/checklist/:key`  | owner, career_coach                   |

### 7.11 Analytics & admin

| Method | Path                                | Access              |
| ------ | ----------------------------------- | ------------------- |
| GET    | `/analytics/cohorts/:id/funnel`     | instructor, admin   |
| GET    | `/analytics/cohorts/:id/engagement` | instructor, admin   |
| GET    | `/analytics/cohorts/:id/outcomes`   | career_coach, admin |
| GET    | `/audit-logs`                       | admin               |

### 7.12 File uploads

| Method | Path                       | Access |
| ------ | -------------------------- | ------ |
| PUT    | `/applications/:id/resume` | owner  |
| POST   | `/submissions/:id/files`   | owner  |

Reuse `express-fileupload` with the existing hardening: MIME prefix check, extension allowlist, `path.basename` sanitization, `MAX_FILE_UPLOAD` cap, server-generated filenames. Add PDF/DOCX to the allowlist for resumes, with a separate, stricter size cap.

---

## 8. Cross-Cutting Requirements

### 8.1 Validation

- One Joi schema per resource + per action (`create`, `update`, `grade`, `decision`, `publish`) in `utils/validators/`.
- Reuse `commonValidator.idSchema` / `querySchema` for params and query.
- Reject unknown keys on write schemas (no `.unknown(true)` on grading/decision payloads) to prevent mass assignment.
- Validate `ObjectId` format on every `:id` param.

### 8.2 Authorization

- Every new route declares `protect` + `authorize(...)`.
- Controller-level ownership checks mirror `bootcampsController` (`doc.user?.toString() !== req.user.id && req.user.role !== "admin"`).
- Server-derived fields must never come from the body: `user`, `reviewer`, `gradedBy`, `evaluatedBy`, `publishedBy`, `markedBy`, `createdBy`.
- Cohort-scoped roles: instructor/mentor must be listed on the cohort (or be admin) — enforced by a `cohortMember(roles)` middleware.
- Students may only read their own applications, submissions, reviews, evaluations, and career records.
- Field-level redaction: internal fields (`gradedBy`, rubric internals, other students' scores) stripped from student responses.

### 8.3 Audit & integrity

- Write `AuditLog` for: application decisions, assessment results, grading, code-review status changes, stage transitions, final-evaluation publish, career placement changes, admin overrides.
- Grading and stage transitions run inside a MongoDB transaction (session) so partial writes are impossible.
- Published `FinalEvaluation` and graded `Submission` are immutable; corrections create a new revision rather than overwriting.

### 8.4 Notifications

- Reuse `utils/sendMail.js` for: application received/decision, assessment scheduled, onboarding reminder, session reminder, assignment due (T-24h), submission graded, code review ready, evaluation published, graduation.
- Notification delivery is best-effort and must never fail the originating request (log and continue).
- Email sending must be rate-limited to prevent enumeration/bombing (extend the existing per-endpoint limiter pattern).

### 8.5 Listing & performance

- All list endpoints use `advancedResults`; keep `limit` cap of 50.
- Required indexes listed per model in §6.2.
- Use `.lean()` on read-only queries and `.select()` for authorization pre-checks, matching existing controller patterns.
- Add compound indexes for hot dashboards: `{ cohort: 1, status: 1 }`, `{ reviewer: 1, status: 1, slaDueAt: 1 }`.
- Funnel/engagement analytics should use aggregation pipelines, not N+1 queries.

### 8.6 Security & privacy

- PII (resume, contact details, scores) must not appear in public or cross-student responses.
- Enumeration resistance: 404 (not 403) when a student requests another student's resource ID.
- Rate limits on: application submit, file upload, code-review comments, mock-interview scheduling.
- CSRF already enabled via `lusca` outside development — new mutating endpoints inherit it.
- Retain `express-mongo-sanitize`, `hpp`, `helmet`; keep `.lean()`-based auth lookups.
- Validate `targetType`/`targetId` pairs in `CodeReview` to prevent cross-entity reference abuse.

### 8.7 Error handling

- `404` not found, `400` validation/invalid transition, `401` unauthenticated, `403` unauthorized, `409` duplicate (e.g. second application to same cohort, duplicate submission attempt), `422` gate-not-satisfied on manual advance.
- Consistent message shape via `ErrorResponse`.

### 8.8 Documentation & testing

- Update `docs/swagger.json` with all new paths, schemas, and security requirements; verify `/docs` renders.
- Update `docs/API_REFERENCE.md`, `docs/PROJECT_FLOW.md`, `docs/SYSTEM_DESIGN.md`, `docs/PROJECT_STRUCTURE.md`.
- Jest + Supertest suites in `tests/` per resource, covering: happy path, validation failure, unauthorized, forbidden, ownership violation, mass-assignment, duplicate conflict, gate failure, stage transition audit.
- Add state-machine unit tests for every gate.
- Seed data in `_data/` extended with a demo cohort, enrollments, assignments, and reviews.

---

## 9. Acceptance Criteria

### Global

- [ ] All 9 stages are reachable and persisted end-to-end for a seeded student.
- [ ] Every stage transition writes `stageHistory` + `AuditLog` atomically.
- [ ] All new endpoints appear in Swagger and pass auth/validation tests.
- [ ] Existing `bootcamps`, `courses`, `reviews`, `auth`, `users` suites still pass unchanged.

### Stage 1 — Application

- [ ] A student can create a draft application, edit it, and submit it exactly once.
- [ ] A second application to the same cohort returns `409`.
- [ ] An instructor can shortlist/accept/reject with a reason; the applicant is notified.
- [ ] Accepting an application creates an `Enrollment` at stage `assessment`.
- [ ] Students cannot read other students' applications (`404`).

### Stage 2 — Assessment

- [ ] An instructor can schedule an assessment and record a rubric-scored result.
- [ ] Passing auto-advances the enrollment to `onboarding`; failing marks `rejected` (or leaves at `assessment` if retake allowed).
- [ ] Score bounds and `passThreshold` are validated.

### Stage 3 — Onboarding

- [ ] Required checklist items block advancement to `training` until complete.
- [ ] Agreement acceptance is timestamped with a version.
- [ ] Student can self-complete items; instructor can override.

### Stage 4 — Training

- [ ] Sessions can be created, listed chronologically, and updated by instructors only.
- [ ] Bulk attendance upsert is idempotent and enforces the unique `(session, user)` pair.
- [ ] Attendance % is computed correctly and gates the `training → assignments` transition.

### Stage 5 — Assignments

- [ ] Students can submit up to `maxSubmissionAttempts`; the cap returns `409` beyond it.
- [ ] Late submissions are flagged using `dueAt` and cohort late policy.
- [ ] Grading is transactional, immutable after grading, and advances the stage when gates are met.
- [ ] Grading queue lists only ungraded submissions for that cohort.

### Stage 6 — Projects

- [ ] Project submissions accept repo/demo/deployed URLs with URL validation.
- [ ] Milestone completion is tracked.
- [ ] Team members (if enabled) must themselves be enrolled in the cohort.

### Stage 7 — Code reviews

- [ ] A review can target a submission or project submission; invalid pairs are rejected.
- [ ] Mentors see only their own queue; SLA due dates are computed from `reviewSlaHours`.
- [ ] `changes_requested` blocks the `code_reviews → final_evaluation` gate.
- [ ] Comments can be added and resolved; resolution is attributed.

### Stage 8 — Final evaluation

- [ ] Rubric weights must sum to 100%.
- [ ] Publishing is irreversible and notifies the student.
- [ ] `not_ready` blocks `career_support` unless an admin overrides with a reason.

### Stage 9 — Career support

- [ ] Resume and portfolio statuses progress `draft → in_review → approved`.
- [ ] At least one completed mock interview is required to graduate.
- [ ] Placement status changes are audited.

### Graduation

- [ ] `graduated` is only reachable when all prior gates pass.
- [ ] `graduatedAt` is set and the enrollment becomes read-only except for career placement updates.

---

## 10. Rollout Plan

| Phase               | Scope                                                                                                                                            | Exit criteria                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| **0 — Foundations** | Role enum expansion, `Cohort`, `Enrollment`, `AuditLog`, `cohortMember` middleware, validator scaffolding, one-bootcamp-per-publisher relaxation | Migrations + tests green; existing suites unaffected |
| **1 — Funnel**      | Application + Assessment + decision flow, enrollment auto-creation                                                                               | Seeded applicant can reach `onboarding`              |
| **2 — Delivery**    | Onboarding + Sessions + Attendance                                                                                                               | Seeded student can reach `assignments`               |
| **3 — Grading**     | Assignments + Submissions + grading queue                                                                                                        | Seeded student can reach `projects`                  |
| **4 — Quality**     | Projects + ProjectSubmissions + CodeReview + mentor queue                                                                                        | Seeded student can reach `final_evaluation`          |
| **5 — Outcomes**    | FinalEvaluation + CareerSupport + graduation                                                                                                     | Full lifecycle completes end-to-end                  |
| **6 — Insights**    | Analytics endpoints, notifications polish, Swagger/docs sweep, performance pass                                                                  | Dashboards meet latency targets; docs complete       |

Each phase ships behind a feature flag (`FEATURE_LIFECYCLE_<STAGE>`) so stages can be enabled per environment.

---

## 11. Success Metrics

| Metric                              | Definition                                                         |
| ----------------------------------- | ------------------------------------------------------------------ |
| Application → enrollment conversion | `accepted applications / submitted applications`                   |
| Assessment pass rate                | `passed assessments / evaluated assessments`                       |
| Time-to-graduation                  | Median days from enrollment to `graduated`                         |
| On-time submission rate             | `submissions before dueAt / total submissions`                     |
| Grading turnaround                  | Median hours from submission to graded                             |
| Review turnaround                   | Median hours from assignment to review completion; % breaching SLA |
| Stage drop-off                      | Count and % of enrollments exiting at each stage                   |
| Placement rate                      | `placed / graduated`                                               |

Operational targets to be baselined in Phase 1 and reviewed per cohort.

---

## 12. Risks & Mitigations

| Risk                                                             | Impact                          | Mitigation                                                           |
| ---------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------- |
| Relaxing "one bootcamp per publisher" changes existing behaviour | Regression for existing clients | Gate behind feature flag; keep default behaviour until Phase 1 ships |
| Role enum expansion breaks `authorize()` callers                 | Auth regressions                | Audit all `authorize(...)` call sites; add tests per role            |
| Polymorphic `CodeReview.targetId` has no FK integrity            | Orphaned reviews                | Controller-level existence checks + periodic reconciliation job      |
| Grade/evaluation immutability conflicts with correction needs    | Data model churn                | Revision records instead of in-place edits                           |
| Transaction usage on standalone MongoDB                          | Runtime failures                | Require replica set in staging/prod; document in setup docs          |
| File storage on local disk (Vercel/serverless)                   | Lost uploads                    | Keep local for v1; document S3 as the v2 target                      |
| Notification volume                                              | Email cost / spam               | Per-event rate limits + digest batching                              |
| Scope creep into LMS/payments                                    | Schedule slip                   | Non-goals enforced; new asks go to backlog                           |

---

## 13. Open Questions

1. **Multi-tenancy** — Should a publisher own many bootcamps, or should we introduce an `Organization` above `Bootcamp`?
2. **Team projects** — v1 individual only, or team submissions from day one?
3. **Retakes** — How many assessment retakes are allowed, and does a retake reset the stage?
4. **Grading scale** — Points, percentage, or letter grade? Weighted average across assignments/projects — where is it stored?
5. **Curriculum versioning** — Can a cohort's curriculum change mid-run? If yes, do historical assignments keep their original module?
6. **Late policy** — Hard cut-off, grace period, or penalty? Per-cohort or global?
7. **Mentor assignment** — Manual, round-robin, or load-balanced?
8. **Payments** — Confirm out of scope; if not, where does tuition state live?
9. **Integrations** — Zoom/Google Meet links only, or calendar sync (iCal feed)?
10. **Data retention** — How long are applications, resumes, and audit logs retained? GDPR deletion path?
11. **Bootcamp `Course` records** — Do they become cohort curriculum modules, or stay as marketing catalog entries?
12. **Public visibility** — Are cohort schedules and rosters public, or enrolled-only?

---

## 14. Appendix — Conventions Reference

- Response envelope: `{ success: true, data }` / `{ success: false, error }`
- List response: `{ success, total, totalPages, count, pagination, data }`
- Auth header: `Authorization: Bearer <jwt>` (cookie `token` also accepted)
- Pagination: `?page=&limit=` (limit capped at 50)
- Sorting: `?sort=field,-field`; field selection: `?select=a,b`
- Filtering: `?field=value`, operators `gt|gte|lt|lte|in`
- Errors: `ErrorResponse(message, statusCode)` → `middleware/error.js`
- Validators: `utils/validators/*.js` (Joi)
- Docs: `docs/swagger.json` served at `/docs`
