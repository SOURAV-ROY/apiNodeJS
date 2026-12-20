# Database Schema

| Field | Value |
| --- | --- |
| System | bootcamp-api (`apiNodeJS`) |
| Document version | 1.0 |
| Status | Sections 1–7 implemented and verified · Sections 8–9 proposed, not yet built |
| Owner | SOURAV ROY |
| Last updated | 2026-12-20 |
| Database | MongoDB (Mongoose 9.9.1 · driver 7.5.0) |
| Companion docs | [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) · [PROJECT_FLOW.md](./PROJECT_FLOW.md) · [API_REFERENCE.md](./API_REFERENCE.md) · [DEPENDENCIES.md](./DEPENDENCIES.md) |

> **How to read this.** Sections 1–7 document the schema **as it exists**, read from `models/*.js` and cross-checked against the live `bnodeapi` database (collections, indexes, and real document shapes). Sections 8–9 are **[PROPOSED]** lifecycle collections. Claims marked **[VERIFIED]** were confirmed by executing against MongoDB, not by reading code.

---

## Table of Contents

**Implemented**
1. [Overview](#1-overview)
2. [`users`](#2-users)
3. [`bootcamps`](#3-bootcamps)
4. [`courses`](#4-courses)
5. [`reviews`](#5-reviews)
6. [`sessions`](#6-sessions)
7. [Cross-cutting behaviour](#7-cross-cutting-behaviour)

**Proposed**
8. [Lifecycle collections](#8-lifecycle-collections) **[PROPOSED]**
9. [Lifecycle indexes](#9-lifecycle-indexes) **[PROPOSED]**

10. [Schema issues found](#10-schema-issues-found)
11. [Verification performed](#11-verification-performed)

---

## 1. Overview

### 1.1 Collection inventory

Live `bnodeapi` database:

| Collection | Model file | Docs (local) | Purpose |
| --- | --- | --- | --- |
| `users` | `models/UserModel.js` | 16 | Accounts, auth, roles |
| `bootcamps` | `models/BootcampModel.js` | 4 | Bootcamp listings with geocoded location |
| `courses` | `models/CourseModel.js` | 9 | Courses belonging to a bootcamp |
| `reviews` | `models/ReviewModel.js` | 8 | Public user reviews of a bootcamp |
| `sessions` | *(connect-mongo)* | 0 | Express session store |

`models/index.js` exports exactly four models: `Bootcamp`, `Course`, `Review`, `User`. **A new model is invisible until registered there.**

### 1.2 Entity relationships

```mermaid
erDiagram
    USER ||--o{ BOOTCAMP : "publishes"
    USER ||--o{ COURSE : "creates"
    USER ||--o{ REVIEW : "writes"
    BOOTCAMP ||--o{ COURSE : "offers"
    BOOTCAMP ||--o{ REVIEW : "receives"

    USER {
        ObjectId _id PK
        string name
        string email UK
        string password "select:false"
        string role "user|publisher|admin"
        string resetPasswordToken "select:false"
        date resetPasswordExpire "select:false"
    }

    BOOTCAMP {
        ObjectId _id PK
        string name
        string slug "NOT unique"
        string description
        string website
        string phone
        string email
        string address "transient - never persisted"
        object location "GeoJSON Point"
        array careers
        number averageRating "derived"
        number averageCost "derived"
        string photo
        boolean housing
        boolean jobAssistance
        boolean jobGuarantee
        boolean acceptGi
        ObjectId user FK
        date createdAt
        date updatedAt
    }

    COURSE {
        ObjectId _id PK
        string title
        string description
        string weeks "String, not Number"
        number tuition
        string minimumSkill
        boolean scholarshipsAvailable "plural"
        ObjectId bootcamp FK
        ObjectId user FK
        date createdAt
        date updatedAt
    }

    REVIEW {
        ObjectId _id PK
        string title
        string text
        number rating "1-10"
        ObjectId bootcamp FK
        ObjectId user FK
        date createdAt
        date updatedAt
    }
```

### 1.3 Referential integrity

MongoDB has no foreign keys. Every `ObjectId` reference below is **unvalidated at the database level** — Mongoose `ref` only enables `.populate()`, it does not enforce existence.

| Reference | On parent delete | Result |
| --- | --- | --- |
| `Course.bootcamp → Bootcamp` | **Cascaded** — `pre("deleteOne")` removes all courses | Clean |
| `Review.bootcamp → Bootcamp` | **Not cascaded** | Orphaned reviews **[VERIFIED — live DB has 0 orphans only because no bootcamp has been deleted]** |
| `Bootcamp.user → User` | **Not cascaded** | Orphaned bootcamps |
| `Course.user → User` | **Not cascaded** | Orphaned courses |
| `Review.user → User` | **Not cascaded** | Orphaned reviews |

Deleting a user leaves their bootcamps, courses, and reviews behind with dangling `user` references. Those documents remain publicly readable.

### 1.4 Index summary

Live indexes, confirmed against the running database:

| Collection | Index | Keys | Unique |
| --- | --- | --- | --- |
| `users` | `email_1` | `{ email: 1 }` | **Yes** |
| `bootcamps` | `location.coordinates_2dsphere` | `{ location.coordinates: "2dsphere" }` | No |
| `bootcamps` | `user_1` | `{ user: 1 }` | No |
| `courses` | `bootcamp_1` | `{ bootcamp: 1 }` | No |
| `courses` | `user_1` | `{ user: 1 }` | No |
| `reviews` | `bootcamp_1` | `{ bootcamp: 1 }` | No |
| `reviews` | `user_1` | `{ user: 1 }` | No |
| `reviews` | `bootcamp_1_user_1` | `{ bootcamp: 1, user: 1 }` | **Yes** |
| `sessions` | `expires_1` | `{ expires: 1 }` | TTL, `expireAfterSeconds: 0` |

Every collection also has the default `_id_` index.

**Notably absent:** there is **no index on `bootcamps.slug`**, despite `slug` being a URL-facing field. See §10.2.

---

## 2. `users`

**Model:** `models/UserModel.js` · **Collection:** `users`

### 2.1 Fields

| Field | Type | Required | Default | Constraints |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | Primary key |
| `name` | String | **Yes** | — | — |
| `email` | String | **Yes** | — | `unique: true`; regex `/^\w+@[a-zA-Z_]+?\.[a-zA-Z]{2,3}$/` |
| `role` | String | No | `"user"` | `enum: ["user", "publisher", "admin"]` |
| `password` | String | **Yes** | — | `minlength: 6`, `select: false`, bcrypt-hashed |
| `resetPasswordToken` | String | No | — | `select: false`, SHA-256 hex |
| `resetPasswordExpire` | Date | No | — | `select: false`, +10 min from issue |
| `__v` | Number | auto | `0` | Mongoose version key |

### 2.2 Timestamps — **missing**

```js
{
  timestamp: true,   // ← typo: should be "timestamps"
}
```

`timestamp` is not a recognised Mongoose option, so it is **silently ignored**. Live documents confirm it:

```
USER keys: _id, name, email, role, password, __v
has createdAt? false | has updatedAt? false
```

**[VERIFIED]** No user document has `createdAt` or `updatedAt`. There is no way to answer "when was this account created?" — which matters for audit, GDPR, and cohort analytics. Every other model has working timestamps.

### 2.3 Hooks

| Hook | Behaviour |
| --- | --- |
| `pre("save")` | Skips if `!this.isModified("password")`; otherwise `bcrypt.genSalt(10)` → `bcrypt.hash`. Salt rounds are hardcoded |

### 2.4 Methods

| Method | Behaviour |
| --- | --- |
| `getSignedJwtToken()` | `jwt.sign({ id, name }, JWT_SECRET, { expiresIn: JWT_EXPIRE })` |
| `matchPassword(entered)` | `bcrypt.compare` against the stored hash |
| `getResetPasswordToken()` | Generates 20 random bytes as hex; stores the **SHA-256 hash**; sets `resetPasswordExpire` to +10 minutes; returns the **unhashed** token for emailing |

### 2.5 `select: false` semantics

`password`, `resetPasswordToken`, and `resetPasswordExpire` are excluded from queries by default. Code that needs them must opt in:

```js
await User.findOne({ email }).select("+password");   // login
await User.findById(req.user.id).select("+password"); // update password
```

Note that `protect` uses `.lean()` on a default projection, so `req.user` never contains the password — confirmed in `middleware/auth.js`.

### 2.6 The email regex is too strict

```js
/^\w+@[a-zA-Z_]+?\.[a-zA-Z]{2,3}$/
```

This rejects addresses that are perfectly valid:

| Address | Accepted? |
| --- | --- |
| `user@example.com` | Yes |
| `user@example.co.uk` | **No** — two dots after `@` |
| `user@sub.example.com` | **No** — subdomain |
| `first.last@example.com` | **No** — dot in local part |
| `user+tag@example.com` | **No** — plus addressing |
| `user@example.io` | Yes |
| `user@example.info` | **No** — 4-char TLD |

The Joi validator on `POST /auth/register` is more permissive, so a user can pass API validation and then fail at the model layer with a `ValidationError`. `first.last@company.com` is a common real address and will not register.

---

## 3. `bootcamps`

**Model:** `models/BootcampModel.js` · **Collection:** `bootcamps`

### 3.1 Fields

| Field | Type | Required | Default | Constraints |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | Primary key |
| `name` | String | **Yes** | — | `trim: true`, `maxlength: 100` |
| `slug` | String | No | derived | Set by `pre("save")` — **no index, not unique** |
| `description` | String | **Yes** | — | `maxlength: 500` |
| `website` | String | No | — | URL regex |
| `phone` | String | No | — | `maxlength: 20` |
| `email` | String | No | — | **No validation** — `match` is commented out |
| `address` | String | **Yes** | — | **Transient** — deleted after geocoding, never persisted |
| `location` | Object | No | — | GeoJSON Point, see §3.3 |
| `careers` | [String] | **Yes** | — | `enum`: `Web Development`, `Mobile Development`, `UI/UX`, `Data Science`, `Business`, `Other` |
| `averageRating` | Number | No | — | `min: 1`, `max: 10` — **derived**, see §3.5 |
| `averageCost` | Number | No | — | **Derived**, see §3.5 |
| `photo` | String | No | `"no-photo jpg"` | Filename only |
| `housing` | Boolean | No | `false` | — |
| `jobAssistance` | Boolean | No | `false` | — |
| `jobGuarantee` | Boolean | No | `false` | — |
| `acceptGi` | Boolean | No | `false` | — |
| `user` | ObjectId | **Yes** | — | `ref: "User"`, `index: true` |
| `createdAt` / `updatedAt` | Date | auto | — | `timestamps: true` |

Schema options: `toJSON: { virtuals: true }`, `toObject: { virtuals: true }`, `timestamps: true`.

### 3.2 The `address` field is transient

`address` is declared `required: true`, but the geocoding hook **unsets it** before persistence:

```js
this.location = { type: "Point", coordinates: [...], ... };
this.address = undefined;   // "Do not save address in DB"
```

Live documents confirm it **[VERIFIED]**:

```
has address field? false
address exists: 0 of 4
```

**This creates a real hazard.** If geocoding fails or returns no result, the hook returns early **without** unsetting `address`:

```js
if (!loc || !loc.length) {
  console.log(`Geocode returned no result for: ${this.address}`.yellow);
  return;                    // ← address is NOT cleared here
}
```

So `address` survives into the database whenever geocoding fails. The consequence on the next update:

```
VALIDATION FAILED: Bootcamp validation failed: address: Please Add Address
```

**[VERIFIED]** — an existing bootcamp whose geocode failed cannot be updated at all, because `PUT /bootcamps/:id` re-runs the full schema and `address` is required but absent. The bootcamp becomes uneditable. The `locationiq` provider rate-limits aggressively (see `utils/geocoder.js`), so this is a realistic failure path, not a theoretical one.

### 3.3 `location` — GeoJSON Point

| Sub-field | Type | Notes |
| --- | --- | --- |
| `location.type` | String | `enum: ["Point"]` |
| `location.coordinates` | [Number] | `[longitude, latitude]` — **longitude first**. `index: "2dsphere"` |
| `location.formattedAddress` | String | From geocoder |
| `location.street` | String | From `loc[0].streetName` |
| `location.city` | String | |
| `location.state` | String | From `loc[0].stateCode` |
| `location.zipcode` | String | |
| `location.country` | String | From `loc[0].countryCode` |

Live example **[VERIFIED]**:

```json
{
  "type": "Point",
  "coordinates": [-71.1038666, 42.3508609],
  "formattedAddress": "Alan & Sherry Leventhal Center, 233, Bay State Road, Fenway, Boston, Suffolk County, Massachusetts, 02215, USA",
  "street": "Bay State Road",
  "city": "Boston",
  "zipcode": "02215",
  "country": "US"
}
```

**`location.state` is absent in all 4 live documents** **[VERIFIED]**. The `locationiq` provider does not return `stateCode` for these addresses, so the field is never populated. Any client or query relying on `location.state` will find nothing. `docs/API_REFERENCE.md` documents `?location.state=MA` as a supported filter — in practice it returns zero results.

### 3.4 Hooks and virtuals

| Type | Name | Behaviour |
| --- | --- | --- |
| `pre("save")` | slugify | `slugify(this.name, { lower: true })` — runs on **every** save, including updates |
| `pre("save")` | geocode | Serialised + retried geocode of `address` into `location`; clears `address` on success only |
| `pre("deleteOne")` | cascade | `{ document: true, query: false }` — deletes all courses for this bootcamp |
| `virtual` | `courses` | Reverse populate: `ref: "Course"`, `localField: "_id"`, `foreignField: "bootcamp"`, `justOne: false` |

The cascade is a **document** middleware, so it fires only for `bootcamp.deleteOne()` — not `Bootcamp.deleteOne({...})`, `findByIdAndDelete`, or `deleteMany`. The controller uses the document form (`controllers/bootcampsController.js:156`), so the cascade works today. **[VERIFIED]** — deleting a bootcamp removes its courses.

**The slug hook overwrites on rename.** Saving a bootcamp after changing its `name` regenerates the slug. Any external link using the old slug breaks. There is no `isModified("name")` guard.

### 3.5 Derived fields

| Field | Source | Recalculated on |
| --- | --- | --- |
| `averageRating` | `$avg` of `Review.rating` for this bootcamp | `Review` `post("save")` **and** `post("deleteOne")` |
| `averageCost` | `$avg` of `Course.tuition`, rounded up to nearest 10 | `Course` `post("save")` **and** `post("deleteOne")` |

Both use `$unset` when the last child is removed, so the field disappears rather than going stale.

**[VERIFIED]** by executing against MongoDB:

```
after 2 reviews (10,4)          -> averageRating: 7
after deleting the 4-star review -> averageRating: 10     ✓ recalculated

after 2 courses (10000,20000)    -> averageCost: 15000
after deleting 20000 course      -> averageCost: 10000    ✓ recalculated
after deleting last course       -> averageCost: undefined ✓ cleared
```

> **Correction to earlier docs.** `docs/API_REFERENCE.md` previously stated that deleting a review did *not* recalculate `averageRating`. That was wrong — there is a `post("deleteOne")` hook, and it works. The claim has been corrected in `API_REFERENCE.md` and `PROJECT_FLOW.md`.

Both statics swallow errors in a `catch` that only `console.log`s. If the recalculation fails, the bootcamp keeps a stale value and no request fails — a silent inconsistency.

### 3.6 `careers` enum placement is wrong

```js
careers: {
  type: [String],
  required: true,
  enum: [ "Web Development", ... ],   // ← applies to the ARRAY, not the elements
},
```

`enum` on an array-typed path validates the array itself against the enum, not its elements. Mongoose treats `enum` on `[String]` as applying to members in practice, so validation does work — but the Joi validator (`utils/validators/bootcampValidator.js`) is the layer actually enforcing it. Relying on the schema for this is fragile.

### 3.7 The `photo` default is malformed

```js
photo: { type: String, default: "no-photo jpg" }
```

Missing the dot. Live documents confirm **[VERIFIED]**: `photo: "no-photo jpg"`. A client building `uploads/<photo>` produces `uploads/no-photo jpg` — a broken URL, not a placeholder. Should be `"no-photo.jpg"`.

---

## 4. `courses`

**Model:** `models/CourseModel.js` · **Collection:** `courses`

### 4.1 Fields

| Field | Type | Required | Default | Constraints |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | Primary key |
| `title` | String | **Yes** | — | `trim: true` |
| `description` | String | **Yes** | — | — |
| `weeks` | String | **Yes** | — | **String, not Number** |
| `tuition` | Number | **Yes** | — | — |
| `minimumSkill` | String | **Yes** | — | `enum: ["beginner", "intermediate", "advanced"]` |
| `scholarshipsAvailable` | Boolean | No | `false` | **Plural** — see §4.3 |
| `bootcamp` | ObjectId | **Yes** | — | `ref: "Bootcamp"`, `index: true` |
| `user` | ObjectId | **Yes** | — | `ref: "User"`, `index: true` |
| `createdAt` / `updatedAt` | Date | auto | — | `timestamps: true` |

### 4.2 `weeks` is a String

Confirmed live **[VERIFIED]**: `course weeks type: string`. A course of 12 weeks is stored as `"12"`.

Consequences: sorting is lexicographic (`"8" > "12"`), and range queries like `?weeks[gte]=8` compare strings. The field cannot be aggregated numerically without `$toInt`.

### 4.3 `scholarshipsAvailable` — schema/validator mismatch

| Layer | Field name |
| --- | --- |
| `models/CourseModel.js:27` | `scholarshipsAvailable` (plural) |
| `utils/validators/courseValidator.js` | `scholarshipAvailable` (singular) |
| `docs/API_REFERENCE.md` examples | `scholarshipAvailable` (singular) |

Mongoose silently drops unknown fields, so a value sent as `scholarshipAvailable` passes Joi validation and is then **discarded** — the field keeps its `false` default. No error is raised. Live data has `scholarshipsAvailable: true` **[VERIFIED]**, so the correct name is the plural one.

### 4.4 Statics and hooks

| Type | Name | Behaviour |
| --- | --- | --- |
| `static` | `getAverageCost(bootcampId)` | `$match` on bootcamp → `$group` `$avg: "$tuition"` → writes `Math.ceil(avg / 10) * 10` to the bootcamp; `$unset` when no courses remain |
| `post("save")` | — | Calls `getAverageCost(this.bootcamp)` |
| `post("deleteOne")` | — | Calls `getAverageCost(this.bootcamp)` — `{ document: true, query: false }` |

Note the rounding: `Math.ceil(avg / 10) * 10` rounds **up** to the nearest 10, so 10,001 becomes 10,010. `getAverageRating` uses a different rule (3 decimal places, no rounding to a step) — the two derived fields are inconsistent in precision.

### 4.5 No uniqueness constraint

Nothing prevents two courses with the same title in the same bootcamp, or duplicate `(bootcamp, title)` pairs. No compound index exists beyond the two single-field foreign keys.

---

## 5. `reviews`

**Model:** `models/ReviewModel.js` · **Collection:** `reviews`

### 5.1 Fields

| Field | Type | Required | Default | Constraints |
| --- | --- | --- | --- | --- |
| `_id` | ObjectId | auto | — | Primary key |
| `title` | String | **Yes** | — | `trim: true`, `maxlength: 100` |
| `text` | String | **Yes** | — | — |
| `rating` | Number | **Yes** | — | `min: 1`, `max: 10` |
| `bootcamp` | ObjectId | **Yes** | — | `ref: "Bootcamp"`, `index: true` |
| `user` | ObjectId | **Yes** | — | `ref: "User"`, `index: true` |
| `createdAt` / `updatedAt` | Date | auto | — | `timestamps: true` |

### 5.2 Compound unique index

```js
ReviewSchema.index({ bootcamp: 1, user: 1 }, { unique: true });
```

Confirmed live **[VERIFIED]**: `bootcamp_1_user_1 UNIQUE`.

This is the **only** constraint in the schema that enforces a business rule at the database level — one review per user per bootcamp. A duplicate insert returns error code `11000`, which `middleware/error.js` translates to `400 "Duplicate field value entered"`.

> The two single-field indexes (`bootcamp_1`, `user_1`) are **redundant** with the compound index for `bootcamp`-leading queries. `{ bootcamp: 1, user: 1 }` already serves queries filtering on `bootcamp` alone. The `user_1` index is still useful for "my reviews". `bootcamp_1` is a candidate for removal.

### 5.3 Statics and hooks

| Type | Name | Behaviour |
| --- | --- | --- |
| `static` | `getAverageRating(bootcampId)` | `$avg` of `rating` → rounded to 3 decimals → written to the bootcamp; `$unset` when none remain |
| `post("save")` | — | Calls `getAverageRating(this.bootcamp)` |
| `post("deleteOne")` | — | Calls `getAverageRating(this.bootcamp)` |

### 5.4 Reviews are public feedback, not assessment

`reviews` is a public rating system. It must **not** be reused for mentor code reviews or grading — that would break existing clients and conflate two different domains. Lifecycle code reviews live at `/api/v1/code-reviews` in the proposed `codeReviews` collection (§8).

---

## 6. `sessions`

**Created by** `connect-mongo`, not a Mongoose model. **Collection:** `sessions` · 0 documents locally.

Configured in `index.js`:

```js
sessionOptions.store = MongoStore.create({
  mongoUrl: process.env.MONGO_URI,
  collectionName: "sessions",
  // ...
});
```

Live indexes **[VERIFIED]**:

| Index | Keys | Options |
| --- | --- | --- |
| `_id_` | `{ _id: 1 }` | — |
| `expires_1` | `{ expires: 1 }` | `expireAfterSeconds: 0` (TTL) |

The TTL index lets MongoDB expire sessions automatically. The store is used in all environments except `test` — `index.js` only attaches it when `NODE_ENV !== "test"` and `MONGO_URI` is set, falling back to the in-memory store otherwise.

Session options: `resave: false`, `saveUninitialized: false`, `proxy: true`, cookie `maxAge` 14 days, `secure` in production.

---

## 7. Cross-cutting behaviour

### 7.1 Hooks that mutate other documents

| Hook | Writes to | Triggered by |
| --- | --- | --- |
| `Bootcamp.pre("save")` | Own `slug`, `location`, `address` | Every bootcamp save |
| `Bootcamp.pre("deleteOne")` | Deletes `Course` documents | `bootcamp.deleteOne()` (document form only) |
| `Course.post("save")` | `Bootcamp.averageCost` | Course create/update |
| `Course.post("deleteOne")` | `Bootcamp.averageCost` | `course.deleteOne()` (document form only) |
| `Review.post("save")` | `Bootcamp.averageRating` | Review create/update |
| `Review.post("deleteOne")` | `Bootcamp.averageRating` | `review.deleteOne()` (document form only) |
| `User.pre("save")` | Own `password` | User save when password modified |

**None of these run in a transaction.** If a `post("save")` hook fails mid-way, the source document is already committed and the derived field is left stale. The statics swallow errors with `console.log`, so a failure is invisible to the caller.

### 7.2 Document vs query middleware

The cascade and recalculation hooks are registered as **document** middleware:

```js
{ document: true, query: false }
```

They fire for `doc.deleteOne()` but **not** for:

- `Model.deleteOne({ ... })`
- `Model.deleteMany({ ... })`
- `Model.findByIdAndDelete(id)`
- `Model.findOneAndDelete({ ... })`

The controllers use the document form, so the current behaviour is correct. But `seeder.js` uses `deleteMany` — teardown bypasses all cascades, which is intended there. Any future code that deletes with a query method will silently skip cascades.

`Bootcamp.pre("deleteOne")` was registered with the options object, so it will not fire on query deletes either.

### 7.3 Connection settings

`db/db.js`:

```js
mongoose.set("strictQuery", false);
mongoose.set("strictPopulate", false);
```

- **`strictQuery: false`** — filters on fields not in the schema are **not** stripped. `?nonexistentField=x` reaches MongoDB and returns nothing rather than being ignored. This makes `advancedResults` pass arbitrary client filters straight to the database.
- **`strictPopulate: false`** — populating a path not defined in the schema does not throw. Convenient, but it removes a class of typo detection.

### 7.4 The `__v` version key

Every model has `__v` enabled (Mongoose default). It is **not** used for optimistic concurrency anywhere — no controller calls `.save()` with a version check. It is inert overhead. Live documents carry `__v: 0` **[VERIFIED]**.

The proposed `Enrollment` model uses `version` deliberately for concurrency (§8), which is different from this.

### 7.5 Virtual `id`

`Bootcamp` sets `toJSON: { virtuals: true }` and `toObject: { virtuals: true }`, so serialised bootcamps include both `_id` and a duplicate `id` string. `Course`, `Review`, and `User` do not enable virtuals, so they return `_id` only. **Inconsistent response shapes across collections.**

### 7.6 Schema-level validation vs Joi

Two independent validation layers:

| Layer | Enforces | Runs |
| --- | --- | --- |
| Joi (`utils/validators/`) | Request shape, enums, lengths, custom rules | Before the controller |
| Mongoose schema | Types, `required`, `enum`, `min`/`max`, `maxlength`, regex | On `.save()` / `.validate()` |

They disagree in places:

| Field | Joi | Mongoose | Effect |
| --- | --- | --- | --- |
| `User.password` | 6+ chars with upper, lower, digit, special | `minlength: 6` only | `POST /users` (admin) accepts `123456`; `/auth/register` does not |
| `User.email` | Permissive email | Strict regex | Addresses valid per Joi fail at the model layer |
| `Course.scholarshipsAvailable` | `scholarshipAvailable` | `scholarshipsAvailable` | **Value silently dropped** |
| `Bootcamp.email` | Valid email | **None** (commented out) | Model accepts anything |

---

## 8. Lifecycle collections **[PROPOSED]**

Not implemented. Field lists and design rationale: [PRD_BOOTCAMP_LIFECYCLE.md §6](./PRD_BOOTCAMP_LIFECYCLE.md). This section covers the schema-level decisions.

### 8.1 Inventory

15 new collections, bringing the total to 20:

| Collection | Stage | Parent | Key unique index |
| --- | --- | --- | --- |
| `cohorts` | — | `Bootcamp` | `(bootcamp, slug)` |
| `enrollments` | **spine** | `Cohort` + `User` | `(user, cohort)` |
| `applications` | 1 | `Cohort` + `User` | `(user, cohort)` |
| `assessments` | 2 | `Application` | — |
| `onboardings` | 3 | `Enrollment` | `(enrollment)` |
| `sessions` *(lifecycle)* | 4 | `Cohort` | — |
| `attendances` | 4 | `Session` + `User` | `(session, user)` |
| `assignments` | 5 | `Cohort` | — |
| `submissions` | 5 | `Assignment` + `User` | `(assignment, user, attempt)` |
| `projects` | 6 | `Cohort` | — |
| `projectsubmissions` | 6 | `Project` + `User` | `(project, user)` |
| `codereviews` | 7 | polymorphic | — |
| `finalevaluations` | 8 | `Enrollment` | `(enrollment)` |
| `careersupports` | 9 | `Enrollment` | `(enrollment)` |
| `auditlogs` | — | — | — |

> **Name collision.** The existing `sessions` collection belongs to `connect-mongo` (Express session store). The lifecycle's Stage 4 "sessions" (lessons/workshops) must use a different collection name — `classsessions` or `trainingsessions` — or `connect-mongo` will overwrite or collide with it. This is not yet resolved in the PRD.

### 8.2 The `Enrollment` spine

Every stage hangs off `Enrollment`, not `User`. A student can attend two cohorts; a user can apply without enrolling.

```mermaid
erDiagram
    COHORT ||--o{ ENROLLMENT : has
    USER ||--o{ ENROLLMENT : enrolls
    ENROLLMENT ||--|| ONBOARDING : has
    ENROLLMENT ||--|| FINALEVALUATION : has
    ENROLLMENT ||--|| CAREERSUPPORT : has
    ENROLLMENT ||--o{ ATTENDANCE : aggregates
    ENROLLMENT ||--o{ SUBMISSION : aggregates
    ENROLLMENT ||--o{ CODREVIEW : aggregates

    ENROLLMENT {
        ObjectId _id PK
        ObjectId user FK "unique with cohort"
        ObjectId cohort FK "unique with user"
        string currentStage "10 ordered stages"
        string status "active|paused|withdrawn|rejected|graduated|dropped"
        array stageHistory "from,to,changedBy,reason,changedAt"
        number progressPercent "cached, derived"
        number version "optimistic concurrency"
        date graduatedAt
        date createdAt
        date updatedAt
    }
```

| Field | Notes |
| --- | --- |
| `currentStage` | One of: `application`, `assessment`, `onboarding`, `training`, `assignments`, `projects`, `code_reviews`, `final_evaluation`, `career_support`, `graduated` |
| `status` | Off-ramp states are statuses, not stages — `rejected` and `dropped` are terminal |
| `stageHistory[]` | Append-only. Never rewritten, including on rollback |
| `progressPercent` | **Cache**, not source of truth. Gates always re-evaluate from raw records |
| `version` | Mongoose optimistic concurrency for read-modify-write paths |

### 8.3 Immutability

Two collections must not allow in-place edits after a state change:

| Collection | Immutable after | Correction mechanism |
| --- | --- | --- |
| `submissions` | `status === "graded"` | New revision record with `supersedes` ref |
| `finalevaluations` | `status === "published"` | New revision record |

Without this, "who changed this grade" is unanswerable and the audit trail cannot be trusted. This is enforced in the service layer, not the schema — MongoDB has no column-level immutability.

### 8.4 `CodeReview` polymorphic target

```js
targetType: { type: String, enum: ["submission", "project_submission"] },
targetId:   { type: ObjectId }   // no ref — polymorphic
```

Two alternatives were considered:

| Option | Trade-off |
| --- | --- |
| **Polymorphic (chosen)** | One collection, one mentor queue, one review API. **No referential integrity** |
| Two collections | Referential integrity, but duplicated queue logic and a split mentor view |

The mentor queue is the primary read pattern and must be a single query, so polymorphism wins. The integrity cost is mitigated by controller-level existence checks and a reconciliation job for orphans — the same class of problem §1.3 describes for the existing references, but now deliberate rather than accidental.

### 8.5 `Cohort.settings` — policy in data, not code

```js
settings: {
  minAttendancePercent: { type: Number, default: 80, min: 0, max: 100 },
  passPercent:            { type: Number, default: 60, min: 0, max: 100 },
  maxSubmissionAttempts:  { type: Number, default: 3, min: 1 },
  allowLateSubmissions:   { type: Boolean, default: true },
  reviewSlaHours:         { type: Number, default: 48, min: 1 },
}
```

Gates resolve thresholds through `services/lifecycle/policies.js`, which applies these defaults. Different cohorts enforce different standards without code changes.

### 8.6 `AuditLog` — append-only

```js
{
  actor, actorRole, action,
  entityType, entityId,
  before, after,           // PII-redacted snapshots
  reason, ip, userAgent, createdAt
}
```

**No update or delete route exists.** It participates in the caller's transaction, so a mutation and its audit entry commit together or not at all. Retention is an open question (§10.4) — a TTL index on `createdAt` is likely once decided.

### 8.7 Changes to existing schemas

| Model | Change | Risk |
| --- | --- | --- |
| `User` | `role` enum += `student`, `instructor`, `mentor`, `career_coach`; default `user` → `student` for new signups | Medium — default change affects new accounts |
| `User` | Add optional profile fields (`headline`, `bio`, `githubUrl`, `linkedinUrl`, `portfolioUrl`, `timezone`) | Low — additive |
| `User` | **Fix `timestamp` → `timestamps`** | See §10.1 — backfill decision needed |
| `Bootcamp` | Relax one-bootcamp-per-publisher (controller, not schema) | Medium — behaviour change |
| `models/index.js` | Register all 15 new models | None |

**No existing field is renamed, retyped, or removed.** Existing seed data continues to import.

---

## 9. Lifecycle indexes **[PROPOSED]**

### 9.1 Beyond the unique constraints

Hot read paths from [SYSTEM_DESIGN.md §7.4](./SYSTEM_DESIGN.md):

```
Enrollment:       { cohort: 1, currentStage: 1 }         # roster + funnel
                  { user: 1, status: 1 }                  # "my enrollments"
Application:      { cohort: 1, status: 1 }                # review queue
Submission:       { assignment: 1, status: 1 }            # grading queue
                  { user: 1, submittedAt: -1 }            # student history
CodeReview:       { reviewer: 1, status: 1, slaDueAt: 1 } # mentor queue + SLA
                  { targetType: 1, targetId: 1 }          # reviews for a target
Session:          { cohort: 1, scheduledAt: 1 }           # chronological schedule
AuditLog:         { entityType: 1, entityId: 1, createdAt: -1 }
                  { actor: 1, createdAt: -1 }
```

### 9.2 Indexes on existing collections to add

| Collection | Index | Reason |
| --- | --- | --- |
| `bootcamps` | `{ slug: 1 }` | Slug is URL-facing and currently unindexed — §10.2 |
| `bootcamps` | `{ careers: 1 }` | Career filtering is a documented query path |
| `reviews` | — | Consider **dropping** `bootcamp_1`; redundant with `bootcamp_1_user_1` — §5.2 |

### 9.3 Rules

- Every compound index leads with the field most often used in `$match`.
- Analytics use aggregation pipelines with an indexed `$match` first — never per-student queries.
- `advancedResults` caps `limit` at 50, so no list endpoint can be unbounded by pagination. Nested routes (`/bootcamps/:id/courses`, `/bootcamps/:id/reviews`) bypass it and **are** unbounded — an existing gap.

---

## 10. Schema issues found

Ordered by impact.

### 10.1 `User` has no timestamps — **high**

`{ timestamp: true }` is a typo for `timestamps`. Confirmed absent in all 16 live documents **[VERIFIED]**.

Impact: no account creation date, no last-modified date. Blocks audit, GDPR erasure requests, cohort analytics, and any "users created in the last 30 days" query.

Fix requires a backfill decision: set `createdAt` to a fixed epoch for existing users, or to `ObjectId.getTimestamp()` — the `_id` encodes creation time, so the true value is recoverable.

### 10.2 `bootcamps.slug` is unindexed and non-unique — **medium**

**`slug` has no index and no uniqueness constraint.** Confirmed **[VERIFIED]**:

```
slug index? _id_, location.coordinates_2dsphere, user_1   ← no slug index
DUPLICATE SLUGS ALLOWED. count: 2 | slugs: ["same-name","same-name"]
```

Two bootcamps named "Same Name" produce identical slugs. The field is URL-facing and looks like an identifier, so a client using it as one gets undefined behaviour. Either add `{ slug: 1 }, { unique: true }` or document it as non-identifying.

### 10.3 `address` makes bootcamps uneditable after a failed geocode — **medium**

`address` is `required` but unset by the geocode hook on success. On failure the hook returns early and the address persists. A later `PUT` re-runs the full schema and fails:

```
Bootcamp validation failed: address: Please Add Address
```

**[VERIFIED]** — reproduced by clearing `address` and calling `.validate()`.

Fix: unset `address` on the failure path too, or drop `required` from the schema and enforce it in Joi only.

### 10.4 `location.state` is never populated — **low**

`locationiq` does not return `stateCode` for the addresses in use. All 4 live documents lack `location.state` **[VERIFIED]**. `docs/API_REFERENCE.md` documents `?location.state=MA` as supported — it returns nothing. Either map a different geocoder field, or remove the filter from the docs.

### 10.5 `Course.weeks` is a String — **low**

Stored as `"12"`, not `12` **[VERIFIED]**. Lexicographic sorting and string range comparison. Should be `Number`.

### 10.6 Two redundant indexes on `reviews` — **low**

`bootcamp_1` is fully covered by `bootcamp_1_user_1` for bootcamp-leading queries. Costs write throughput and memory for no query benefit.

### 10.7 Six duplicated comments in `BootcampModel.js` — **low**

Lines 95–99 are the same optimisation comment repeated six times above one `index: true`.

### 10.8 Derived-field statics swallow errors — **low**

`getAverageCost` and `getAverageRating` catch errors with `console.log` only. A failed recalculation leaves a stale value on the bootcamp with no signal to the caller.

---

## 11. Verification performed

Every **[VERIFIED]** claim was executed against MongoDB, not read from code.

| Check | Result |
| --- | --- |
| Live collections | `sessions`, `reviews`, `users`, `bootcamps`, `courses` |
| Live indexes | 9 non-`_id` indexes; matches §1.4 exactly |
| `users` timestamps | **absent** — 16/16 documents |
| `bootcamps.address` | **absent** — 0/4 documents |
| `bootcamps.location.state` | **absent** — 0/4 documents |
| `bootcamps.slug` index | **does not exist** |
| Duplicate slugs | **allowed** — 2 documents, same slug |
| `bootcamps.photo` default | `"no-photo jpg"` — malformed |
| `Course.weeks` type | `string` |
| `Course.scholarshipsAvailable` | `true` — plural name is correct |
| `reviews` compound unique | `bootcamp_1_user_1 UNIQUE` |
| Orphaned courses | 0 — cascade working |
| `sessions` TTL | `expireAfterSeconds: 0` |
| Bootcamp cascade delete | Removes courses — confirmed |
| `averageRating` on review delete | **Recalculates** — 7 → 10 |
| `averageCost` on course delete | **Recalculates** — 15000 → 10000 → cleared |
| `address` required after unset | `validate()` fails — bug reproduced |
| Roles in live data | `publisher`, `user` — no `admin` |

**Not verified:** behaviour on MongoDB Atlas (local is mongod 9.0.8), and production index state — only the local `bnodeapi` database was inspected. Production may have indexes created out-of-band.

---

**Document version**: 1.0
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
