# Product Overview — Bootcamp Lifecycle Platform

| Field         | Value                                                      |
| ------------- | ---------------------------------------------------------- |
| Product       | Bootcamp Lifecycle Platform (bootcamp-api)                 |
| Document type | Product overview                                           |
| Status        | Draft                                                      |
| Owner         | SOURAV ROY                                                 |
| Last updated  | 2026-12-20                                                 |
| Companion doc | [`PRD_BOOTCAMP_LIFECYCLE.md`](./PRD_BOOTCAMP_LIFECYCLE.md) |

> This document explains **what the product is and why it exists**. For the engineering specification — data models, endpoints, acceptance criteria — see the PRD.

---

## 1. The One-Line Pitch

A single API that runs a bootcamp **from application to job offer** — not just a directory of schools.

---

## 2. Where We Are Today

The API currently powers a **bootcamp directory**. A publisher lists a school, attaches courses to it, and users leave public reviews. That is useful, and it works — but it describes a bootcamp from the outside.

It says nothing about what happens _inside_ one.

| Question the API can answer today         | Question it cannot                                |
| ----------------------------------------- | ------------------------------------------------- |
| Which bootcamps exist near this zip code? | Who applied to this cohort, and who got in?       |
| What courses does this school offer?      | Who passed the technical assessment?              |
| What do people rate this bootcamp?        | Who is behind on assignments right now?           |
| Who published this listing?               | Which submissions are waiting on a mentor review? |
|                                           | Is this student ready to graduate?                |
|                                           | Who has finished interview prep?                  |

The gap is the **student journey**. Everything between "I want to apply" and "I got hired" is invisible to the system, which means it is invisible to the people running the bootcamp.

---

## 3. What We Are Building

A **lifecycle management platform**: one system of record for the entire student journey, with an explicit stage model, enforced progression rules, and role-appropriate views for everyone involved.

### The journey

| #   | Stage                | What happens                                       | Who owns it            |
| --- | -------------------- | -------------------------------------------------- | ---------------------- |
| 1   | **Application**      | Student applies and demonstrates basic eligibility | Student → Instructor   |
| 2   | **Assessment**       | Technical test or interview                        | Instructor / Evaluator |
| 3   | **Onboarding**       | Tools, expectations, schedule, agreement           | Student → Instructor   |
| 4   | **Training**         | Lessons and workshops, attendance tracked          | Instructor             |
| 5   | **Assignments**      | Practical exercises, submitted and graded          | Student → Instructor   |
| 6   | **Projects**         | Real-world applications built and delivered        | Student                |
| 7   | **Code reviews**     | Mentor feedback on submitted work                  | Mentor                 |
| 8   | **Final evaluation** | Panel assesses acquired skills                     | Instructor / Panel     |
| 9   | **Career support**   | Resume, portfolio, interview prep, placement       | Career coach           |

Every student sits in exactly one stage at a time. Moving forward requires satisfying a **gate** — a rule the system enforces, not a habit staff must remember.

---

## 4. Why This Matters

### For bootcamp operators

Running a cohort today means stitching together a spreadsheet, a form tool, a chat channel, a code host, and an email thread. The cost is not the tools — it is the **invisible drop-offs**. A student quietly stops submitting in week 4 and nobody notices until the final evaluation. An application sits unreviewed for two weeks. A mentor's review queue is full but nobody knows it.

A lifecycle platform makes those states **visible and actionable**. The funnel tells you where you lose people. The queues tell you what needs doing. The gates stop students advancing on credit they have not earned.

### For instructors and mentors

Less administration, more teaching. Grading, attendance, and review queues live in one place with clear ownership and turnaround expectations. No more "did anyone look at this yet?"

### For students

Clarity. There is always an answer to _where am I, what is next, what is due, and what feedback do I have_. Progress is legible instead of guessed.

### For the business

The outcomes that matter — conversion, completion, placement — become measurable instead of anecdotal. That is the difference between "we think the program works" and "we can prove where it works and where it does not."

---

## 5. Core Capabilities

### 5.1 Cohort management

A bootcamp is a brand; a **cohort** is a scheduled run of it. Cohorts carry dates, capacity, staff, curriculum, and — critically — **their own policy settings**: minimum attendance, passing grade, late-submission rules, review turnaround targets. Different programs enforce different standards without engineering changes.

### 5.2 A gated, auditable pipeline

Progression is not a status field someone edits. Each transition checks a gate:

- Assessment → Onboarding requires a **passed** assessment.
- Training → Assignments requires **minimum attendance**.
- Assignments → Projects requires all required work **graded and passing**.
- Code reviews → Final evaluation requires **no open change requests**.
- Final evaluation → Career support requires a **published recommendation**.
- Career support → Graduated requires resume, portfolio, and a mock interview.

Every transition is recorded with who, when, and why. An admin can override, but only with a written reason. Nothing is silently rewritten.

