# API Reference

| Field            | Value                                                                                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System           | bootcamp-api (`apiNodeJS`)                                                                                                                                                              |
| Document version | 2.0                                                                                                                                                                                     |
| Status           | Sections 1–9 implemented · Sections 10–12 proposed, not yet built                                                                                                                       |
| Owner            | SOURAV ROY                                                                                                                                                                              |
| Last updated     | 2026-12-20                                                                                                                                                                              |
| Base URL         | `https://bootcamps.vercel.app/api/v1`                                                                                                                                                   |
| Local            | `http://localhost:4444/api/v1`                                                                                                                                                          |
| Interactive docs | `/docs` (Swagger UI, from `docs/swagger.json`)                                                                                                                                          |
| Companion docs   | [PRODUCT_OVERVIEW.md](./PRODUCT_OVERVIEW.md) · [PRD_BOOTCAMP_LIFECYCLE.md](./PRD_BOOTCAMP_LIFECYCLE.md) · [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) · [PROJECT_FLOW.md](./PROJECT_FLOW.md) |

> **Status.** Sections 1–9 document the **implemented** API, verified against the source. Sections 10–12 are **[PROPOSED]** lifecycle endpoints. Every endpoint below was checked against its route file, validator, and controller — the previous version of this document contained several incorrect methods and payloads, listed in §13.

---

## Table of Contents

**Implemented**

