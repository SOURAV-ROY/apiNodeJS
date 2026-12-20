# Dependencies

| Field | Value |
| --- | --- |
| System | bootcamp-api (`apiNodeJS`) |
| Document version | 1.1 |
| Status | Current state audited · upgrade & replacement path proposed, **not applied** |
| Owner | SOURAV ROY |
| Last updated | 2026-12-20 |
| Registry | npm (verified live) |
| Companion docs | [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) · [PROJECT_FLOW.md](./PROJECT_FLOW.md) · [API_REFERENCE.md](./API_REFERENCE.md) |

> **How to read this.** Every version below was queried from the npm registry on 2026-12-20, and every behavioural claim was verified by installing the package and running it — not read from changelogs. Claims marked **[VERIFIED]** were reproduced in an isolated install. §7 documents an environment issue that **blocks the upgrade locally** and is easy to misdiagnose. §12 covers the planned package replacements (`jsonwebtoken` → `jose`, `joi` → `zod`, `colors` → `chalk`).

---

## Table of Contents

1. [Executive summary](#1-executive-summary)
2. [Version inventory](#2-version-inventory)
3. [Security advisories](#3-security-advisories)
4. [Breaking changes requiring code changes](#4-breaking-changes-requiring-code-changes)
5. [Node.js requirement](#5-nodejs-requirement)
6. [Packages to remove](#6-packages-to-remove)
7. [Known blocker: Jest + mongod 9.0.8](#7-known-blocker-jest--mongod-908)
8. [Recommended `package.json`](#8-recommended-packagejson)
9. [New dependencies for the lifecycle](#9-new-dependencies-for-the-lifecycle)
10. [Verification performed](#10-verification-performed)
11. [Upgrade procedure](#11-upgrade-procedure)
12. [Planned replacements: `jose`, `zod`, `chalk`](#12-planned-replacements-jose-zod-chalk)

---

## 1. Executive summary

| | Current | Target (upgraded + replaced) |
| --- | --- | --- |
| Production dependencies | 25 | 22 (`xss-clean` removed, 2 `@babel/*` → dev, 3 swaps in §12) |
| **Critical** advisories | **2** | **0** |
| **High** advisories | **1** | **0** |
| Moderate advisories | 19 | 18 (all dev-only) |
| Production deps with any advisory | 3 | **0** |
| Node.js required | `>=20.15.0` | `>=22.18.0` |

**Three findings drive this document:**

1. **Two critical and one high advisory are open today.** The two critical advisories clear with a `mongoose` bump; the high advisory on `joi` clears by replacing `joi` with `zod` (§12.2) — or temporarily bumping `joi@^18.3.2` if the migration is deferred.
2. **Upgrading is not a blind `npm update`.** Two upgraded packages (`express-rate-limit` v8, `dotenv` v18) change behaviour in ways that need small source edits (§4), and the three planned replacements (`jsonwebtoken` → `jose`, `joi` → `zod`, `colors` → `chalk`) require targeted refactors across auth, validators, logging, and tests (§12).
3. **A local environment issue will look like a regression.** Upgrading Mongoose pulls a newer MongoDB driver that fails to connect **under Jest only** against mongod 9.0.8. Two test suites break. This is not a Mongoose bug and not a production problem — see §7 before you spend time debugging it.

Everything else upgrades cleanly.

---

## 2. Version inventory

### 2.1 Production dependencies

| Package | Declared | Resolved | Latest | Bump | Risk |
| --- | --- | --- | --- | --- | --- |
| `express` | `^5.2.1` | 5.2.1 | **5.3.0** | minor | None — same major |
| `mongoose` | `^9.9.1` | 9.9.1 | **9.13.6** | minor | **Fixes critical** · see §7 |
| `joi` | `^18.2.9` | 18.2.9 | **18.3.2** | patch | **Fixes high** · **Replace → `zod` `^4.6.7`** (§12.2) |
| `bcryptjs` | `^2.4.3` | 2.4.3 | **3.0.3** | **major** | Low — API compatible **[VERIFIED]** |
| `dotenv` | `^16.6.1` | 16.6.1 | **18.0.10** | **major** | Logs a banner on every boot — §4.2 |
| `express-rate-limit` | `^7.4.1` | 7.4.1 | **8.7.6** | **major** | Two source edits — §4.1 |
| `express-session` | `^1.18.2` | 1.18.2 | **1.19.0** | minor | None observed |
| `helmet` | `^8.0.0` | 8.0.0 | **9.0.0** | **major** | Needs Node ≥22 · drop-in **[VERIFIED]** |
| `jsonwebtoken` | `^9.0.2` | 9.0.2 | **9.0.3** | patch | **Replace → `jose` `^5.10.0`** (`6.3.1` ESM-only) (§12.1) |
| `nodemailer` | `^10.1.4` | 10.1.4 | **10.6.8** | minor | None |
| `slugify` | `^1.6.6` | 1.6.6 | **1.6.9** | patch | None |
| `cors` | `^2.8.5` | 2.8.5 | **2.8.6** | patch | None |
| `express-fileupload` | `^1.5.1` | 1.5.1 | **1.6.0** | minor | None |
| `colors` | `^1.4.0` | 1.4.0 | 1.4.0 | — | **Replace → `chalk` `^4.1.2`** (`6.0.1` ESM-only) (§12.3) |
| `connect-mongo` | `^6.0.0` | 6.0.0 | 6.0.0 | — | Current |
| `cookie-parser` | `^1.4.7` | 1.4.7 | 1.4.7 | — | Current |
| `express-mongo-sanitize` | `^2.2.0` | 2.2.0 | 2.2.0 | — | Current |
| `hpp` | `^0.2.3` | 0.2.3 | 0.2.3 | — | Current · unmaintained, see §6.2 |
| `lusca` | `^1.7.0` | 1.7.0 | 1.7.0 | — | Current · unmaintained, see §6.2 |
| `morgan` | `^1.12.1` | 1.12.1 | 1.12.1 | — | Current |
| `node-geocoder` | `^4.4.1` | 4.4.1 | 4.4.1 | — | Current |
| `swagger-ui-express` | `^5.0.1` | 5.0.1 | 5.0.1 | — | Current |
| `xss-clean` | `^0.1.4` | 0.1.4 | 0.1.4 | — | **Remove** — §6.1 |

`@babel/core` and `@babel/preset-env` are declared under `dependencies` but are build-time only; they belong in `devDependencies`.

### 2.2 Dev dependencies

| Package | Declared | Latest | Bump | Risk |
| --- | --- | --- | --- | --- |
| `@babel/core` | `^7.29.6` | **8.1.9** | **major** | Needs Node `^22.18.0 \|\| >=24.11.0` · works **[VERIFIED]** |
| `@babel/preset-env` | `^7.28.3` | **8.1.5** | **major** | Paired with `@babel/core` 8 |
| `@babel/node` | `^7.28.0` | **8.1.5** | **major** | Paired with `@babel/core` 8 |
| `jest` | `^30.2.0` | **30.5.2** | minor | None |
| `babel-jest` | `^30.2.0` | **30.5.2** | minor | Works with Babel 8 **[VERIFIED]** |
| `supertest` | `^7.1.4` | **7.3.2** | minor | None |
| `nodemon` | `^3.1.7` | **3.1.14** | minor | None |
| `prettier` | `^3.6.2` | **3.10.3** | minor | None |
| `babel-plugin-module-resolver` | `^5.0.2` | **5.0.3** | patch | Works with Babel 8 **[VERIFIED]** |
| `@faker-js/faker` | `^10.6.0` | 10.6.0 | — | Current |

### 2.3 Transitive: the MongoDB driver

Not declared, but it matters more than most direct dependencies.

| | Current | All-latest |
| --- | --- | --- |
| `mongodb` nested under `mongoose` | **7.5.0** | **7.9.1** |
| `mongodb` top-level | 7.10.1 | 7.10.1 |
| Critical advisory range | `3.3.3 – 7.9.0-dev` | — |

Mongoose pins its own driver copy. The nested version is what the application actually uses, and it is inside the critical advisory range today. Upgrading Mongoose to 9.13.6 moves it to 7.9.1 — which clears the advisory **and** triggers §7.

---

## 3. Security advisories

### 3.1 Open today

`npm audit` on the current lockfile: **22 vulnerabilities — 2 critical, 1 high, 19 moderate.**

| Severity | Package | Vulnerable range | Fixed by | Notes |
| --- | --- | --- | --- | --- |
| **CRITICAL** | `mongodb` | `3.3.3 – 7.9.0-dev` | `7.10.1` (or Mongoose 9.13.6 → nested 7.9.1) | Reached via `mongoose`. The nested 7.5.0 is in range |
| **CRITICAL** | `mongoose` | `5.7.6 – 9.12.1` | `9.13.6` | Direct dependency |
| **HIGH** | `joi` | `18.0.0 – 18.3.0` | Replace with `zod@^4.6.7` (§12.2) — or bump `joi@^18.3.2` if deferred | Direct dependency |

The two critical advisories clear by bumping `mongoose`. The high advisory clears either by executing the planned `joi` → `zod` migration (§12.2) or, as an immediate zero-code stopgap, bumping `joi` to `^18.3.2`.

> **Caveat on scope.** The two critical advisories are transitive — they arrive through `mongoose`'s own driver pin. Bumping `mongoose` alone clears both, because 9.13.6 pins a driver outside the vulnerable range. You do not need a separate `mongodb` override to fix the vulnerability. You may still want one for the §7 reason.

### 3.2 After upgrading and replacing

`npm audit` with all-latest versions: **18 moderate, 0 high, 0 critical.** An isolated install of `jose@5.10.0`, `zod@4.6.7`, and `chalk@4.1.2` returned **0 vulnerabilities** (and `jose@6.3.1` + `chalk@6.0.1` also returned **0 vulnerabilities**) **[VERIFIED]**.

**Every one of the 18 is in the Jest toolchain** — `@jest/core`, `jest-circus`, `jest-config`, `babel-jest`, `babel-plugin-istanbul`, `test-exclude`, `glob`, and siblings. **Zero production dependencies are flagged.** These are dev-only, do not ship, and have no fixed version available upstream (`npm audit` reports the only "fix" as a Jest downgrade). Treat them as accepted risk.

### 3.3 Dev-only advisories cannot be fixed cleanly

`npm audit fix --force` on the Jest chain downgrades Jest across a major boundary. Do not run it. The moderate advisories sit in transitive dependencies of Jest 30.5.x and clear only when Jest itself ships a patched release.

---

## 4. Breaking changes requiring code changes

Two upgraded packages change behaviour in ways that need source edits (§4.1–§4.2). The three planned package swaps (`jsonwebtoken` → `jose`, `joi` → `zod`, `colors` → `chalk`) also require source edits and are detailed separately in §12. Both sets were verified by running them.

### 4.1 `express-rate-limit` v7 → v8

**Three separate changes, only one of which is blocking.**

#### a) Top-level `trustProxy` is no longer a valid option — logs an error **[VERIFIED]**

v8 validates option names against a known list. An unrecognised option logs `ERR_ERL_UNKNOWN_OPTION` to `console.error` on **every boot**. It does **not** throw — the limiter is still created — so the app runs, but the error output is loud and will mask real problems.

Current code (`index.js:113`):

```js
const limiter = expressRateLimit({
  windowMs: 10 * 60 * 1000,
  max: 100,
  trustProxy: true,                    // ← v8: ERR_ERL_UNKNOWN_OPTION
  keyGenerator: (req) => {
    return req?.ip + "-" + (req.headers["x-forwarded-for"] || "");
  },
});
```

v8 has no top-level `trustProxy`. Trust-proxy handling moved into `validate`. Fix — delete the option:

```js
const { rateLimit } = require("express-rate-limit");

const limiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 100,
});
```

#### b) The default export is deprecated **[VERIFIED]**

`require("express-rate-limit")` still returns a callable function, but every call emits:

```
[WRN_ERL_DEPRECATED_DEFAULT_EXPORT] The default export of express-rate-limit is
deprecated and will be removed in the next major version. Use the named export
instead: import { rateLimit } from 'express-rate-limit'.
```

Switch to the named export in **both** `index.js` and `routes/authRoute.js`.

#### c) `max` → `limit` **[VERIFIED — not blocking]**

`max` is still accepted in 8.7.6. `limit` is the current name. Renaming is cleanup, not a requirement.

#### d) The `keyGenerator` should go **[VERIFIED]**

The custom key generator appends `x-forwarded-for` to `req.ip`. That header is client-controlled, so anyone can rotate it to get a fresh rate-limit bucket — the limiter is trivially bypassable.

`app.set("trust proxy", true)` is already set, so `req.ip` is already the correct client address. The custom generator adds nothing except the bypass. **Delete it.**

> Note: v8 also validates `trust proxy === true` as `ERR_ERL_PERMISSIVE_TRUST_PROXY` when the default key generator runs. Setting `app.set("trust proxy", 1)` (trust one hop) instead of `true` is the correct production configuration and silences the warning. `true` means "trust every hop", which is what makes the bypass possible in the first place.

#### `routes/authRoute.js`

Four limiters use `max` and `validate: { trustProxy: false }`. `validate.trustProxy` **still exists in v8** **[VERIFIED]** — those lines need no change beyond the named-export swap and `max` → `limit`.

### 4.2 `dotenv` v16 → v18

**v17+ prints a banner on every `config()` call** **[VERIFIED]**:

```
◇ injected env (18) from .env
```

This is intentional (dotenv added it to make silent loads visible). It appears on every boot and in every test run that imports `index.js`.

Two options:

```js
// Suppress — v17+
dotenv.config({ quiet: true });
```

```js
// Suppress — v16, also works in v18
dotenv.config({ debug: false });
```

`quiet: true` is verified working **[VERIFIED]**. Prefer it — it is the documented v17+ mechanism.

There is no API change to `config()` itself. Everything else is unaffected.

### 4.3 `helmet` v8 → v9

**Drop-in — no code change** **[VERIFIED]**. `app.use(helmet())` works identically.

The constraint is the engine: helmet 9 requires **Node `>=22.0.0`**. See §5.

### 4.4 `bcryptjs` v2 → v3

**API compatible — no code change** **[VERIFIED]**. The project uses `genSalt`, `hash`, and `compare`; all three behave identically in v3:

```js
const bcrypt = require("bcryptjs");
const salt = await bcrypt.genSalt(10);
const hashed = await bcrypt.hash("Passw0rd!", salt);
await bcrypt.compare("Passw0rd!", hashed);  // true
await bcrypt.compare("wrong", hashed);      // false
```

v3 ships as ESM + CJS with a default export. `require("bcryptjs")` returns the namespace object with `genSalt`/`hash`/`compare` as own properties, so existing destructuring works. No `engines` constraint declared.

### 4.5 `@babel/*` v7 → v8

**Works — no config change** **[VERIFIED]**. `babel.config.json` is unchanged, `babel-plugin-module-resolver` 5.0.3 works under Babel 8, and `babel-jest` 30.5.2 resolves `@babel/core` 8 correctly.

The constraint is the engine: `@babel/core` 8 requires **Node `^22.18.0 || >=24.11.0`**. See §5.

### 4.6 Everything else

`express` 5.3.0, `express-session` 1.19.0, `nodemailer` 10.6.8, `slugify` 1.6.9, `cors` 2.8.6, `express-fileupload` 1.6.0 — all same-major bumps. The application booted and served requests correctly with every one of them installed **[VERIFIED]** (with the previous `jsonwebtoken` 9.0.3 / `joi` 18.3.2 / `colors` 1.4.0 still present prior to the §12 replacements).

---

## 5. Node.js requirement

| Package | Requires |
| --- | --- |
| Current `engines` | `>=20.15.0` |
| `helmet` 9 | `>=22.0.0` |
| `@babel/core` 8 | `^22.18.0 \|\| >=24.11.0` |
| `mongoose` 9.13.6 | `>=20.19.0` |
| `joi` 18.3.2 *(if retained temporarily)* | `>=20` |
| `zod` 4.6.7 *(replacement)* | No `engines` field declared (dual CJS/ESM) |
| `jose` 5.10.0 *(replacement, recommended)* | No `engines` field declared (CJS + ESM) |
| `chalk` 4.1.2 *(replacement, recommended)* | `>=10` (CJS) |
| `chalk` 6.0.1 *(latest, deferred — §12.4)* | `>=22` (ESM-only) |
| `nodemailer` 10.6.8 | `>=20.0.0` |
| `jest` 30.5.2 | `^18.14.0 \|\| ^20 \|\| ^22 \|\| >=24` |

**`engines.node` must move to `>=22.18.0`.** The binding constraint is `@babel/core` 8, which does not support Node 20 or early Node 22.

Local machine runs **v26.15.1** — satisfies everything. The deployment target must be confirmed before upgrading:

- `vercel.json` uses `@vercel/node` without pinning a runtime, so it inherits the platform default. Verify the default is ≥22.18 before shipping, or pin it explicitly.
- There is no `.nvmrc`. Add one to stop local/CI drift.

If the deployment target cannot move to Node 22.18+, hold `helmet` at 8.x and `@babel/*` at 7.x. Everything else — including all three security fixes — works on Node 20.19+.

> **The security fixes do not require the Node bump.** `mongoose`, `joi`, and the MongoDB driver all support Node 20. Only the two cosmetic majors (`helmet` 9, Babel 8) do. If the Node upgrade is risky, fix the advisories first and defer the rest.

---

## 6. Packages to remove

### 6.1 `xss-clean` — dead dependency

Declared in `dependencies`, imported in `index.js` **but commented out**:

```js
// const xssClean = require("xss-clean");
// app.use(xssClean());
```

It is never loaded. No other file references it. It is incompatible with Express 5, which is why it was disabled.

**Remove it.** A commented-out security control is worse than none — it reads as "handled" to anyone skimming `index.js`, while XSS defence actually rests on Helmet's CSP and the fact that the API does not render user content server-side.

`package-lock.json` carries it as a real dependency, so it stays in `npm audit` output for no benefit.

### 6.2 Unmaintained but functional

| Package | Last publish | Status |
| --- | --- | --- |
| `hpp` 0.2.3 | 2020 | Stable, widely used, no replacement needed |
| `lusca` 1.7.0 | 2020 | CSRF protection, still functional |
| `node-geocoder` 4.4.1 | 2024 | Active enough |

No action required. Flagged only so a future "everything is stale" sweep does not churn them without cause.

### 6.3 Misplaced

`@babel/core` and `@babel/preset-env` are build-time tools sitting in `dependencies`. Move both to `devDependencies` — they should not be installed in a production image.

### 6.4 Replaced by planned migration

Uninstall these three once the corresponding §12 refactors are complete:

| Remove | Replace with | Details |
| --- | --- | --- |
| `jsonwebtoken` `^9.0.2` | `jose` `^5.10.0` | §12.1 |
| `joi` `^18.2.9` | `zod` `^4.6.7` | §12.2 |
| `colors` `^1.4.0` | `chalk` `^4.1.2` | §12.3 |

---

## 7. Known blocker: Jest + mongod 9.0.8

**Read this before debugging two "broken" test suites after upgrading.**

### 7.1 Symptom

After upgrading `mongoose` to 9.13.6, `tests/courses.test.js` and `tests/reviews.test.js` fail:

```
MongooseError: Operation `courses.countDocuments()` buffering timed out after 10000ms
```

The underlying connection error, visible in `db/db.js` output:

```
MongooseServerSelectionError: Missing required sub-document 'driver'
in the client metadata document
```

### 7.2 Cause

Not a Mongoose bug. Not an application bug.

Mongoose 9.13.6 pins `mongodb` **7.9.1**. Driver versions **≥ 7.6.0** fail the handshake with **mongod 9.0.8 when running inside Jest**. The current `mongoose` 9.9.1 pins `mongodb` 7.5.0, which is below that threshold — which is why the suites pass today.

### 7.3 Evidence

Isolated to a single variable by pinning the driver with `overrides` while holding Mongoose at 9.13.6:

| `mongodb` | `tests/courses.test.js` |
| --- | --- |
| 7.5.0 | **pass** |
| 7.6.0 | fail |
| 7.7.0 | fail |
| 7.8.0 | fail |
| 7.9.1 | fail |
| 7.10.1 | fail |

The failure is **Jest-specific**. The same driver version connects normally outside Jest:

| | Outside Jest | Inside Jest |
| --- | --- | --- |
| `mongodb` 7.10.1 → mongod 9.0.8 | **OK** | **FAIL** |

It is not Mongoose-specific either — a bare `new MongoClient(...).connect()` reproduces it, with no Mongoose in the stack.

Supplying `driverInfo` explicitly does **not** work around it.

### 7.4 Options

| Option | Effect | Trade-off |
| --- | --- | --- |
| **Downgrade mongod** to a version the driver handshake accepts | Restores driver ≥7.6.0 under Jest | Best fix if the mongod version is not pinned by other work |
| **Pin the driver** via `overrides: { "mongodb": "7.5.0" }` | Restores tests immediately | Reintroduces the **critical** advisory — do not ship this |
| **Use a real test database** (`mongodb-memory-server`, or point `MONGO_URI_TEST` at Atlas) | Avoids the local mongod entirely | Best long-term answer; also required for lifecycle transactions ([SYSTEM_DESIGN.md §2.4](./SYSTEM_DESIGN.md)) |
| **Upgrade mongod** to a version that accepts the newer handshake | Restores everything | Verify first — behaviour depends on the server version |

**Recommended:** stop relying on a local mongod for tests. The lifecycle work needs a replica set for transactions anyway, and `mongodb-memory-server` provides one. That resolves this issue and unblocks Phase 0 at the same time.

### 7.5 What this is not

- Not a reason to hold `mongoose` at 9.9.1 — that version carries a **critical** advisory.
- Not a production issue. The application connects normally to mongod 9.0.8 outside Jest, verified with a live register/login round trip.
- Not caused by the source changes in §4. Reproduced with completely unpatched application code.

### 7.6 Test suite context

For calibration — the suite is **already red** before any upgrade:

| | Suites | Tests |
| --- | --- | --- |
| Current deps | 19 failed / 57 passed (76) | 40 failed / 177 passed (217) |
| All-latest deps | 21 failed / 55 passed (76) | 43 failed / 174 passed (217) |

The delta is exactly the two suites in §7.1. The other 19 failing suites fail identically before and after — they are pre-existing and unrelated to dependency versions.

---

## 8. Recommended `package.json`

Not applied. Review, then follow §11.

```json
{
  "engines": {
    "node": ">=22.18.0",
    "npm": ">=10.2.4"
  },
  "dependencies": {
    "bcryptjs": "^3.0.3",
    "chalk": "^4.1.2",
    "connect-mongo": "^6.0.0",
    "cookie-parser": "^1.4.7",
    "cors": "^2.8.6",
    "dotenv": "^18.0.10",
    "express": "^5.3.0",
    "express-fileupload": "^1.6.0",
    "express-mongo-sanitize": "^2.2.0",
    "express-rate-limit": "^8.7.6",
    "express-session": "^1.19.0",
    "helmet": "^9.0.0",
    "hpp": "^0.2.3",
    "jose": "^5.10.0",
    "lusca": "^1.7.0",
    "mongoose": "^9.13.6",
    "morgan": "^1.12.1",
    "node-geocoder": "^4.4.1",
    "nodemailer": "^10.6.8",
    "slugify": "^1.6.9",
    "swagger-ui-express": "^5.0.1",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@babel/core": "^8.1.9",
    "@babel/node": "^8.1.5",
    "@babel/preset-env": "^8.1.5",
    "@faker-js/faker": "^10.6.0",
    "babel-jest": "^30.5.2",
    "babel-plugin-module-resolver": "^5.0.3",
    "jest": "^30.5.2",
    "nodemon": "^3.1.14",
    "prettier": "^3.10.3",
    "supertest": "^7.3.2"
  }
}
```

**Changes from current:** `xss-clean` removed · `@babel/core` + `@babel/preset-env` moved to dev · `jsonwebtoken` → `jose@^5.10.0`, `joi` → `zod@^4.6.7`, `colors` → `chalk@^4.1.2` (§12) · version bumps · `engines.node` raised.

**Why `jose@^5.10.0` and `chalk@^4.1.2` instead of `6.x`:** both `jose@6.3.1` and `chalk@6.0.1` are ESM-only and fail under this repo's Jest 30.2.0 configuration without ESM/transform changes — see §12.4. `zod@4.6.7` is dual CJS/ESM and works in both Node and Jest immediately.

**Deliberately not included:** an `overrides` block. Pinning `mongodb` would fix §7 at the cost of reintroducing a critical advisory. Resolve the test-database question instead.

---

## 9. New dependencies for the lifecycle

Required by [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) and [PRD_BOOTCAMP_LIFECYCLE.md](./PRD_BOOTCAMP_LIFECYCLE.md). **Add each in the phase that needs it** — not upfront.

| Need | Package | Phase | Why |
| --- | --- | --- | --- |
| Transactions | none — built into Mongoose 9 | 0 | Needs a **replica set**, not a package |
| Test replica set | `mongodb-memory-server` | 0 | Also resolves §7 |
| Scheduled jobs | `node-cron` or BullMQ | 6 | Due reminders, review SLA breach detection |
| Object storage | `@aws-sdk/client-s3` | v2 | Local filesystem is ephemeral on serverless |
| Email queue | BullMQ (optional) | 6 | Only if notification volume justifies it |

**Do not add these yet.** Every one is speculative until its phase begins.

---

## 10. Verification performed

Every claim in this document was tested, not read. In an isolated directory with a fresh install:

| Check | Result |
| --- | --- |
| All latest versions resolve together | Yes — no peer conflicts |
| `npm audit` all-latest | 18 moderate, **0 high, 0 critical** |
| Production deps flagged | **Zero** |
| App boots with all-latest | Yes — server starts, DB connects |
| `GET /api/v1/bootcamps` | 200 |
| `GET /api/v1/auth/csrf-token` | 200 |
| `POST /auth/register` | 200 + JWT — **bcryptjs 3 works** |
| `POST /auth/login` | 200 + JWT |
| Joi validation error shape | Correct `{ path: message }` map, `source: "body"` |
| `helmet` 9 as drop-in | `app.use(helmet())` works |
| `bcryptjs` 3 `genSalt`/`hash`/`compare` | Identical behaviour |
| Babel 8 + `module-resolver` | Transforms correctly |
| `babel-jest` 30.5.2 + Babel 8 | Test suite runs |
| `dotenv` 18 banner | Confirmed; `quiet: true` suppresses |
| `express-rate-limit` v8 `trustProxy` | Logs `ERR_ERL_UNKNOWN_OPTION`, does **not** throw |
| `express-rate-limit` v8 default export | Works, emits deprecation warning |
| `express-rate-limit` v8 `max` | Still accepted |
| `express-rate-limit` v8 `validate.trustProxy` | Still exists |
| Full test suite, current vs all-latest | 19 → 21 failing suites; delta isolated to §7 |
| `npm audit` on `jose@5.10.0` + `zod@4.6.7` + `chalk@4.1.2` | **0 vulnerabilities** |
| `npm audit` on `jose@6.3.1` + `chalk@6.0.1` | **0 vulnerabilities** |
| `jose@5.10.0` HS256 `SignJWT` + `jwtVerify` round trip (CJS) | Works (`exp` set, payload verified) |
| `zod@4.6.7` `z.looseObject`, `z.email`, `z.url`, `z.coerce.number`, `z.enum`, `.regex` | Works; `error.issues` maps `{ path: message }`; `.passthrough()` and `z.string().email` still exist |
| `chalk@4.1.2` style checks (CJS) | `bgGreen.bold`, `green.bold.inverse`, `bgMagenta.bold`, `blue.underline.bold`, `blueBright`, `magentaBright` are functions; `brightBlue`, `brightMagenta`, `rainbow` are `undefined` |
| Node 26.15.1 `require(esm)` on `jose@6.3.1` / `chalk@6.0.1` | `require("jose")` exposes named exports; `require("chalk")` exposes `.default` only (`chalk.green` is `undefined`) |
| Jest 30.2.0 (`testEnvironment: "node"`) on `jose@5` + `zod@4` + `chalk@4` | **3/3 passed** |
| Jest 30.2.0 (`testEnvironment: "node"`) on `jose@6` + `chalk@6` | **2/2 failed** (`SyntaxError: Cannot use import statement outside a module`) |

**Not verified:** behaviour on Node 22.18 (or Node 20) specifically (local is 26.15.1), the Vercel runtime version, the full application test suite after executing the §12 source refactors, endpoint-by-endpoint Zod schema parity, and Jest with custom `transformIgnorePatterns` for `jose@6` / `chalk@6`. Confirm before deploying.

---

## 11. Upgrade procedure

Do not run `npm audit fix --force` — it downgrades Jest across a major boundary.

### Step 1 — Fix the advisories first (low risk, Node 20 compatible)

```bash
npm install mongoose@^9.13.6 joi@^18.3.2
npm audit
```

Expect **0 high, 0 critical** in production dependencies. This is the urgent part and needs no Node bump. (If you proceed straight to the `joi` → `zod` swap in Step 5b, you can skip bumping `joi`.)

Expect the two suites in §7 to start failing. That is expected — resolve it in Step 4.

### Step 2 — Confirm the Node target

Verify the Vercel runtime is ≥22.18.0, or pin it in `vercel.json`. Add a `.nvmrc`. Update `engines.node`.

**If Node cannot move to 22.18+:** stop here. Hold `helmet` at `^8.0.0` and `@babel/*` at `^7.x`. Everything else — including `jose@^5.10.0`, `zod@^4.6.7`, and `chalk@^4.1.2` — is safe on Node 20.19+.

### Step 3 — Apply the upgrade source changes

1. `index.js` — named `rateLimit` import, remove top-level `trustProxy`, delete the custom `keyGenerator`, `max` → `limit`
2. `routes/authRoute.js` — named `rateLimit` import, `max` → `limit`
3. `index.js` — `dotenv.config({ quiet: true })`
4. `index.js` — delete the commented `xss-clean` import and `app.use`
5. `index.js` — `app.set("trust proxy", 1)` instead of `true`
6. `package.json` — remove `xss-clean`, move `@babel/core` + `@babel/preset-env` to `devDependencies`

### Step 4 — Resolve the test database

Point `MONGO_URI_TEST` at a replica set, or adopt `mongodb-memory-server`. This fixes §7 and is a Phase 0 prerequisite regardless.

### Step 5 — Install the upgraded dependencies

```bash
npm install
npm audit          # expect 0 high / 0 critical
npm test           # expect the same 19 pre-existing failures, no more
```

### Step 5b — Replace `jsonwebtoken`, `joi`, and `colors` (§12)

Do one swap per commit so each refactor stays independently revertable:

```bash
# 1. jsonwebtoken -> jose (follow §12.1)
npm uninstall jsonwebtoken && npm install jose@^5.10.0

# 2. joi -> zod (follow §12.2)
npm uninstall joi && npm install zod@^4.6.7

# 3. colors -> chalk (follow §12.3)
npm uninstall colors && npm install chalk@^4.1.2
```

Run `npm test` after each swap and update companion docs (`README.md`, `docs/API_REFERENCE.md`, `docs/DATABASE_SCHEMA.md`, `docs/SYSTEM_DESIGN.md`) that still mention Joi or `jsonwebtoken`.

### Step 6 — Verify

```bash
npm run dev
curl localhost:4444/api/v1/bootcamps
curl -X POST localhost:4444/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Check","email":"check@example.com","password":"Passw0rd!"}'
```

Boot log should be clean — no `ERR_ERL_UNKNOWN_OPTION`, no `WRN_ERL_DEPRECATED_DEFAULT_EXPORT`, no dotenv banner.

### Rollback

Each step is independently revertable. Step 1 alone clears all three advisories and is the highest value per unit of risk — if anything else goes wrong, keep Step 1 and revert the rest.

---

## 12. Planned replacements: `jose`, `zod`, `chalk`

Requested replacements to modernize JWT handling, request validation, and terminal logging. **Not yet applied.**

| Current | Recommended target | Latest on npm | Module format (target) | Runtime deps | Audit (target) |
| --- | --- | --- | --- | --- | --- |
| `jsonwebtoken` `^9.0.2` | **`jose` `^5.10.0`** | `6.3.1` | Dual CJS + ESM (`6.3.1` is ESM-only) | 0 | **0** **[VERIFIED]** |
| `joi` `^18.2.9` | **`zod` `^4.6.7`** | `4.6.7` | Dual CJS + ESM | 0 | **0** **[VERIFIED]** |
| `colors` `^1.4.0` | **`chalk` `^4.1.2`** | `6.0.1` | CJS (`6.0.1` is ESM-only, Node `>=22`) | 2 (`ansi-styles`, `supports-color`) | **0** **[VERIFIED]** |

### 12.1 `jsonwebtoken` → `jose` (`^5.10.0`)

**Key behavioural differences vs `jsonwebtoken`:**

- **Async API:** `new SignJWT(...).sign()` and `jwtVerify()` return Promises; `jwt.sign` / `jwt.verify` are synchronous.
- **Key type:** `jose` requires a `Uint8Array` / `KeyObject` (e.g. `new TextEncoder().encode(process.env.JWT_SECRET)`), not a raw string.
- **Algorithm pinning:** explicitly set `{ alg: "HS256" }` when signing and pass `{ algorithms: ["HS256"] }` when verifying (prevents algorithm-confusion attacks).
- **Return shape:** `jwtVerify()` resolves to `{ payload, protectedHeader }` instead of returning the decoded payload directly.
- **Secret strength:** keep `JWT_SECRET` at ≥32 random bytes (256 bits) in production for HS256.

**Files to update:**

| File | Change |
| --- | --- |
| `models/UserModel.js` (L4, L55–59) | Replace `jsonwebtoken` with `SignJWT`; make `getSignedJwtToken` `async` |
| `middleware/auth.js` (L1, L27) | Replace `jwt.verify(...)` with `const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] })` |
| `controllers/authController.js` (L22, L56, L152, L226, L237–259) | Make `sendTokenResponse` `async`, `await user.getSignedJwtToken()`, and `await sendTokenResponse(...)` at all 4 call sites so rejections flow into `asyncHandler` |
| `tests/auth_rate_limit.test.js` (L9) | Change `getSignedJwtToken: () => "mock-jwt-token"` to `jest.fn().mockResolvedValue("mock-jwt-token")` (a sync return still resolves under `await`, but matching the async contract is clearer) |
| `tests/auth_protect_lean.test.js` (L3, L6, L21) | Switch `jest.mock("jsonwebtoken")` → `jest.mock("jose")` and `jwtVerify.mockResolvedValue({ payload: { id: ... } })` |
| `tests/auth_security.test.js` (L1, L6, L35, L49, L69) | Same mock swap; use `mockRejectedValue(new Error(...))` for the invalid-token test |
| `tests/read_queries_lean.test.js` (L2, L24–26, L75) | Same mock swap |

No `JsonWebTokenError` / `TokenExpiredError` checks exist in `middleware/error.js` — `middleware/auth.js` catches all verification errors and returns a `401` `ErrorResponse`.

**Example conversion (`models/UserModel.js` & `middleware/auth.js`):**

```js
// Signing (models/UserModel.js)
const { SignJWT } = require("jose");

const getJwtSecret = () => new TextEncoder().encode(process.env.JWT_SECRET);

UserSchema.methods.getSignedJwtToken = async function () {
  return new SignJWT({ id: this._id.toString(), name: this.name })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(process.env.JWT_EXPIRE || "30d")
    .sign(getJwtSecret());
};

// Verifying (middleware/auth.js)
const { jwtVerify } = require("jose");

const { payload } = await jwtVerify(token, getJwtSecret(), {
  algorithms: ["HS256"],
});
const userQuery = User.findById(payload.id);
```

### 12.2 `joi` → `zod` (`^4.6.7`)

Replacing `joi` eliminates the open **HIGH** advisory on `joi` `18.0.0–18.3.0` (§3.1) and drops a dependency with zero runtime sub-dependencies.

**Files to update:**

- `middleware/validate.js` (L6, L10–13) — replace `schema.validate(req[property], { abortEarly: false })` and `error.details` with `schema.safeParse(req[property])` and `result.error.issues`, keeping the same `new ErrorResponse("Validation Error", 400, errors, property)` response shape.
- All 6 schema files in `utils/validators/`:
  - `authValidator.js` (6 schemas — all allow unknown keys; `passwordRegex` + custom message)
  - `bootcampValidator.js` (`bootcampSchema` — allows unknown keys; `careers` enum array, `uri()`, `email()`, `max()`, booleans)
  - `commonValidator.js` (`idSchema` 24-char hex ObjectId; `querySchema` allowing unknown filter keys)
  - `courseValidator.js` (`createCourseSchema`, `updateCourseSchema` — allow unknown keys; `minimumSkill` enum, `bootcamp` 24-char hex)
  - `reviewValidator.js` (`createReviewSchema`, `updateReviewSchema` — allow unknown keys; `rating` 1–10, `bootcamp` 24-char hex)
  - `userValidator.js` (`createUserSchema`, `updateUserSchema` — allow unknown keys; `role` enum)
- `tests/password_complexity.test.js` (L22, L28, L31, L49, L55, L58) — calls `.validate()` directly; switch to `.safeParse()` and assert `result.success`.
- `routes/*.js` — **no changes needed** as long as `validate(schema, property = "body")` keeps its middleware signature.

**Joi → Zod 4 mapping:**

| Joi | Zod 4 | Note |
| --- | --- | --- |
| `Joi.object({ ... }).unknown(true)` | `z.looseObject({ ... })` *(or `.passthrough()`)* | Both verified present in `zod@4.6.7` **[VERIFIED]** |
| `Joi.string().email()` | `z.email()` | `z.string().email` also still exists in `4.6.7` **[VERIFIED]** |
| `Joi.string().uri()` | `z.url()` | **[VERIFIED]** |
| `Joi.string().hex().length(24)` | `z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid ObjectId")` | Used for `:id` and `bootcamp` refs |
| `Joi.string().valid("a", "b")` | `z.enum(["a", "b"])` | **[VERIFIED]** |
| `Joi.string().pattern(re).messages(...)` | `z.string().regex(re, msg)` | **[VERIFIED]** |
| `Joi.number().integer().min(1)` on `req.query` | `z.coerce.number().int().min(1)` | `req.query` values arrive as strings; Joi coerces implicitly, Zod needs `z.coerce` **[VERIFIED]** |
| `schema.validate(input, { abortEarly: false })` | `schema.safeParse(input)` | Zod collects all issues by default in `result.error.issues` **[VERIFIED]** |

> **Express 5 caveat:** `req.query` is a getter in Express 5, so do not blindly assign `req[property] = result.data` inside `middleware/validate.js`. Validate without mutating `req.query` (matching current behaviour).

**Example conversion (`middleware/validate.js`):**

```js
const validate =
  (schema, property = "body") =>
  (req, res, next) => {
    const result = schema.safeParse(req[property]);

    if (!result.success) {
      const errors = {};
      for (const issue of result.error.issues) {
        errors[issue.path.join(".")] = issue.message;
      }
      return next(new ErrorResponse("Validation Error", 400, errors, property));
    }

    next();
  };
```

### 12.3 `colors` → `chalk` (`^4.1.2`)

Unlike `colors`, **`chalk` does not monkey-patch `String.prototype`**. Every file that styles output must import `chalk` explicitly and wrap strings (`chalk.green.bold("...")`).

**Files currently calling `require("colors")` (5 active):**

| File | Lines to update |
| --- | --- |
| `index.js` | L16, L61 (`.bgGreen.bold`), L212–213 (`.green.bold.inverse`), L219 (`.bgRed.bold`) — also remove commented-out `colors` code on L241, L380–L427 |
| `seeder.js` | L4, L25 (`.red.bold`), L86 (`.red.bold`), L92 (`.green.bold`), L106 (`.red.bold`), L113 (`.green.inverse`), L123 (`.yellow`) |
| `scripts/test_geocoder.js` | L1, L22 (`.yellow.inverse`), L25 (`.green.inverse`), L29 (`.red.inverse`) |
| `utils/geocoder.js` | L1, L68 (`.yellow`), L84 (`.yellow`) |
| `_data/seed.js` | L5, L19 (`.cyan.bold`), L22 (`.red.bold`), L44 (`.green.bold`) — legacy script with deprecated Mongoose 5 connection options; consider removing instead of migrating |

**Files relying on the global `String.prototype` side effect *without* importing `colors` (5 active):**

| File | Lines to update |
| --- | --- |
| `db/db.js` | L12 (`.yellow.bold`), L18 (`.blue.underline.bold`) |
| `middleware/logger.js` | L5 (`.bgMagenta.bold`, `.green`, `.brightBlue`, `.brightMagenta`) — **rename required**, see below |
| `models/BootcampModel.js` | L118 (`.green.bold`), L134 (`.yellow`), L140 (`.yellow`) |
| `models/CourseModel.js` | L56 (`.blue`) |
| `models/ReviewModel.js` | L45 (`.rainbow.bold`) — **no equivalent in `chalk`**, see below |

**Method mismatches verified in `chalk@4.1.2` [VERIFIED]:**

- `models/ReviewModel.js:45` — `chalk.rainbow` is **`undefined`**. Replace with a supported style such as `chalk.cyan.bold("Calculate Average Rating...")` or `chalk.magenta.bold(...)`.
- `middleware/logger.js:5` — `chalk.brightBlue` and `chalk.brightMagenta` are **`undefined`**. Use `chalk.blueBright(...)` and `chalk.magentaBright(...)`.

### 12.4 Why CJS lines (`jose@5`, `chalk@4`) over `6.x` today

This repository is CommonJS (no `"type": "module"` in `package.json`) and runs Jest 30.2.0 with `testEnvironment: "node"` and no `transformIgnorePatterns` override. Both `6.x` majors are pure ESM:

| Package | Node 26.15.1 `require()` | Jest 30.2.0 (`testEnvironment: "node"`) | `engines.node` |
| --- | --- | --- | --- |
| `jose@5.10.0` | OK (CJS) **[VERIFIED]** | **PASS** **[VERIFIED]** | *(none declared)* |
| `jose@6.3.1` | OK via `require(esm)` (named exports) **[VERIFIED]** | **FAIL** (`SyntaxError: Cannot use import statement outside a module`) **[VERIFIED]** | *(none declared)* |
| `zod@4.6.7` | OK (dual CJS/ESM) **[VERIFIED]** | **PASS** **[VERIFIED]** | *(none declared)* |
| `chalk@4.1.2` | OK (CJS) **[VERIFIED]** | **PASS** **[VERIFIED]** | `>=10` |
| `chalk@6.0.1` | Returns namespace; `chalk.green` is `undefined`, requires `.default` **[VERIFIED]** | **FAIL** (`SyntaxError: Cannot use import statement outside a module`) **[VERIFIED]** | `>=22` |

`jose@^5.10.0` and `chalk@^4.1.2` avoid Jest breakage and keep the migration focused purely on API changes. Revisit `jose@6` and `chalk@6` only if the repo migrates to native ESM (or configures Jest ESM / `transformIgnorePatterns` and confirms the deployment runtime supports `require(esm)`).

---

**Document version**: 1.1
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