### 5.3 Role-appropriate workspaces

| Role                  | Primary view                                     |
| --------------------- | ------------------------------------------------ |
| **Student**           | My progress, what's due, my feedback             |
| **Instructor**        | My cohort, who's behind, what needs grading      |
| **Mentor**            | My review queue and SLA                          |
| **Career coach**      | Who is placement-ready, what prep is outstanding |
| **Publisher / Admin** | Funnel health, outcomes, configuration           |

Everyone sees what they need and nothing they should not. Student scores and reviews are private by default.

### 5.4 Work that carries context

Assignments, projects, and code reviews are linked, not scattered. A mentor reviewing a project submission sees the brief, the milestone history, and prior comments. An instructor grading an assignment sees past attempts and the rubric. Feedback stops getting lost between tools.

### 5.5 Reporting that answers operational questions

- **Funnel** — how many students at each stage, and where they exit.
- **Engagement** — attendance trends, on-time submission rates.
- **Turnaround** — grading and review latency, SLA breaches.
- **Outcomes** — graduation and placement rates.

---

## 6. Design Principles

1. **Gates over guidelines.** If a rule matters, the system enforces it. Policy lives in configuration, not in tribal knowledge.
2. **Every state change is attributable.** Who did it, when, and why — always recoverable.
3. **Privacy by default.** Students cannot see each other's work or scores. Internal notes stay internal.
4. **Backwards compatible.** The existing directory endpoints keep working. The lifecycle is additive.
5. **Configurable, not bespoke.** Attendance thresholds, pass marks, attempt limits, and late policies are per-cohort settings.
6. **Operational first.** Every screen and endpoint exists because somebody has to act on it.

---

## 7. Scope

### In scope

Cohorts, enrollments, applications, assessments, onboarding, sessions and attendance, assignments and grading, projects, code reviews, final evaluation, career support, audit trail, analytics, notifications.

### Out of scope for v1

Payments and tuition, video hosting and live-class infrastructure, full LMS content authoring, plagiarism detection, a job marketplace, and client applications (this is an API).

---

## 8. How We Will Measure Success

| Question                                | Metric                                      |
| --------------------------------------- | ------------------------------------------- |
| Are we attracting the right applicants? | Application → enrollment conversion         |
| Is our assessment fair?                 | Assessment pass rate                        |
| Do students finish?                     | Time-to-graduation, stage drop-off          |
| Is the work getting done?               | On-time submission rate                     |
| Is feedback fast enough?                | Grading and review turnaround, SLA breach % |
| Does the program work?                  | Placement rate of graduates                 |

Baselines get set in the first cohort, then tracked per cohort after that.

---

## 9. Delivery Approach

Shipped in **seven phases**, each behind a feature flag, each ending in a demonstrable milestone:

| Phase           | Milestone                                              |
| --------------- | ------------------------------------------------------ |
| 0 — Foundations | Roles, cohorts, enrollments, audit trail               |
| 1 — Funnel      | An applicant can be accepted into a cohort             |
| 2 — Delivery    | A student can complete onboarding and training         |
| 3 — Grading     | A student can submit and be graded                     |
| 4 — Quality     | A student can ship a project and receive mentor review |
| 5 — Outcomes    | A student can be evaluated, coached, and graduated     |
| 6 — Insights    | Dashboards, notifications, full documentation          |

Each phase is independently useful. The lifecycle never ships half-built and unusable.

---

## 10. Open Decisions

These shape the product and should be settled before Phase 1:

1. Can a publisher run many bootcamps, or do we need an organization layer above bootcamps?
2. Team projects — day one, or later?
3. How many assessment retakes are allowed, and does a retake reset the stage?
4. What grading scale do we standardise on — points, percentage, or letter grade?
5. Can a cohort's curriculum change mid-run?
6. Late submissions — hard cut-off, grace period, or penalty?
7. How are mentors assigned to reviews — manually, round-robin, or by load?
8. How long do we retain applications, resumes, and audit logs?

See the PRD for the full list and their technical implications.

---

## 11. Document Map

| Document                                                   | Purpose                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------- |
| **PRODUCT_OVERVIEW.md** (this file)                        | What the product is and why                              |
| [PRD_BOOTCAMP_LIFECYCLE.md](./PRD_BOOTCAMP_LIFECYCLE.md)   | Requirements, data model, endpoints, acceptance criteria |
| [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md)                     | Architecture and technical design                        |
| [PROJECT_FLOW.md](./PROJECT_FLOW.md)                       | Request lifecycle and ERD                                |
| [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md)             | Directory layout                                         |
| [API_REFERENCE.md](./API_REFERENCE.md)                     | Endpoint reference                                       |
| [SETUP_AND_CONFIGURATION.md](./SETUP_AND_CONFIGURATION.md) | Local setup and environment                              |
| [swagger.json](./swagger.json)                             | OpenAPI spec, served at `/docs`                          |