1. [Conventions](#1-conventions)
2. [Authentication & Authorisation](#2-authentication--authorisation)
3. [Query Parameters](#3-query-parameters)
4. [Response Envelopes](#4-response-envelopes)
5. [Errors](#5-errors)
6. [AUTH](#6-auth)
7. [Bootcamps](#7-bootcamps)
8. [Courses](#8-courses)
9. [Reviews](#9-reviews)
10. [Users](#10-users)

**Proposed** 11. [Lifecycle Endpoints](#11-lifecycle-endpoints) **[PROPOSED]** 12. [Analytics & Audit](#12-analytics--audit) **[PROPOSED]**

13. [Corrections from v1](#13-corrections-from-v1)

---

## 1. Conventions

| Aspect            | Convention                                                                 |
| ----------------- | -------------------------------------------------------------------------- |
| Base path         | `/api/v1`                                                                  |
| Content type      | `application/json` (except photo upload — `multipart/form-data`)           |
| Auth transport    | `Authorization: Bearer <jwt>` **or** `token` cookie                        |
| Success envelope  | `{ "success": true, "data": ... }`                                         |
| List envelope     | `{ "success", "total", "totalPages", "count", "pagination", "data" }`      |
| Error envelope    | `{ "success": false, "error": ..., "source": ... }`                        |
| ID format         | 24-character hex string (MongoDB ObjectId), validated on every `:id` param |
| Timestamps        | `createdAt` / `updatedAt`, ISO 8601                                        |
| Default sort      | `-createdAt` (newest first)                                                |
| Default page size | 5 · maximum 50                                                             |

### Resource mounting

`coursesRoute` and `reviewsRoute` are mounted **twice** — standalone and nested under a bootcamp. Both use `mergeParams: true`, so `:bootcampId` reaches the controller.

```
/api/v1/courses                          → all courses
/api/v1/bootcamps/:bootcampId/courses    → that bootcamp's courses
/api/v1/reviews                          → all reviews
/api/v1/bootcamps/:bootcampId/reviews    → that bootcamp's reviews
```

The nested form returns a **different envelope** — `{ success, count, data }`, without `total` / `totalPages` / `pagination`. See §4.2.

---

## 2. Authentication & Authorisation

### 2.1 Obtaining a token

`POST /auth/register`, `POST /auth/login`, `PUT /auth/updatepassword`, and `PUT /auth/resetpassword/:resettoken` all return a token **and** set a cookie:

```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

Send it either way:

```bash
# Header
curl -H "Authorization: Bearer <token>" https://bootcamps.vercel.app/api/v1/auth/me

# Cookie (set automatically by the browser)
curl -b cookies.txt https://bootcamps.vercel.app/api/v1/auth/me
```

**Cookie attributes:** `httpOnly: true`, `sameSite: "strict"`, `path: "/"`, `secure: true` in production only. Expiry `JWT_COOKIE_EXPIRE` days (default 30).

**Token expiry:** `JWT_EXPIRE` (default `30d`).

### 2.2 Roles

| Role        | Description                     | Can                                            |
| ----------- | ------------------------------- | ---------------------------------------------- |
| `user`      | Default for public registration | Create/update/delete own reviews               |
| `publisher` | Bootcamp owner                  | Create/update/delete own bootcamps and courses |
| `admin`     | Full access                     | Everything, including `/users` management      |

**Registration cannot grant a role.** `POST /auth/register` accepts a `role` field in its schema, but the controller destructures only `{ name, email, password }` and lets the model default to `user`. Privilege escalation via the request body is not possible.

To create a publisher or admin, an existing admin must use `POST /users` with an explicit `role`.

### 2.3 Authorisation rules

| Resource | Create                                       | Read    | Update           | Delete           |
| -------- | -------------------------------------------- | ------- | ---------------- | ---------------- |
| Bootcamp | `publisher`, `admin`                         | public  | owner or `admin` | owner or `admin` |
| Course   | `publisher`, `admin` (must own the bootcamp) | public  | owner or `admin` | owner or `admin` |
| Review   | `user`, `admin`                              | public  | owner or `admin` | owner or `admin` |
| User     | `admin`                                      | `admin` | `admin`          | `admin`          |

**Ownership** is enforced in the controller after a role check:

```js
if (doc.user?.toString() !== req.user.id && req.user.role !== "admin") {
  return next(new ErrorResponse("...", 401));
}
```

> **Note:** ownership failures return **401**, not 403. This is inconsistent with the `authorize()` middleware, which returns **403**. A `401` on an authenticated request is semantically wrong — it means "not authenticated". Worth normalising to 403.

### 2.4 CSRF

`lusca` CSRF protection is active in **every environment except `development`**. When enabled, mutating requests from a browser session need a CSRF token:

```bash
GET /api/v1/auth/csrf-token
# → { "success": true, "csrfToken": "..." }
```

Send it as the `x-csrf-token` header (or `_csrf` body field) on `POST` / `PUT` / `DELETE`. Requests authenticated purely by `Authorization: Bearer` are unaffected in practice, but the middleware is global.

### 2.5 Rate limits

| Scope                                 | Limit        | Window |
| ------------------------------------- | ------------ | ------ |
| Global — all endpoints                | 100 requests | 10 min |
| `POST /auth/register`                 | 10           | 10 min |
| `POST /auth/login`                    | 10           | 10 min |
| `POST /auth/forgotpassword`           | 5            | 15 min |
| `PUT /auth/resetpassword/:resettoken` | 10           | 15 min |

All keyed by IP. Auth limiters are created with `validate: { trustProxy: false }`.

---

## 3. Query Parameters

Available on every list endpoint using `advancedResults`.

| Parameter   | Example                           | Behaviour                                                      |
| ----------- | --------------------------------- | -------------------------------------------------------------- |
| `select`    | `?select=name,slug,housing`       | Comma-separated field projection                               |
| `sort`      | `?sort=name` · `?sort=-createdAt` | Comma-separated; `-` prefix = descending. Default `-createdAt` |
| `page`      | `?page=2`                         | 1-based. Default 1                                             |
| `limit`     | `?limit=10`                       | Default 5, **hard-capped at 50**                               |
| _any field_ | `?housing=true`                   | Equality filter                                                |
| _nested_    | `?location.state=MA`              | Dotted path filter                                             |

### Comparison operators

Suffix a field name with an operator:

| Suffix | MongoDB | Example                                     |
| ------ | ------- | ------------------------------------------- |
| `gt`   | `$gt`   | `?averageCost[gt]=5000`                     |
| `gte`  | `$gte`  | `?averageCost[gte]=5000`                    |
| `lt`   | `$lt`   | `?averageCost[lt]=10000`                    |
| `lte`  | `$lte`  | `?averageCost[lte]=10000`                   |
| `in`   | `$in`   | `?careers[in]=Web Development,Data Science` |

`select`, `sort`, `page`, and `limit` are stripped before the filter is built, so they cannot be used to filter on those field names.

### Sanitisation

The filter object is passed through `express-mongo-sanitize` **before** operator substitution, so `?price[$gt]=0` cannot inject an arbitrary operator. Global `mongoSanitize` also strips `$` and `.` keys from `body`, `params`, `headers`, and `query`.

---

## 4. Response Envelopes

### 4.1 Single resource

```json
{
  "success": true,
  "data": {
    "_id": "5d713a66ec8f2b88b8f830b8",
    "name": "ModernTech Bootcamp",
    "slug": "moderntech-bootcamp",
    "description": "Is coding your passion?...",
    "website": "https://moderntechbootcamp.com",
    "phone": "(222) 222-2222",
    "email": "enroll@moderntechbootcamp.com",
    "address": "220 Pawtucket St, Pawtucket, RI 02860",
    "location": {
      "type": "Point",
      "coordinates": [-71.38723, 41.82509],
      "formattedAddress": "220 Pawtucket St, Pawtucket, RI 02860, USA",
      "street": "Pawtucket St",
      "city": "Pawtucket",
      "state": "RI",
      "zipcode": "02860",
      "country": "US"
    },
    "careers": ["Web Development", "UI/UX", "Mobile Development"],
    "averageRating": 9,
    "averageCost": 12000,
    "photo": "no-photo jpg",
    "housing": false,
    "jobAssistance": true,
    "jobGuarantee": false,
    "acceptGi": true,
    "user": "5d7a514b5d2c12c7449be020",
    "createdAt": "2026-01-15T10:30:00.000Z",
    "updatedAt": "2026-01-15T10:30:00.000Z",
    "id": "5d713a66ec8f2b88b8f830b8"
  }
}
```

> `id` is a virtual (from `toJSON: { virtuals: true }`) duplicating `_id`. `photo` defaults to the malformed string `"no-photo jpg"` — a missing `.` in the model's default value. Harmless unless a client builds an image URL from it.

### 4.2 List — `advancedResults`

`GET /api/v1/bootcamps` and `GET /api/v1/courses` (standalone), plus `GET /api/v1/reviews` and `GET /api/v1/users`:

```json
{
  "success": true,
  "total": 14,
  "totalPages": 3,
  "count": 5,
  "pagination": {
    "next": { "page": 2, "limit": 5 },
    "prev": { "page": 1, "limit": 5 }
  },
  "data": [{ "_id": "..." }]
}
```

`total` reflects the **filtered** count, not the collection size.

### 4.3 List — nested (no pagination)

`GET /api/v1/bootcamps/:bootcampId/courses` and `GET /api/v1/bootcamps/:bootcampId/reviews` bypass `advancedResults`:

```json
{
  "success": true,
  "count": 4,
  "data": [{ "_id": "..." }]
}
```

**Unpaginated.** All matching documents are returned. For a bootcamp with many courses or reviews this is unbounded — a client cannot page through it.

### 4.4 Radius search

```json
{
  "success": true,
  "count": 3,
  "data": [{ "_id": "..." }]
}
```

Also unpaginated.

### 4.5 Delete

```json
{ "success": true, "data": {} }
```

### 4.6 Create

`POST /bootcamps` and `POST /users` return **201**. `POST /courses`, `POST /reviews`, and `POST /auth/register` return **200**.

---

## 5. Errors

### 5.1 Envelope

```json
{
  "success": false,
  "error": "Bootcamp not found with id 5d713a66ec8f2b88b8f830b8",
  "source": null
}
```

`error` holds a **string** for most failures, or an **object** for validation failures (§5.3). `source` names the validated request property (`"body"`, `"params"`, `"query"`) or is `null`.

### 5.2 Status codes

| Code | Meaning           | Trigger                                                                                                                               |
| ---- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 200  | OK                | Successful read, update, delete, or 200-status create                                                                                 |
| 201  | Created           | `POST /bootcamps`, `POST /users`                                                                                                      |
| 400  | Bad request       | Validation failure, duplicate key (`11000`), Mongoose `ValidationError`, missing file, bad file type, admin self-demotion/self-delete |
| 401  | Unauthorized      | Missing/invalid/expired token, user not found, **and ownership failures** (see §2.3)                                                  |
| 403  | Forbidden         | `authorize()` role rejection                                                                                                          |
| 404  | Not found         | Resource missing, `CastError` on an invalid ID                                                                                        |
| 429  | Too many requests | Rate limit exceeded                                                                                                                   |
| 500  | Server error      | Unhandled error, email send failure, file upload failure                                                                              |

### 5.3 Validation errors

`validate(schema, property)` runs Joi with `abortEarly: false` and collects every failure into a `{ path: message }` map:

```json
{
  "success": false,
  "error": {
    "email": "must be a valid email",
    "password": "Password must be at least 6 characters long and include at least one uppercase letter, one lowercase letter, one number, and one special character"
  },
  "source": "body"
}
```

### 5.4 Error translation

`middleware/error.js` rewrites specific Mongoose errors before responding:

| Mongoose error               | Response                              |
| ---------------------------- | ------------------------------------- |
| `CastError` (malformed ID)   | 404 `"Resource Not Found"`            |
| code `11000` (duplicate key) | 400 `"Duplicate field value entered"` |
| `ValidationError`            | 400, array of field messages          |

Every error emits a structured JSON log line (`timestamp`, `level`, `message`, `name`, `code`, `stack`, `path`, `method`, `ip`, `source`, `validationErrors`) for Elastic APM / Grafana ingestion.

---

## 6. AUTH

### 6.1 Register

```
POST /api/v1/auth/register
```

Public · rate limited 10 / 10 min

```json
{
  "name": "Review3",
  "email": "review3@gmail.com",
  "password": "Passw0rd!"
}
```

**Response 200** — `{ "success": true, "token": "..." }` plus `token` cookie.

| Field      | Rules                         |
| ---------- | ----------------------------- |
| `name`     | required, string              |
| `email`    | required, valid email, unique |
| `password` | required — see §6.9           |

> A `role` field is accepted by the schema but **ignored** — the controller creates every account as `user`.

### 6.2 Login

```
POST /api/v1/auth/login
```

Public · rate limited 10 / 10 min

```json
{
  "email": "admin@gmail.com",
  "password": "123456"
}
```

**Response 200** — `{ "success": true, "token": "..." }` plus cookie.

**Errors** — `400` missing email or password · `401` `"Invalid credentials"` / `"Invalid Credentials"` for both unknown email and wrong password (no user enumeration).

> The two failure messages differ in capitalisation only. Both are 401 with the same meaning.

### 6.3 Logout

```
GET /api/v1/auth/logout
```

Public · no auth required

Sets `token=none` with a 10-second expiry and the same cookie attributes. **Response 200** — `{ "success": true, "data": {} }`.

### 6.4 Get current user

```
GET /api/v1/auth/me
```

Authenticated

**Response 200** — the user document. `password`, `resetPasswordToken`, and `resetPasswordExpire` are excluded (`select: false` / not returned by `.lean()` on a default projection).

**Errors** — `401` no valid token · `404` user record missing.

### 6.5 Update details

```
PUT /api/v1/auth/updatedetails
```

Authenticated

```json
{
  "name": "Admin 2 Update",
  "email": "admin2@gmail.com"
}
```

Only `name` and `email` are read — explicit whitelist, so role and password cannot be changed here. **Response 200** — updated user.

### 6.6 Update password

```
PUT /api/v1/auth/updatepassword
```

Authenticated

```json
{
  "currentPassword": "123456",
  "newPassword": "Passw0rd!"
}
```

**Response 200** — `{ "success": true, "token": "..." }` plus a fresh cookie.

**Errors** — `401` `"Password is Incorrect"`. `newPassword` must satisfy §6.9.

### 6.7 Forgot password

```
POST /api/v1/auth/forgotpassword
```

Public · rate limited 5 / 15 min

```json
{ "email": "admin@gmail.com" }
```

**Response 200** — always `{ "success": true, "data": "Email sent if registered" }`, whether or not the address exists. No enumeration.

A SHA-256 hashed token is stored with a 10-minute expiry; the **unhashed** token is emailed as a reset URL. If sending fails, the token fields are cleared and the response is `500` `"Email could not be send"`.

### 6.8 Reset password

```
PUT /api/v1/auth/resetpassword/:resettoken
```

Public · rate limited 10 / 15 min

```json
{ "password": "Passw0rd!" }
```

The raw token is hashed and matched against `resetPasswordToken` with `resetPasswordExpire > now`.

**Response 200** — `{ "success": true, "token": "..." }` plus cookie.
**Errors** — `400` `"Invalid Token"` for unknown or expired tokens.

### 6.9 Password rules

Minimum 6 characters with **all** of: one lowercase, one uppercase, one digit, one special character (`@ $ ! % * ? & _ # ^ ( ) - + = [ ] { } | : < > , . ~`).

Applies to `register`, `resetpassword`, and `updatepassword`. **Not** enforced on `POST /users` (admin create), which only requires `min(6)`.

### 6.10 Get CSRF token

```
GET /api/v1/auth/csrf-token
```

Public

```json
{ "success": true, "csrfToken": "..." }
```

---

## 7. Bootcamps

### 7.1 List bootcamps

```
GET /api/v1/bootcamps
```

Public · supports all [query parameters](#3-query-parameters) · populates `courses`

```bash
curl "https://bootcamps.vercel.app/api/v1/bootcamps?select=name,slug,housing&sort=name&page=2&limit=10"
curl "https://bootcamps.vercel.app/api/v1/bootcamps?housing=true&location.state=MA"
```

**Response 200** — list envelope (§4.2), each bootcamp including its `courses` array.

### 7.2 Get single bootcamp

```
GET /api/v1/bootcamps/:id
```

Public

**Response 200** — bootcamp document (no `courses` populate).
**Errors** — `404` not found, or malformed ID (`CastError` → 404).

### 7.3 Create bootcamp

```
POST /api/v1/bootcamps
```

`publisher` or `admin`

```json
{
  "name": "ModernTech Bootcamp",
  "description": "Is coding your passion? Codemasters will give you the skills and the tools to become the best developer possible.",
  "website": "https://devcentral.com",
  "phone": "(444) 444-4444",
  "email": "enroll@devcentral.com",
  "address": "Nikunja-2 Dhaka, Dhaka Division 1229, BD",
  "careers": [
    "Mobile Development",
    "Web Development",
    "Data Science",
    "Business"
  ],
  "housing": false,
  "jobAssistance": true,
  "jobGuarantee": true,
  "acceptGi": true
}
```

| Field                                                  | Rules                                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `name`                                                 | required, max 100 chars                                                                                   |
| `description`                                          | required, max 500 chars                                                                                   |
| `address`                                              | required — geocoded into `location` on save                                                               |
| `careers`                                              | required, array of: `Web Development`, `Mobile Development`, `UI/UX`, `Data Science`, `Business`, `Other` |
| `website`                                              | optional, valid URI                                                                                       |
| `phone`                                                | optional, max 20 chars                                                                                    |
| `email`                                                | optional, valid email                                                                                     |
| `housing`, `jobAssistance`, `jobGuarantee`, `acceptGi` | optional booleans, default `false`                                                                        |

`user` is set server-side from the token — it cannot be supplied. `slug` is generated from `name`.

**Response 201** — created bootcamp with `location` populated.

**Errors** — `400` if the caller already has a bootcamp and is not `admin` (`"The User with <id> Already Published a Bootcamp"`). **One bootcamp per publisher.** `400` on validation failure.

> This restriction blocks multi-cohort operation and must be relaxed for the lifecycle. See [SYSTEM_DESIGN.md §5.3](./SYSTEM_DESIGN.md).

### 7.4 Update bootcamp

```
PUT /api/v1/bootcamps/:id
```

Owner or `admin`

```json
{ "housing": false }
```

`user` is stripped from the body before update. The body runs through the **full** `bootcampSchema`, so `name`, `description`, `address`, and `careers` are required even for a partial update.

> **Known limitation:** `PUT /bootcamps/:id` is not a true partial update. A body of `{"housing": false}` fails validation because the required fields are absent. Clients must send the complete resource. `PATCH` would be the correct verb.

**Response 200** — updated bootcamp.
**Errors** — `404` not found · `401` not owner · `400` validation.

### 7.5 Delete bootcamp

```
DELETE /api/v1/bootcamps/:id
```

Owner or `admin`

**Response 200** — `{ "success": true, "data": {} }`.

**Cascade:** a `pre("deleteOne")` hook removes all courses belonging to the bootcamp. Reviews are **not** cascaded — they remain orphaned.

**Errors** — `404` not found · `401` not owner.

### 7.6 Radius search

```
GET /api/v1/bootcamps/radius/:zipcode/:distance
```

Public · `distance` in **miles**

```bash
curl "https://bootcamps.vercel.app/api/v1/bootcamps/radius/02215/10"
```

The zipcode is geocoded to coordinates, then a `$geoWithin` / `$centerSphere` query runs against the `2dsphere` index (Earth radius 3963 miles).

**Response 200** — `{ success, count, data }`, unpaginated.
**Errors** — `404` `"No location found for provided zipcode <zipcode>"` if the geocoder returns nothing.

> `:zipcode` and `:distance` are **not** validated — `distance` accepts any string and is coerced by the division. A non-numeric `distance` yields `NaN` and an empty result rather than a `400`.

### 7.7 Upload bootcamp photo

```
PUT /api/v1/bootcamps/:id/photo
```

Owner or `admin` · `multipart/form-data` · form field name **`file`**

```bash
curl -X PUT \
  -H "Authorization: Bearer <token>" \
  -F "file=@./bootcamp.jpg" \
  "https://bootcamps.vercel.app/api/v1/bootcamps/5d725a1b7b292f5f8ceff788/photo"
```

**Response 200** — `{ "success": true, "data": "photo_<bootcampId>.jpg" }`.

| Check       | Detail                                                         |
| ----------- | -------------------------------------------------------------- |
| Field name  | must be `file`                                                 |
| MIME type   | must start with `image`                                        |
| Extension   | `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`                       |
| Size        | ≤ `MAX_FILE_UPLOAD` bytes (default 1,000,000)                  |
| Filename    | `path.basename` sanitised; stored as `photo_<bootcampId><ext>` |
| Destination | `FILE_UPLOAD_PATH` (default `./public/uploads`)                |

**Errors** — `400` no files / wrong field name / not an image / bad extension / too large · `401` not owner · `404` bootcamp not found · `500` upload failure.

> Files are written to the **local filesystem**, which is ephemeral on serverless hosts. Photos may disappear across deploys.

---

## 8. Courses

### 8.1 List all courses

```
GET /api/v1/courses
```

Public · supports all [query parameters](#3-query-parameters) · populates `bootcamp` (`name`, `description`, `email`, `phone`, `housing`)

**Response 200** — list envelope (§4.2).

### 8.2 List courses for a bootcamp

```
GET /api/v1/bootcamps/:bootcampId/courses
```

Public

**Response 200** — `{ success, count, data }`, unpaginated, no `bootcamp` populate.

### 8.3 Get single course

```
GET /api/v1/courses/:id
```

Public · populates `bootcamp` (`name`, `description`)

**Response 200** — course document.
**Errors** — `404` not found.

### 8.4 Create course

```
POST /api/v1/bootcamps/:bootcampId/courses
POST /api/v1/courses
```

`publisher` or `admin` · the caller must **own the bootcamp** (or be `admin`)

```json
{
  "title": "UI/UX By ADMIN",
  "description": "In this course you will learn to create beautiful interfaces.",
  "weeks": "12",
  "tuition": 10000,
  "minimumSkill": "intermediate",
  "scholarshipAvailable": true
}
```

| Field                  | Rules                                                                          |
| ---------------------- | ------------------------------------------------------------------------------ |
| `title`                | required                                                                       |
| `description`          | required                                                                       |
| `weeks`                | required, **string**                                                           |
| `tuition`              | required, number                                                               |
| `minimumSkill`         | required — `beginner` \| `intermediate` \| `advanced`                          |
| `scholarshipAvailable` | optional boolean                                                               |
| `bootcamp`             | required in the schema; **overwritten** from `:bootcampId` on the nested route |

`user` is set server-side.

> **Field name mismatch:** the validator and docs say `scholarshipAvailable`, but `CourseModel.js:27` defines **`scholarshipsAvailable`** (plural). A value sent as `scholarshipAvailable` is **silently dropped** by Mongoose and the field keeps its `false` default. Use `scholarshipsAvailable` to set it.

**Response 200** — created course.
**Errors** — `404` bootcamp not found · `401` not the bootcamp owner · `400` validation.

### 8.5 Update course

```
PUT /api/v1/courses/:id
```

Owner or `admin`

```json
{
  "tuition": 12000,
  "minimumSkill": "advanced"
}
```

All fields optional. `user` and `bootcamp` are stripped before update — a course cannot be reassigned.

**Response 200** — updated course.
**Errors** — `404` not found · `401` not owner · `400` validation.

### 8.6 Delete course

```
DELETE /api/v1/courses/:id
```

Owner or `admin`

**Response 200** — `{ "success": true, "data": {} }`.

Deleting a course triggers a `getAverageCost` recalculation on the parent bootcamp.

**Errors** — `404` not found · `401` not owner.

---

## 9. Reviews

Public feedback on a bootcamp. **Distinct from mentor code reviews**, which live at `/api/v1/code-reviews` in the lifecycle (see §11).

### 9.1 List all reviews

```
GET /api/v1/reviews
```

Public · supports all [query parameters](#3-query-parameters) · populates `bootcamp` (`name`, `description`, `email`, `phone`)

**Response 200** — list envelope (§4.2).

### 9.2 List reviews for a bootcamp

```
GET /api/v1/bootcamps/:bootcampId/reviews
```

Public

**Response 200** — `{ success, count, data }`, unpaginated, no `bootcamp` populate.

### 9.3 Get single review

```
GET /api/v1/reviews/:id
```

Public · populates `bootcamp` (`name`, `description`)

**Response 200** — review document.
**Errors** — `404` not found.

### 9.4 Create review

```
POST /api/v1/bootcamps/:bootcampId/reviews
```

`user` or `admin` — **publishers cannot review**

```json
{
  "title": "Review 1",
  "text": "This is the description",
  "rating": 8
}
```

| Field      | Rules                          |
| ---------- | ------------------------------ |
| `title`    | required, max 100 chars        |
| `text`     | required                       |
| `rating`   | required, number **1–10**      |
| `bootcamp` | overwritten from `:bootcampId` |
| `user`     | set server-side                |

**One review per user per bootcamp**, enforced by a unique compound index `(bootcamp, user)`.

**Response 200** — created review. A `post("save")` hook recalculates the bootcamp's `averageRating`.
**Errors** — `404` bootcamp not found · `400` validation, or `"Duplicate field value entered"` on a second review.

### 9.5 Update review

```
PUT /api/v1/reviews/:id
```

Owner or `admin` · role must be `user` or `admin`

```json
{
  "title": "Update Review Title",
  "rating": 7
}
```

All fields optional. `user` and `bootcamp` are stripped before update.

**Response 200** — updated review.
**Errors** — `404` not found · `401` not owner · `400` validation.

### 9.6 Delete review

```
DELETE /api/v1/reviews/:id
```

Owner or `admin` · role must be `user` or `admin`

**Response 200** — `{ "success": true, "data": {} }`.

> A `post("deleteOne")` hook recalculates `averageRating`. When the last review is removed, the field is `$unset` rather than left stale.

**Errors** — `404` not found · `401` not owner.

---

## 10. Users

All `/users` routes require `admin`. The router applies `protect` and `authorize("admin")` globally before any handler.

### 10.1 List users

```
GET /api/v1/users
```

`admin` · supports all [query parameters](#3-query-parameters)

**Response 200** — list envelope (§4.2). `password` is excluded.

### 10.2 Get single user

```
GET /api/v1/users/:id
```

`admin`

**Response 200** — user document.
**Errors** — `404` not found.

### 10.3 Create user

```
POST /api/v1/users
```

`admin`

```json
{
  "name": "SOURAV ROY NEW USER",
  "email": "sourav@gmail.com",
  "password": "123456",
  "role": "publisher"
}
```

| Field      | Rules                                         |
| ---------- | --------------------------------------------- |
| `name`     | required                                      |
| `email`    | required, valid email, unique                 |
| `password` | required, **min 6 only** — no complexity rule |
| `role`     | required — `user` \| `publisher` \| `admin`   |

Explicit whitelist: only these four fields are read, so no mass assignment. **This is the only route that can grant a role.**

**Response 201** — created user.
**Errors** — `400` validation or duplicate email.

### 10.4 Update user

```
PUT /api/v1/users/:id
```

`admin`

```json
{ "name": "SOURAV ROY NEW UPDATE" }
```

`name`, `email`, `role` — all optional, explicit whitelist. `password` cannot be changed here.

**Response 200** — updated user.
**Errors** — `400` `"Admin cannot demote their own account role"` when targeting your own ID with a non-admin role · `400` validation · `404` not found.

### 10.5 Delete user

```
DELETE /api/v1/users/:id
```

`admin`

**Response 200** — `{ "success": true, "data": {} }`.

**Errors** — `400` `"Admin cannot delete their own account via user management"` when targeting your own ID · `404` not found.

> Deleting a user does **not** remove their bootcamps, courses, or reviews. Those documents keep a dangling `user` reference.

---

## 11. Lifecycle Endpoints **[PROPOSED]**

Not yet implemented. Full specification in [PRD_BOOTCAMP_LIFECYCLE.md §7](./PRD_BOOTCAMP_LIFECYCLE.md); data models in [SYSTEM_DESIGN.md §7](./SYSTEM_DESIGN.md).

All lifecycle endpoints follow the conventions in §1–§5: same envelopes, same error shapes, same query parameters, same ID validation. They add **cohort-scoped authorisation** (`cohortMember` middleware) and **audit logging** on every sensitive mutation.

### 11.1 Roles added

| Role           | May                                                            |
| -------------- | -------------------------------------------------------------- |
| `student`      | Apply, submit work, view own progress and feedback             |
| `instructor`   | Manage sessions, assignments, projects; grade; evaluate        |
| `mentor`       | Perform code reviews, leave comments                           |
| `career_coach` | Review resume/portfolio, run mock interviews, record placement |

`user`, `publisher`, and `admin` keep their current behaviour.

### 11.2 Cohorts & enrollments

| Method | Path                             | Access                                    |
| ------ | -------------------------------- | ----------------------------------------- |
| POST   | `/bootcamps/:bootcampId/cohorts` | publisher (owner), admin                  |
| GET    | `/bootcamps/:bootcampId/cohorts` | public                                    |
| GET    | `/cohorts`                       | public                                    |
| GET    | `/cohorts/:id`                   | public                                    |
| PUT    | `/cohorts/:id`                   | publisher (owner), admin                  |
| DELETE | `/cohorts/:id`                   | publisher (owner), admin                  |
| GET    | `/cohorts/:id/roster`            | instructor, mentor, admin                 |
| GET    | `/cohorts/:id/progress`          | instructor, admin                         |
| GET    | `/enrollments/me`                | student                                   |
| GET    | `/enrollments/:id`               | owner, instructor, admin                  |
| PUT    | `/enrollments/:id/stage`         | admin (override, `reason` required)       |
| PUT    | `/enrollments/:id/status`        | owner (withdraw/pause), instructor, admin |
| GET    | `/enrollments/:id/timeline`      | owner, instructor, admin                  |

### 11.3 Stage 1 — Application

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
| PUT    | `/applications/:id/resume`        | owner (multipart)          |

**Accepting an application** creates `Enrollment`, `Onboarding`, and `CareerSupport` in one transaction and advances to stage `assessment`. A second application to the same cohort returns **409**.

### 11.4 Stage 2 — Assessment

| Method | Path                                       | Access                   |
| ------ | ------------------------------------------ | ------------------------ |
| POST   | `/applications/:applicationId/assessments` | instructor, admin        |
| GET    | `/applications/:applicationId/assessments` | owner, instructor, admin |
| GET    | `/assessments/:id`                         | owner, evaluator, admin  |
| PUT    | `/assessments/:id/schedule`                | instructor, admin        |
| PUT    | `/assessments/:id/result`                  | evaluator, admin         |
| POST   | `/assessments/:id/submission`              | owner                    |

### 11.5 Stage 3 — Onboarding

| Method | Path                                                   | Access                   |
| ------ | ------------------------------------------------------ | ------------------------ |
| GET    | `/enrollments/:enrollmentId/onboarding`                | owner, instructor, admin |
| PUT    | `/enrollments/:enrollmentId/onboarding`                | instructor, admin        |
| PUT    | `/enrollments/:enrollmentId/onboarding/items/:itemKey` | owner, instructor        |
| PUT    | `/enrollments/:enrollmentId/onboarding/agreement`      | owner                    |

### 11.6 Stage 4 — Training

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

`POST /sessions/:id/attendance` is idempotent — a `bulkWrite` upsert on `(session, user)`.

### 11.7 Stage 5 — Assignments

| Method | Path                             | Access                              |
| ------ | -------------------------------- | ----------------------------------- |
| POST   | `/cohorts/:cohortId/assignments` | instructor, admin                   |
| GET    | `/cohorts/:cohortId/assignments` | enrolled student, instructor, admin |
| GET    | `/assignments/:id`               | enrolled student, instructor, admin |
| PUT    | `/assignments/:id`               | instructor, admin                   |
| DELETE | `/assignments/:id`               | instructor, admin                   |
| POST   | `/assignments/:id/submissions`   | enrolled student                    |
| GET    | `/assignments/:id/submissions`   | instructor, mentor, admin           |
| GET    | `/assignments/:id/grading-queue` | instructor, admin                   |
| GET    | `/submissions/me`                | student                             |
| GET    | `/submissions/:id`               | owner, instructor, mentor, admin    |
| PUT    | `/submissions/:id`               | owner (resubmit while allowed)      |
| PUT    | `/submissions/:id/grade`         | instructor, admin                   |
| POST   | `/submissions/:id/files`         | owner (multipart)                   |

Grading is transactional and **immutable** — re-grading returns `409` and requires a revision record. Attempt count is capped by `Cohort.settings.maxSubmissionAttempts`.

### 11.8 Stage 6 — Projects

| Method | Path                              | Access                              |
| ------ | --------------------------------- | ----------------------------------- |
| POST   | `/cohorts/:cohortId/projects`     | instructor, admin                   |
| GET    | `/cohorts/:cohortId/projects`     | enrolled student, instructor, admin |
| GET    | `/projects/:id`                   | enrolled student, instructor, admin |
| PUT    | `/projects/:id`                   | instructor, admin                   |
| POST   | `/projects/:id/submissions`       | enrolled student                    |
| GET    | `/projects/:id/submissions`       | instructor, mentor, admin           |
| GET    | `/project-submissions/:id`        | owner, instructor, mentor, admin    |
| PUT    | `/project-submissions/:id`        | owner while `in_progress`           |
| PUT    | `/project-submissions/:id/submit` | owner                               |

### 11.9 Stage 7 — Code reviews

| Method | Path                                    | Access                                                     |
| ------ | --------------------------------------- | ---------------------------------------------------------- |
| POST   | `/code-reviews`                         | instructor, mentor, admin                                  |
| GET    | `/code-reviews`                         | filtered by `targetType`, `targetId`, `reviewer`, `status` |
| GET    | `/code-reviews/queue`                   | mentor (own pending), admin                                |
| GET    | `/code-reviews/:id`                     | target owner, reviewer, instructor, admin                  |
| PUT    | `/code-reviews/:id`                     | reviewer, admin                                            |
| POST   | `/code-reviews/:id/comments`            | reviewer, instructor, admin                                |
| PUT    | `/code-reviews/:id/comments/:commentId` | reviewer (resolve), admin                                  |

`targetType` is `submission` or `project_submission`; the pair is validated against the actual document.

### 11.10 Stage 8 — Final evaluation

| Method | Path                                          | Access                            |
| ------ | --------------------------------------------- | --------------------------------- |
| POST   | `/enrollments/:enrollmentId/final-evaluation` | instructor, admin                 |
| GET    | `/enrollments/:enrollmentId/final-evaluation` | owner, instructor, admin          |
| PUT    | `/final-evaluations/:id`                      | instructor, admin (while `draft`) |
| PUT    | `/final-evaluations/:id/publish`              | instructor, admin                 |

Rubric weights must sum to 100. Publishing is irreversible.

### 11.11 Stage 9 — Career support

| Method | Path                                                        | Access                     |
| ------ | ----------------------------------------------------------- | -------------------------- |
| GET    | `/enrollments/:enrollmentId/career-support`                 | owner, career_coach, admin |
| PUT    | `/enrollments/:enrollmentId/career-support/resume`          | owner, career_coach        |
| PUT    | `/enrollments/:enrollmentId/career-support/portfolio`       | owner, career_coach        |
| POST   | `/enrollments/:enrollmentId/career-support/mock-interviews` | career_coach, admin        |
| PUT    | `/career-support/mock-interviews/:id`                       | career_coach, admin        |
| PUT    | `/enrollments/:enrollmentId/career-support/placement`       | career_coach, admin        |
| PUT    | `/enrollments/:enrollmentId/career-support/checklist/:key`  | owner, career_coach        |

---

## 12. Analytics & Audit **[PROPOSED]**

| Method | Path                                | Access              |
| ------ | ----------------------------------- | ------------------- |
| GET    | `/analytics/cohorts/:id/funnel`     | instructor, admin   |
| GET    | `/analytics/cohorts/:id/engagement` | instructor, admin   |
| GET    | `/analytics/cohorts/:id/outcomes`   | career_coach, admin |
| GET    | `/audit-logs`                       | admin               |

Aggregation pipelines with indexed `$match` first — never per-student queries. `AuditLog` is **append-only**: no update or delete route exists.

---

## 13. Corrections from v1

The previous version of this document contained factual errors. All corrected above.

### 13.1 Wrong HTTP methods

| #   | Endpoint                     | v1 said                                                                                  | Actually                                                                    |
| --- | ---------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | Get a single review          | `PUT /reviews/:id`                                                                       | `GET /reviews/:id` (v1 documented the update payload under a "Get" heading) |
| 2   | Create course under bootcamp | `GET /bootcamps/:id/courses`                                                             | `POST`                                                                      |
| 3   | Get all reviews              | `GET /reviews` — correct, but "Get all reviews by one bootcamp" showed a **create** body | `GET /bootcamps/:id/reviews` returns no body                                |
| 4   | Get a single course          | `GET /courses/:id` — correct, but listed a `{}` body                                     | no body                                                                     |
| 5   | Delete course                | `DELETE /courses/:id` — correct, but showed an **update** body                           | no body                                                                     |
| 6   | Update review                | `PUT /reviews/:id` — correct, but **no body** documented                                 | body required                                                               |

### 13.2 Wrong or misleading content

| #   | Issue                                                                                      | Correction                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 7   | Registration documented as accepting `role`                                                | Accepted by the schema but **ignored** by the controller — every account is created as `user`                                             |
| 8   | `scholarhipsAvailable` (typo) used in every course example                                 | The model field is **`scholarshipsAvailable`** (plural). The validator and docs say `scholarshipAvailable`, which Mongoose silently drops |
| 9   | "Only one bootcamp per publisher" stated as a feature                                      | Accurate, but it **blocks the lifecycle** — flagged in §7.3                                                                               |
| 10  | Radius search marked `@access Private` in the controller comment                           | The route has no `protect` — it is **public**                                                                                             |
| 11  | Live JWT in the Authorization header example                                               | Removed. Tokens in docs should not be real                                                                                                |
| 12  | Bootcamp create example used `XSS-CLEAN<script>alert(1)</script>` in the name              | Replaced with a clean value. `xss-clean` is disabled in `index.js`; the payload was misleading                                            |
| 13  | No status codes documented                                                                 | Added throughout (§5.2)                                                                                                                   |
| 14  | No error response shapes                                                                   | Added (§5.1, §5.3)                                                                                                                        |
| 15  | No pagination defaults or the 50 cap                                                       | Added (§1, §3)                                                                                                                            |
| 16  | No mention of CSRF or rate limits                                                          | Added (§2.4, §2.5)                                                                                                                        |
| 17  | No mention of the nested-vs-standalone envelope difference                                 | Added (§4.2 vs §4.3)                                                                                                                      |
| 18  | No mention of the ownership 401-vs-403 inconsistency                                       | Added (§2.3)                                                                                                                              |
| 19  | Security section listed "Prevent XSS" as implemented                                       | `xss-clean` is **commented out** — XSS defence rests on Helmet's CSP. Corrected                                                           |
| 20  | Documentation section described Postman + docgen                                           | The project serves Swagger UI at `/docs` from `docs/swagger.json`                                                                         |
| 21  | First half was a feature checklist, second half an endpoint reference                      | Merged into one coherent reference                                                                                                        |
| 22  | Implementation notes (reverse populate, bcrypt, JWT snippets) mixed into the API reference | Removed — they belong in SYSTEM_DESIGN.md / PROJECT_FLOW.md, not here                                                                     |

### 13.3 Behaviour worth knowing

Verified during this pass, not bugs per se but easy to get wrong:

| Behaviour                                         | Detail                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `PUT /bootcamps/:id` is not partial               | The full `bootcampSchema` runs, so `name`, `description`, `address`, `careers` are required even for a one-field change |
| `PUT /courses/:id` **is** partial                 | Uses `updateCourseSchema`, all fields optional                                                                          |
| Nested list routes are unpaginated                | `/bootcamps/:id/courses` and `/bootcamps/:id/reviews` return every match                                                |
| Radius `:distance` is unvalidated                 | A non-numeric value produces `NaN` and an empty result, not a `400`                                                     |
| Deleting a bootcamp does not remove reviews       | Only courses cascade                                                                                                    |
| Deleting the last review clears `averageRating`   | `$unset`, so the bootcamp reports no rating rather than a stale one                                                    |
| Deleting a user leaves their content orphaned     | Bootcamps, courses, and reviews keep a dangling `user` reference                                                        |
| `POST /users` skips password complexity           | Only `min(6)` — unlike the auth routes                                                                                  |
| Create status codes are inconsistent              | `201` for bootcamps and users; `200` for courses, reviews, and register                                                 |
| `photo` default is `"no-photo jpg"`               | Missing `.` before the extension in `BootcampModel.js:77`                                                               |

---

**Document version**: 2.0
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
**Supersedes**: v1 (undated)
