# Dependencies

| Field            | Value                                                                                                                                                                               |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System           | bootcamp-api (`apiNodeJS`)                                                                                                                                                          |
| Document version | 2.0                                                                                                                                                                                 |
| Status           | **Applied and verified** — upgrades, `jose`/`zod`/`chalk` replacements, and Jest+Babel → Vitest 5 migration complete                                                                |
| Owner            | SOURAV ROY                                                                                                                                                                          |
| Last updated     | 2026-12-20                                                                                                                                                                          |
| Registry         | npm (`package-lock.json` verified)                                                                                                                                                  |
| Companion docs   | [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) · [PROJECT_FLOW.md](./PROJECT_FLOW.md) · [API_REFERENCE.md](./API_REFERENCE.md) · [SETUP_AND_CONFIGURATION.md](./SETUP_AND_CONFIGURATION.md) |

> **Status summary.** All dependency upgrades, the three package replacements (`jsonwebtoken` → `jose@5.10.0`, `joi` → `zod@4.6.7`, `colors` → `chalk@4.1.2`), dead dependency removal (`xss-clean`), and the test runner migration (Jest + Babel → **Vitest 5.1.2**) are **applied**. Production `npm audit --omit=dev` reports **0 vulnerabilities**.

---

## Table of Contents

1. [Executive summary](#1-executive-summary)
2. [Installed version inventory](#2-installed-version-inventory)
3. [Security audit results](#3-security-audit-results)
4. [Applied breaking-change & replacement edits](#4-applied-breaking-change--replacement-edits)
5. [Node.js requirement](#5-nodejs-requirement)
6. [Removed packages](#6-removed-packages)
7. [Test database & Jest → Vitest migration](#7-test-database--jest--vitest-migration)
8. [Applied `package.json`](#8-applied-packagejson)
9. [Future lifecycle dependencies (not installed)](#9-future-lifecycle-dependencies-not-installed)
10. [Verification performed](#10-verification-performed)

---

## 1. Executive summary

| Metric                  | Before (v1.1 audit)      | After (**applied**)                                                        |
| ----------------------- | ------------------------ | -------------------------------------------------------------------------- |
| Production dependencies | 25                       | **22** (`xss-clean` removed, 2 `@babel/*` removed, 3 swaps applied)        |
| Dev dependencies        | 10 (Jest + Babel)        | **6** (`vitest@5.1.2`, `mongodb-memory-server@12.1.0`; Jest/Babel removed) |
| Total audited packages  | 802+                     | **291** (`511` packages removed)                                           |
| **Critical** advisories | 2                        | **0**                                                                      |
| **High** advisories     | 1                        | **0**                                                                      |
| Moderate advisories     | 19 (dev-only)            | **2** (`nodemon` → `minimatch`, dev-only)                                  |
| `npm audit --omit=dev`  | 3 flagged                | **0 vulnerabilities**                                                      |
| Node.js required        | `>=20.15.0`              | **`>=22.18.0`** (`.nvmrc`: `22.18.0`)                                      |
| Test suite result       | 57 pass / 19 fail (Jest) | **80 / 80 files, 255 / 255 tests pass (Vitest 5.1.2)**                     |

---

## 2. Installed version inventory

Exact resolved versions verified from `package-lock.json` (`291` total packages, `0` peer conflicts):

### 2.1 Production dependencies (22)

| Package                  | Declared   | Installed   | Previous             | Status                                                  |
| ------------------------ | ---------- | ----------- | -------------------- | ------------------------------------------------------- |
| `bcryptjs`               | `^3.0.3`   | **3.0.3**   | 2.4.3                | Upgraded                                                |
| `chalk`                  | `^4.1.2`   | **4.1.2**   | `colors@1.4.0`       | **Replaced** (`colors` → `chalk`, CJS)                  |
| `connect-mongo`          | `^6.0.0`   | **6.0.0**   | 6.0.0                | Current                                                 |
| `cookie-parser`          | `^1.4.7`   | **1.4.7**   | 1.4.7                | Current                                                 |
| `cors`                   | `^2.8.6`   | **2.8.6**   | 2.8.5                | Upgraded                                                |
| `dotenv`                 | `^18.0.10` | **18.0.10** | 16.6.1               | Upgraded (`quiet: true`)                                |
| `express`                | `^5.3.0`   | **5.3.0**   | 5.2.1                | Upgraded                                                |
| `express-fileupload`     | `^1.6.0`   | **1.6.0**   | 1.5.1                | Upgraded                                                |
| `express-mongo-sanitize` | `^2.2.0`   | **2.2.0**   | 2.2.0                | Current (in-place Express 5 usage)                      |
| `express-rate-limit`     | `^8.7.6`   | **8.7.6**   | 7.4.1                | Upgraded (named `rateLimit`, `limit`, `trust proxy: 1`) |
| `express-session`        | `^1.19.0`  | **1.19.0**  | 1.18.2               | Upgraded                                                |
| `helmet`                 | `^9.0.0`   | **9.0.0**   | 8.0.0                | Upgraded (requires Node `>=22.0.0`)                     |
| `hpp`                    | `^0.2.3`   | **0.2.3**   | 0.2.3                | Current (unmaintained, stable)                          |
| `jose`                   | `^5.10.0`  | **5.10.0**  | `jsonwebtoken@9.0.2` | **Replaced** (`jsonwebtoken` → `jose`, dual CJS/ESM)    |
| `lusca`                  | `^1.7.0`   | **1.7.0**   | 1.7.0                | Current (unmaintained, functional)                      |
| `mongoose`               | `^9.13.6`  | **9.13.6**  | 9.9.1                | Upgraded (clears critical advisory)                     |
| `morgan`                 | `^1.12.1`  | **1.12.1**  | 1.12.1               | Current                                                 |
| `node-geocoder`          | `^4.4.1`   | **4.4.1**   | 4.4.1                | Current                                                 |
| `nodemailer`             | `^10.6.8`  | **10.6.8**  | 10.1.4               | Upgraded                                                |
| `slugify`                | `^1.6.9`   | **1.6.9**   | 1.6.6                | Upgraded                                                |
| `swagger-ui-express`     | `^5.0.1`   | **5.0.1**   | 5.0.1                | Current                                                 |
| `zod`                    | `^4.6.7`   | **4.6.7**   | `joi@18.2.9`         | **Replaced** (`joi` → `zod`, clears high advisory)      |

### 2.2 Dev dependencies (6)

| Package                 | Declared  | Installed  | Purpose                                                                                       |
| ----------------------- | --------- | ---------- | --------------------------------------------------------------------------------------------- |
| `@faker-js/faker`       | `^10.6.0` | **10.6.0** | Fixture generation                                                                            |
| `mongodb-memory-server` | `^12.1.0` | **12.1.0** | Fallback ephemeral MongoDB (`8.3.16` binary cached on Windows) when `MONGO_URI_TEST` is unset |
| `nodemon`               | `^3.1.14` | **3.1.14** | Development auto-reload server                                                                |
| `prettier`              | `^3.10.3` | **3.10.3** | Code formatting (`npm run format` & CI check)                                                 |
| `supertest`             | `^7.3.2`  | **7.3.2**  | HTTP integration testing                                                                      |
| `vitest`                | `^5.1.2`  | **5.1.2**  | Test runner (`npm test` = `vitest run`, `npm run test:watch` = `vitest`)                      |

### 2.3 Transitive MongoDB driver

`mongoose@9.13.6` declares `mongodb: "~7.9"` and npm hoists **`mongodb@7.9.1`** to the top level of `node_modules/mongodb` (no nested copy under `node_modules/mongoose`). Driver `7.9.1` is outside the critical advisory range (`3.3.3 – 7.9.0-dev`).

---

## 3. Security audit results

| Command                              | Result                                                           |
| ------------------------------------ | ---------------------------------------------------------------- |
| `npm audit --omit=dev`               | **0 vulnerabilities** (0 low, 0 moderate, 0 high, 0 critical)    |
| `npm audit` (full incl. devDeps)     | **2 moderate** (`nodemon` → `minimatch`), **0 high, 0 critical** |
| CI gate (`.github/workflows/ci.yml`) | `npm audit --omit=dev --audit-level=high`                        |

The two previously open **critical** advisories (`mongoose` / `mongodb`) and one **high** advisory (`joi`) are resolved. Removing Jest and Babel also eliminated 18 moderate dev-only advisories, dropping full audit findings from **22 → 2** (both dev-only via `nodemon`). Do **not** run `npm audit fix --force`.

---

## 4. Applied breaking-change & replacement edits

| Package                        | Applied changes                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `express-rate-limit` v8        | Switched to named `const { rateLimit } = require("express-rate-limit")` in `index.js` and `routes/authRoute.js`; replaced `max` with `limit`; removed top-level `trustProxy` and spoofable `x-forwarded-for` custom `keyGenerator`; set `app.set("trust proxy", 1)`; added `standardHeaders: true, legacyHeaders: false`. Zero `ERR_ERL_*` / `WRN_ERL_*` warnings.                                                                                                        |
| `dotenv` v18                   | Updated `index.js` and `seeder.js` to `dotenv.config({ quiet: true })`. Zero startup banners.                                                                                                                                                                                                                                                                                                                                                                             |
| `helmet` v9                    | Drop-in `app.use(helmet())` on Node `>=22.18.0`.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `bcryptjs` v3                  | API-compatible (`genSalt`, `hash`, `compare`).                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `jsonwebtoken` → `jose@5.10.0` | `models/UserModel.js` uses `async getSignedJwtToken()` with `SignJWT`, `{ alg: "HS256" }`, `TextEncoder` secret, `iat`, and `exp`; `middleware/auth.js` uses `await jwtVerify(token, secret, { algorithms: ["HS256"] })` and reads `payload.id` (`console.log(decoded)` removed); `controllers/authController.js` makes `sendTokenResponse` `async` and `await`s it at all 4 call sites; `middleware/async.js` returns `Promise.resolve(fn(req, res, next)).catch(next)`. |
| `joi` → `zod@4.6.7`            | `middleware/validate.js` uses `schema.safeParse(req[property])` and maps `result.error.issues` without mutating Express 5's `req.query` getter. All 6 modules in `utils/validators/*.js` migrated to Zod 4 (`z.looseObject`, `z.email`, `z.url` restricted to `http:`/`https:`, `z.coerce.number().int().min(1)`, 24-hex ObjectId regex, `scholarshipsAvailable` plural, plus new `radiusParamsSchema`).                                                                  |
| `colors` → `chalk@4.1.2`       | Explicit `require("chalk")` in `index.js`, `db/db.js`, `middleware/logger.js` (`blueBright`/`magentaBright`), `models/BootcampModel.js`, `models/CourseModel.js`, `models/ReviewModel.js` (`.rainbow.bold` → `chalk.cyan.bold`), `utils/geocoder.js`, `seeder.js`, and `scripts/test_geocoder.js`. Zero `String.prototype` monkey-patching.                                                                                                                               |

> **Why `jose@5.10.0` and `chalk@4.1.2` (not `6.x`):** both `6.x` majors are ESM-only. Staying on the CJS-compatible lines avoids `require(esm)` namespace quirks (`chalk@6` exposes `.default` only under `require()`) and keeps the entire CommonJS codebase consistent.

---

## 5. Node.js requirement

| File / Package                | Requirement                          |
| ----------------------------- | ------------------------------------ |
| `package.json` `engines.node` | **`>=22.18.0`**                      |
| `package.json` `engines.npm`  | **`>=10.2.4`**                       |
| `.nvmrc`                      | **`22.18.0`**                        |
| `helmet` `9.0.0`              | `>=22.0.0`                           |
| `mongoose` `9.13.6`           | `>=20.19.0`                          |
| `nodemailer` `10.6.8`         | `>=20.0.0`                           |
| GitHub Actions CI matrix      | `["22.x", "24.x"]`                   |
| Vercel runtime                | Selected via `engines.node` (`22.x`) |

`license` in `package.json` was also aligned to `"MIT"` to match `LICENSE`.

---

## 6. Removed packages

| Removed package                                                                   | Reason                                                                                 |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `xss-clean`                                                                       | Dead, commented out in `index.js`, incompatible with Express 5                         |
| `jsonwebtoken`                                                                    | Replaced by `jose@^5.10.0`                                                             |
| `joi`                                                                             | Replaced by `zod@^4.6.7` (also cleared high advisory)                                  |
| `colors`                                                                          | Replaced by `chalk@^4.1.2`                                                             |
| `jest`, `babel-jest`                                                              | Replaced by `vitest@^5.1.2` (also cleared 18 moderate dev-only advisories)             |
| `@babel/core`, `@babel/node`, `@babel/preset-env`, `babel-plugin-module-resolver` | No longer needed after removing Jest; deleted `babel.config.json` and `jest.config.js` |

---

## 7. Test database & Jest → Vitest migration

Previously, under **Jest + Babel**, upgrading `mongoose` to `9.13.6` (`mongodb@7.9.1`) triggered a Jest-VM-specific handshake failure against local `mongod 9.0.8` (`MongooseServerSelectionError: Missing required sub-document 'driver'`).

**Under Vitest 5.1.2, that failure is completely gone:**

- Direct probe of `vitest` + `mongoose@9.13.6` (`mongodb@7.9.1`) → local `mongod 9.0.8`: **PASS** (`66ms` connect, `1.81s` total).
- `vitest.config.mjs` runs `tests/**/*.test.js` and `utils/csrf/**/*.test.js` with `environment: "node"`, `globals: true`, `fileParallelism: false`, and `globalSetup: ["./tests/globalSetup.mjs"]`.
- `tests/globalSetup.mjs` respects `process.env.MONGO_URI_TEST` when explicitly set (used by GitHub Actions `services: mongo:8` with `MONGOMS_DISABLE_POSTINSTALL: "1"`) and otherwise starts `mongodb-memory-server@12.1.0` automatically (`mongod-x64-win32-8.3.16.exe` cached locally on Windows).
- `tests/helpers/cjsMock.js` replaces `jest.mock()` for CommonJS modules inside Vitest 5.
- `tests/globalSetup.js` and `tests/globalTeardown.js` were removed in favor of `tests/globalSetup.mjs`.

---

## 8. Applied `package.json`

```json
{
  "name": "bootcamp-api",
  "version": "1.0.1",
  "main": "index.js",
  "engines": {
    "node": ">=22.18.0",
    "npm": ">=10.2.4"
  },
  "scripts": {
    "start": "node index.js",
    "dev": "nodemon --inspect index.js",
    "format": "prettier --write .",
    "test": "vitest run",
    "test:watch": "vitest",
    "seed": "node seeder.js -i",
    "seed:destroy": "node seeder.js -d",
    "seed:test": "node seeder.js -i --test",
    "seed:test:destroy": "node seeder.js -d --test"
  },
  "license": "MIT",
  "devDependencies": {
    "@faker-js/faker": "^10.6.0",
    "mongodb-memory-server": "^12.1.0",
    "nodemon": "^3.1.14",
    "prettier": "^3.10.3",
    "supertest": "^7.3.2",
    "vitest": "^5.1.2"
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
  }
}
```

---

## 9. Future lifecycle dependencies (not installed)

Still deferred until the **[PLANNED]** lifecycle phases in [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) and [PRD_BOOTCAMP_LIFECYCLE.md](./PRD_BOOTCAMP_LIFECYCLE.md) begin:

| Need                                           | Package                                   | Phase |
| ---------------------------------------------- | ----------------------------------------- | ----- |
| Multi-document transactions                    | Built into Mongoose 9 (needs replica set) | 0     |
| Scheduled jobs (reminders, SLA checks)         | `node-cron` or BullMQ                     | 6     |
| Persistent object storage (serverless uploads) | `@aws-sdk/client-s3`                      | v2    |

---

## 10. Verification performed

| Check                                                                 | Result                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `npm install` (22 prod, 6 dev, 291 total)                             | Clean, 0 peer conflicts                                          |
| `npm audit --omit=dev`                                                | **0 vulnerabilities**                                            |
| `npm audit` (full)                                                    | **2 moderate** (`nodemon` → `minimatch`), **0 high, 0 critical** |
| Direct Vitest + `mongoose@9.13.6` + local `mongod 9.0.8`              | **PASS** (`66ms` connect)                                        |
| Full `npm test` (`vitest run`)                                        | **80/80 test files, 255/255 tests passed** (`73.05s`)            |
| `ERR_ERL_*` / `WRN_ERL_*` / dotenv banner warnings                    | **None**                                                         |
| Prettier check on source directories                                  | **PASS**                                                         |
| Leftover scan (`jsonwebtoken`, `joi`, `colors`, `xss-clean`, `jest.`) | **0 remaining in app/test code**                                 |

---

**Document version**: 2.0
**Last updated**: 2026-12-20
**Maintained by**: SOURAV ROY
