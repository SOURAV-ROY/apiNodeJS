/* Complete source-verified DevCamper API v1 specification for the Home Page Docs & Playground.
 * Mirrors routes/*.js, utils/validators/*.js, models/*.js, middleware/*.js, and index.js.
 */
(function () {
  "use strict";

  const PASSWORD_REGEX_STR =
    "^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[@$!%*?&_#^()\\-+=\\[\\]{}|:<>,.~]).{6,}$";
  const PASSWORD_RULE =
    "Min 6 chars; must include ≥1 uppercase, ≥1 lowercase, ≥1 digit, and ≥1 special char (@$!%*?&_#^()-+=[]{}|:<>,.~)";
  const OBJECT_ID_REGEX = "^[0-9a-fA-F]{24}$";
  const RESET_TOKEN_REGEX = "^[0-9a-fA-F]{40}$";
  const CAREERS_ENUM = [
    "Web Development",
    "Mobile Development",
    "UI/UX",
    "Data Science",
    "Business",
    "Other",
  ];
  const SKILL_ENUM = ["beginner", "intermediate", "advanced"];
  const ALL_ROLES = ["user", "publisher", "admin"];

  const BOOTCAMP_SORT_FIELDS = [
    "name",
    "averageCost",
    "averageRating",
    "createdAt",
    "updatedAt",
    "housing",
    "jobAssistance",
    "jobGuarantee",
    "acceptGi",
  ];
  const COURSE_SORT_FIELDS = [
    "title",
    "tuition",
    "weeks",
    "minimumSkill",
    "scholarshipsAvailable",
    "createdAt",
    "updatedAt",
  ];
  const REVIEW_SORT_FIELDS = ["title", "rating", "createdAt", "updatedAt"];
  const USER_SORT_FIELDS = ["name", "email", "role", "createdAt", "updatedAt"];

  const commonQueryParams = (sortFields) => [
    {
      name: "select",
      type: "string",
      required: false,
      rules: [
        "Comma-separated field projection (e.g. name,slug,housing)",
        "Blocks + inclusions & sensitive fields (password, resetPasswordToken, resetPasswordExpire)",
      ],
      defaultVal: "All visible fields",
      example: "name,description,averageCost",
    },
    {
      name: "sort",
      type: "string",
      required: false,
      rules: [
        "Comma-separated; prefix with - for descending",
        `Allowed: ${sortFields.join(", ")}`,
      ],
      defaultVal: "-createdAt",
      example: `-${sortFields[0]}`,
      options: sortFields,
    },
    {
      name: "page",
      type: "integer (coerced)",
      required: false,
      rules: ["z.coerce.number().int().min(1)", "Clamped to >= 1"],
      defaultVal: "1",
      example: "1",
    },
    {
      name: "limit",
      type: "integer (coerced)",
      required: false,
      rules: ["z.coerce.number().int().min(1)", "Hard-capped at 50"],
      defaultVal: "5",
      example: "10",
    },
    {
      name: "<field>[op]",
      type: "filter",
      required: false,
      rules: [
        "Allowed operators: gt, gte, lt, lte, in (keys only; string values never rewritten)",
        "NoSQL operators ($where, __proto__, constructor, prototype) stripped",
      ],
      defaultVal: "None",
      example: "housing=true",
    },
  ];

  const idParam = (name, label) => ({
    name,
    type: "string (ObjectId)",
    required: true,
    pattern: OBJECT_ID_REGEX,
    patternMessage: "Invalid ObjectId (must be 24 hex characters)",
    rules: ["24-character hex string (/^[0-9a-fA-F]{24}$/)"],
    example: "5d713a66ec8f2b88b8f830b8",
    label: label || name,
  });

  const passwordFieldRules = [
    PASSWORD_RULE,
    "Error: Password must be at least 6 characters long and include at least one uppercase letter, one lowercase letter, one number, and one special character",
  ];

  const groups = [
    {
      id: "system",
      name: "System & Probes",
      description:
        "Liveness and readiness probes bypass rate limiting, logging, and sessions so load balancers and Vercel checks stay fast.",
      endpoints: [
        {
          id: "sys-health",
          method: "GET",
          path: "/health",
          title: "Liveness probe",
          summary:
            "Always returns 200 when the Express process is alive, along with the current Mongoose readyState label. Bypasses rate limiting and DB auto-connect.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "None (bypassed)",
          csrf: false,
          successStatus: 200,
          responses: [
            {
              status: 200,
              desc: "Server is up (db: connected | connecting | disconnecting | disconnected).",
              example: { success: true, status: "ok", db: "connected" },
            },
          ],
        },
        {
          id: "sys-ready",
          method: "GET",
          path: "/ready",
          title: "Readiness probe",
          summary:
            "Returns 200 only when MongoDB readyState is connected (1); otherwise returns 503 not_ready.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "None (bypassed)",
          csrf: false,
          successStatus: 200,
          responses: [
            {
              status: 200,
              desc: "MongoDB is connected and ready for traffic.",
              example: { success: true, status: "ready", db: "connected" },
            },
            {
              status: 503,
              desc: "Database is not connected yet.",
              example: {
                success: false,
                status: "not_ready",
                db: "disconnected",
              },
            },
          ],
        },
      ],
    },
    {
      id: "auth",
      name: "Authentication",
      description:
        "JWT (jose HS256) authentication via Authorization: Bearer header or httpOnly cookie, plus CSRF token issuance, password updates, and email reset.",
      endpoints: [
        {
          id: "auth-csrf",
          method: "GET",
          path: "/api/v1/auth/csrf-token",
          title: "Get CSRF token",
          summary:
            "Issues a session-bound CSRF token. In non-development modes (test/production), send this value in the x-csrf-token header with the session cookie on POST, PUT, and DELETE calls. Bypasses requireDb.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          capturesCsrf: true,
          responses: [
            {
              status: 200,
              desc: "CSRF token generated (undefined when NODE_ENV=development because lusca.csrf is skipped).",
              example: { success: true, csrfToken: "<session-bound-token>" },
            },
          ],
        },
        {
          id: "auth-register",
          method: "POST",
          path: "/api/v1/auth/register",
          title: "Register user",
          summary:
            "Creates a new account, hashes password with bcryptjs (cost 10), sets an httpOnly token cookie, and returns a signed HS256 JWT. Public registration always forces role to 'user' even if role is supplied.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "10 / 10 min",
          csrf: true,
          successStatus: 200,
          capturesToken: true,
          bodyFields: [
            {
              name: "name",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: ["trim()", "min(1) — Name is required"],
            },
            {
              name: "email",
              type: "string (email)",
              required: true,
              isEmail: true,
              rules: [
                "Zod v4 z.email() + RFC-friendly UserModel regex",
                "Normalized to trim().toLowerCase()",
                "Unique in users collection",
              ],
            },
            {
              name: "password",
              type: "string",
              required: true,
              pattern: PASSWORD_REGEX_STR,
              rules: passwordFieldRules,
            },
            {
              name: "role",
              type: "enum",
              required: false,
              enumValues: ["user", "publisher"],
              rules: [
                "Accepted by schema: 'user' | 'publisher'",
                "IGNORED by controller — always saved as 'user' to prevent privilege escalation",
              ],
              defaultVal: '"user"',
            },
          ],
          sampleBody: {
            name: "Ada Lovelace",
            email: "ada.lovelace@example.com",
            password: "Password123!",
          },
          responses: [
            {
              status: 200,
              desc: "User created; JWT returned and set as httpOnly cookie.",
              example: { success: true, token: "eyJhbGciOiJIUzI1NiJ9..." },
            },
            {
              status: 400,
              desc: "Validation error or duplicate email (11000).",
              example: {
                success: false,
                error: {
                  email: "Please provide a valid email",
                  password:
                    "Password must be at least 6 characters long and include at least one uppercase letter, one lowercase letter, one number, and one special character",
                },
                source: "body",
              },
            },
            {
              status: 429,
              desc: "Too many registration attempts (10 / 10 min).",
            },
          ],
        },
        {
          id: "auth-login",
          method: "POST",
          path: "/api/v1/auth/login",
          title: "Login user",
          summary:
            "Authenticates by email and password using constant-time bcrypt comparison (dummy hash when user is absent to resist timing-based email enumeration). Sets httpOnly cookie and returns HS256 JWT.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "10 / 10 min",
          csrf: true,
          successStatus: 200,
          capturesToken: true,
          bodyFields: [
            {
              name: "email",
              type: "string (email)",
              required: true,
              isEmail: true,
              rules: ["z.email()", "Normalized to trim().toLowerCase()"],
            },
            {
              name: "password",
              type: "string",
              required: true,
              min: 1,
              rules: ["min(1) — Password is required"],
            },
          ],
          sampleBody: {
            email: "ada.lovelace@example.com",
            password: "Password123!",
          },
          responses: [
            {
              status: 200,
              desc: "Authenticated; JWT returned and cookie set.",
              example: { success: true, token: "eyJhbGciOiJIUzI1NiJ9..." },
            },
            {
              status: 401,
              desc: "Invalid email or password.",
              example: { success: false, error: "Invalid credentials" },
            },
            { status: 429, desc: "Too many login attempts (10 / 10 min)." },
          ],
        },
        {
          id: "auth-logout",
          method: "GET",
          path: "/api/v1/auth/logout",
          title: "Logout / clear cookie",
          summary:
            "Overwrites the token cookie with 'none' expiring in 10 seconds (matching httpOnly, sameSite: strict, path: /, secure in production). Does not require protect.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          responses: [
            {
              status: 200,
              desc: "Auth cookie cleared.",
              example: { success: true, data: {} },
            },
          ],
        },
        {
          id: "auth-me",
          method: "GET",
          path: "/api/v1/auth/me",
          title: "Get current user",
          summary:
            "Returns the currently authenticated user profile (.lean() lookup). Fails closed with 401 if the JWT signature is invalid or the user account has been deleted.",
          access: "AUTH",
          accessLabel: "JWT Required",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          responses: [
            {
              status: 200,
              desc: "Current user document (excludes password and reset token fields).",
              example: {
                success: true,
                data: {
                  _id: "5d7a514b5d2c12c7449be045",
                  name: "Ada Lovelace",
                  email: "ada.lovelace@example.com",
                  role: "user",
                  createdAt: "2026-12-20T12:00:00.000Z",
                  updatedAt: "2026-12-20T12:00:00.000Z",
                },
              },
            },
            { status: 401, desc: "Missing/invalid JWT or deleted user." },
            { status: 404, desc: "User document no longer exists." },
          ],
        },
        {
          id: "auth-update-details",
          method: "PUT",
          path: "/api/v1/auth/updatedetails",
          title: "Update own profile",
          summary:
            "Updates only whitelisted fields (name, email) for the authenticated user. Role and password changes are ignored here.",
          access: "AUTH",
          accessLabel: "JWT Required",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          bodyFields: [
            {
              name: "name",
              type: "string",
              required: false,
              trim: true,
              min: 1,
              rules: [
                "Optional; if sent, trim().min(1) — Name cannot be empty",
              ],
            },
            {
              name: "email",
              type: "string (email)",
              required: false,
              isEmail: true,
              rules: [
                "Optional; z.email()",
                "Normalized to trim().toLowerCase()",
              ],
            },
          ],
          sampleBody: {
            name: "Ada Byron",
            email: "ada.byron@example.com",
          },
          responses: [
            { status: 200, desc: "Updated user document." },
            { status: 400, desc: "Validation error or duplicate email." },
            { status: 401, desc: "Unauthorized." },
            { status: 404, desc: "User not found." },
          ],
        },
        {
          id: "auth-update-password",
          method: "PUT",
          path: "/api/v1/auth/updatepassword",
          title: "Update own password",
          summary:
            "Verifies currentPassword via bcrypt, hashes and saves newPassword, and issues a fresh HS256 JWT + cookie.",
          access: "AUTH",
          accessLabel: "JWT Required",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          capturesToken: true,
          bodyFields: [
            {
              name: "currentPassword",
              type: "string",
              required: true,
              min: 1,
              rules: ["min(1) — Current password is required"],
            },
            {
              name: "newPassword",
              type: "string",
              required: true,
              pattern: PASSWORD_REGEX_STR,
              rules: passwordFieldRules,
            },
          ],
          sampleBody: {
            currentPassword: "Password123!",
            newPassword: "NewPassword123!",
          },
          responses: [
            {
              status: 200,
              desc: "Password updated; new JWT returned and cookie set.",
              example: { success: true, token: "eyJhbGciOiJIUzI1NiJ9..." },
            },
            { status: 400, desc: "Validation error." },
            { status: 401, desc: "Incorrect currentPassword or invalid JWT." },
            { status: 404, desc: "User not found." },
          ],
        },
        {
          id: "auth-forgot-password",
          method: "POST",
          path: "/api/v1/auth/forgotpassword",
          title: "Request password reset email",
          summary:
            "Generates a 20-byte (40-hex) reset token, stores its SHA-256 hash with a 10-minute expiry, and sends a reset link using APP_URL or normalized config.hostname. Always returns generic 200 for unknown emails to prevent enumeration.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "5 / 15 min",
          csrf: true,
          successStatus: 200,
          bodyFields: [
            {
              name: "email",
              type: "string (email)",
              required: true,
              isEmail: true,
              rules: ["z.email()", "Normalized to trim().toLowerCase()"],
            },
          ],
          sampleBody: { email: "ada.lovelace@example.com" },
          responses: [
            {
              status: 200,
              desc: "Generic confirmation (whether or not the email exists).",
              example: { success: true, data: "Email sent if registered" },
            },
            { status: 400, desc: "Invalid email format." },
            { status: 429, desc: "Too many reset requests (5 / 15 min)." },
            {
              status: 500,
              desc: "SMTP send failed (reset token cleared safely).",
            },
          ],
        },
        {
          id: "auth-reset-password",
          method: "PUT",
          path: "/api/v1/auth/resetpassword/:resettoken",
          title: "Reset password with token",
          summary:
            "Hashes :resettoken with SHA-256, matches against a non-expired resetPasswordToken, sets the new password, clears reset fields, and returns a fresh JWT + cookie.",
          access: "PUBLIC",
          accessLabel: "Public (token-gated)",
          rateLimit: "10 / 15 min",
          csrf: true,
          successStatus: 200,
          capturesToken: true,
          pathParams: [
            {
              name: "resettoken",
              type: "string (40-hex)",
              required: true,
              pattern: RESET_TOKEN_REGEX,
              patternMessage: "Invalid reset token format (40 hex characters)",
              rules: ["Regex: /^[0-9a-fA-F]{40}$/ (20 random bytes in hex)"],
              example: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
            },
          ],
          bodyFields: [
            {
              name: "password",
              type: "string",
              required: true,
              pattern: PASSWORD_REGEX_STR,
              rules: passwordFieldRules,
            },
          ],
          sampleBody: { password: "ResetPassword123!" },
          responses: [
            {
              status: 200,
              desc: "Password reset; JWT returned and cookie set.",
              example: { success: true, token: "eyJhbGciOiJIUzI1NiJ9..." },
            },
            {
              status: 400,
              desc: "Invalid token format, expired/invalid token, or weak password.",
            },
            { status: 429, desc: "Too many reset attempts (10 / 15 min)." },
          ],
        },
      ],
    },
    {
      id: "bootcamps",
      name: "Bootcamps",
      description:
        "Coding bootcamp directory with automatic slug generation, server-side geocoding (LocationIQ), geospatial radius search, course virtual population, cascade delete (courses + reviews), and validated photo uploads.",
      endpoints: [
        {
          id: "bc-list",
          method: "GET",
          path: "/api/v1/bootcamps",
          title: "List bootcamps",
          summary:
            "Paginated, filterable list of bootcamps with populated courses virtual via advancedResults (.lean() + concurrent count/find).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          queryParams: commonQueryParams(BOOTCAMP_SORT_FIELDS),
          responses: [
            {
              status: 200,
              desc: "Paginated bootcamp list envelope.",
              example: {
                success: true,
                total: 4,
                totalPages: 1,
                count: 4,
                pagination: {},
                data: [
                  {
                    _id: "5d713a66ec8f2b88b8f830b8",
                    name: "Devworks Bootcamp",
                    slug: "devworks-bootcamp",
                    averageCost: 9000,
                    averageRating: 8.5,
                    photo: "no-photo.jpg",
                    careers: ["Web Development", "UI/UX", "Business"],
                    courses: [],
                  },
                ],
              },
            },
            {
              status: 400,
              desc: "Invalid query parameter (e.g. page=0 or limit=abc).",
            },
          ],
        },
        {
          id: "bc-radius",
          method: "GET",
          path: "/api/v1/bootcamps/radius/:zipcode/:distance",
          title: "Search bootcamps within radius",
          summary:
            "Geocodes :zipcode and returns bootcamps within :distance miles using MongoDB $geoWithin / $centerSphere (Earth radius: 3963 mi). Maximum distance is capped at 12,500 miles.",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          pathParams: [
            {
              name: "zipcode",
              type: "string",
              required: true,
              min: 1,
              max: 20,
              rules: ["trim().min(1).max(20) — Zipcode is required"],
              example: "02118",
            },
            {
              name: "distance",
              type: "number (coerced)",
              required: true,
              minNum: 0.0001,
              maxNum: 12500,
              rules: ["Finite number", "> 0", "<= 12500 miles"],
              example: "10",
            },
          ],
          queryParams: commonQueryParams(BOOTCAMP_SORT_FIELDS).slice(0, 4),
          responses: [
            {
              status: 200,
              desc: "Matching bootcamps inside radius.",
              example: { success: true, count: 1, data: [] },
            },
            {
              status: 400,
              desc: "Invalid zipcode or distance (>12500 or <=0).",
            },
            { status: 404, desc: "No geocoded location found for zipcode." },
          ],
        },
        {
          id: "bc-get",
          method: "GET",
          path: "/api/v1/bootcamps/:id",
          title: "Get single bootcamp",
          summary: "Fetches one bootcamp by 24-hex ObjectId (.lean() read).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          pathParams: [idParam("id", "Bootcamp ID")],
          responses: [
            { status: 200, desc: "Single bootcamp object." },
            { status: 400, desc: "Invalid ObjectId format." },
            { status: 404, desc: "Bootcamp not found." },
          ],
        },
        {
          id: "bc-create",
          method: "POST",
          path: "/api/v1/bootcamps",
          title: "Create bootcamp",
          summary:
            "Creates a bootcamp owned by req.user.id. Non-admin publishers may own only 1 bootcamp. Pre-save generates slug and geocodes address into GeoJSON Point (fail-open if geocoder is down; raw address cleared on geocode success).",
          access: "AUTH",
          accessLabel: "publisher | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 201,
          saveIdAs: "bootcampId",
          bodyFields: [
            {
              name: "name",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              max: 100,
              rules: ["trim().min(1).max(100)", "Auto-generates slug"],
            },
            {
              name: "description",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              max: 500,
              rules: ["trim().min(1).max(500)"],
            },
            {
              name: "address",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: [
                "trim().min(1)",
                "Geocoded into location Point & unset after success",
              ],
            },
            {
              name: "careers",
              type: "string[]",
              required: true,
              isArray: true,
              enumValues: CAREERS_ENUM,
              rules: [
                "Array with min(1) — Please select at least one career",
                `Allowed: ${CAREERS_ENUM.join(", ")}`,
              ],
            },
            {
              name: "website",
              type: "string (URL)",
              required: false,
              isHttpUrl: true,
              rules: [
                "Optional; must be valid http:// or https:// URL (blocks javascript:)",
              ],
            },
            {
              name: "phone",
              type: "string",
              required: false,
              max: 20,
              rules: ["Optional; max(20)"],
            },
            {
              name: "email",
              type: "string (email)",
              required: false,
              isEmail: true,
              rules: ["Optional; z.email()"],
            },
            {
              name: "housing",
              type: "boolean",
              required: false,
              rules: ["Optional boolean"],
              defaultVal: "false",
            },
            {
              name: "jobAssistance",
              type: "boolean",
              required: false,
              rules: ["Optional boolean"],
              defaultVal: "false",
            },
            {
              name: "jobGuarantee",
              type: "boolean",
              required: false,
              rules: ["Optional boolean"],
              defaultVal: "false",
            },
            {
              name: "acceptGi",
              type: "boolean",
              required: false,
              rules: ["Optional boolean"],
              defaultVal: "false",
            },
          ],
          sampleBody: {
            name: "DevCamper Launchpad",
            description:
              "Hands-on full-stack JavaScript bootcamp focused on production engineering.",
            website: "https://devcamper.example.com",
            phone: "(555) 555-0199",
            email: "admissions@example.com",
            address: "233 Bay State Rd Boston MA 02215",
            careers: ["Web Development", "UI/UX"],
            housing: true,
            jobAssistance: true,
            jobGuarantee: false,
            acceptGi: true,
          },
          responses: [
            { status: 201, desc: "Bootcamp created." },
            {
              status: 400,
              desc: "Validation error or publisher already owns a bootcamp.",
            },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Role is not publisher or admin." },
          ],
        },
        {
          id: "bc-update",
          method: "PUT",
          path: "/api/v1/bootcamps/:id",
          title: "Update bootcamp",
          summary:
            "Updates whitelisted bootcamp fields (owner or admin). Regenerates slug when name changes and performs fail-open re-geocoding when address changes. Prevents ownership transfer (deletes user).",
          access: "AUTH",
          accessLabel: "Owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "Bootcamp ID")],
          bodyFields: [
            {
              name: "name",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              max: 100,
              rules: [
                "bootcampSchema is used (full body required); regenerates slug",
              ],
            },
            {
              name: "description",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              max: 500,
              rules: ["trim().min(1).max(500)"],
            },
            {
              name: "address",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: ["Re-geocoded on update (fail-open)"],
            },
            {
              name: "careers",
              type: "string[]",
              required: true,
              isArray: true,
              enumValues: CAREERS_ENUM,
              rules: ["min(1)", `Allowed: ${CAREERS_ENUM.join(", ")}`],
            },
            {
              name: "website / phone / email / housing / jobAssistance / jobGuarantee / acceptGi",
              type: "optional fields",
              required: false,
              rules: ["Same rules as POST /api/v1/bootcamps"],
            },
          ],
          sampleBody: {
            name: "DevCamper Launchpad Updated",
            description:
              "Updated full-stack JavaScript & cloud engineering curriculum.",
            website: "https://devcamper.example.com",
            address: "233 Bay State Rd Boston MA 02215",
            careers: ["Web Development", "Data Science"],
            housing: true,
            jobAssistance: true,
          },
          responses: [
            { status: 200, desc: "Updated bootcamp." },
            { status: 400, desc: "Validation error or invalid ID." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not bootcamp owner / wrong role." },
            { status: 404, desc: "Bootcamp not found." },
          ],
        },
        {
          id: "bc-delete",
          method: "DELETE",
          path: "/api/v1/bootcamps/:id",
          title: "Delete bootcamp",
          summary:
            "Deletes a bootcamp using document deleteOne() so the pre('deleteOne') hook cascades deletion to both its courses and reviews concurrently.",
          access: "AUTH",
          accessLabel: "Owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "Bootcamp ID")],
          responses: [
            {
              status: 200,
              desc: "Deleted bootcamp plus cascaded courses and reviews.",
            },
            { status: 400, desc: "Invalid ObjectId." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not bootcamp owner / wrong role." },
            { status: 404, desc: "Bootcamp not found." },
          ],
        },
        {
          id: "bc-photo",
          method: "PUT",
          path: "/api/v1/bootcamps/:id/photo",
          title: "Upload bootcamp photo",
          summary:
            "Uploads a single image via multipart/form-data (field name: file). Auto-creates upload directory, checks MIME + extension allowlists (rejects SVG to block stored XSS), verifies path containment, enforces MAX_FILE_UPLOAD (default 1,000,000 bytes), and renames to photo_<id><ext>.",
          access: "AUTH",
          accessLabel: "Owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          isUpload: true,
          successStatus: 200,
          pathParams: [idParam("id", "Bootcamp ID")],
          bodyFields: [
            {
              name: "file",
              type: "File (multipart/form-data)",
              required: true,
              rules: [
                "MIME allowlist: image/jpeg, image/png, image/gif, image/webp (image/svg+xml rejected)",
                "Extension allowlist: .jpg, .jpeg, .png, .gif, .webp",
                "Max size: MAX_FILE_UPLOAD bytes (default 1,000,000 bytes / ~1 MB)",
                "Filename rewritten to photo_<bootcampId><ext> with path. Resolve confinement",
              ],
            },
          ],
          responses: [
            {
              status: 200,
              desc: "Photo saved and bootcamp.photo updated.",
              example: {
                success: true,
                data: "photo_5d713a66ec8f2b88b8f830b8.png",
              },
            },
            {
              status: 400,
              desc: "Missing file, bad MIME/extension, or oversized check.",
            },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not bootcamp owner / wrong role." },
            { status: 404, desc: "Bootcamp not found." },
            {
              status: 413,
              desc: "File exceeds express-fileupload limitHandler cap.",
            },
          ],
        },
      ],
    },
    {
      id: "courses",
      name: "Courses",
      description:
        "Courses belong to a Bootcamp and recalculate bootcamp.averageCost (rounded up to nearest 10; unset when last course is deleted) on save and deleteOne.",
      endpoints: [
        {
          id: "course-list",
          method: "GET",
          path: "/api/v1/courses",
          title: "List all courses",
          summary:
            "Paginated, filterable list of courses with bootcamp populated (name, description, email, phone, housing).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          queryParams: commonQueryParams(COURSE_SORT_FIELDS),
          responses: [
            {
              status: 200,
              desc: "Paginated course list envelope.",
              example: {
                success: true,
                total: 9,
                totalPages: 2,
                count: 5,
                pagination: { next: { page: 2, limit: 5 } },
                data: [],
              },
            },
          ],
        },
        {
          id: "course-list-nested",
          method: "GET",
          path: "/api/v1/bootcamps/:bootcampId/courses",
          title: "List courses for a bootcamp",
          summary:
            "Returns all courses attached to :bootcampId using the compact { success, count, data } envelope (no pagination).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          pathParams: [idParam("bootcampId", "Bootcamp ID")],
          responses: [
            {
              status: 200,
              desc: "Bootcamp courses.",
              example: { success: true, count: 2, data: [] },
            },
          ],
        },
        {
          id: "course-get",
          method: "GET",
          path: "/api/v1/courses/:id",
          title: "Get single course",
          summary:
            "Fetches one course by ObjectId with bootcamp populated (name, description).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          pathParams: [idParam("id", "Course ID")],
          responses: [
            { status: 200, desc: "Course object." },
            { status: 400, desc: "Invalid ObjectId." },
            { status: 404, desc: "Course not found." },
          ],
        },
        {
          id: "course-create",
          method: "POST",
          path: "/api/v1/bootcamps/:bootcampId/courses",
          title: "Add course to bootcamp",
          summary:
            "Creates a course under :bootcampId (must own the bootcamp or be admin). Note: body also requires bootcamp (24-hex ObjectId) per createCourseSchema; controller enforces req.params.bootcampId and req.user.id. Triggers averageCost recalculation.",
          access: "AUTH",
          accessLabel: "Bootcamp owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 201,
          saveIdAs: "courseId",
          pathParams: [idParam("bootcampId", "Bootcamp ID")],
          bodyFields: [
            {
              name: "title",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: ["trim().min(1)"],
            },
            {
              name: "description",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: ["trim().min(1)"],
            },
            {
              name: "weeks",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: ["String (NOT number), trim().min(1)", 'Example: "8"'],
            },
            {
              name: "tuition",
              type: "number",
              required: true,
              rules: ["JSON number (not string)"],
            },
            {
              name: "minimumSkill",
              type: "enum",
              required: true,
              enumValues: SKILL_ENUM,
              rules: [`Allowed: ${SKILL_ENUM.join(" | ")}`],
            },
            {
              name: "scholarshipsAvailable",
              type: "boolean",
              required: false,
              rules: [
                "Optional boolean (plural field name — matches CourseModel)",
              ],
              defaultVal: "false",
            },
            {
              name: "bootcamp",
              type: "string (ObjectId)",
              required: true,
              pattern: OBJECT_ID_REGEX,
              rules: [
                "Required by createCourseSchema (24-hex)",
                "Controller overrides stored value with :bootcampId param",
              ],
            },
          ],
          sampleBody: {
            title: "Full Stack Web Development",
            description:
              "Build production REST APIs and modern UIs over 12 weeks.",
            weeks: "12",
            tuition: 12000,
            minimumSkill: "intermediate",
            scholarshipsAvailable: true,
            bootcamp: "5d713a66ec8f2b88b8f830b8",
          },
          responses: [
            {
              status: 201,
              desc: "Course created and bootcamp.averageCost updated.",
            },
            { status: 400, desc: "Validation error or missing :bootcampId." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not bootcamp owner / wrong role." },
            { status: 404, desc: "Bootcamp not found." },
          ],
        },
        {
          id: "course-update",
          method: "PUT",
          path: "/api/v1/courses/:id",
          title: "Update course",
          summary:
            "Partial update of whitelisted course fields (owner or admin). Strips user and bootcamp to prevent reassignment.",
          access: "AUTH",
          accessLabel: "Owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "Course ID")],
          bodyFields: [
            {
              name: "title",
              type: "string",
              required: false,
              trim: true,
              min: 1,
              rules: ["Optional; trim().min(1)"],
            },
            {
              name: "description",
              type: "string",
              required: false,
              trim: true,
              min: 1,
              rules: ["Optional; trim().min(1)"],
            },
            {
              name: "weeks",
              type: "string",
              required: false,
              trim: true,
              min: 1,
              rules: ["Optional string; trim().min(1)"],
            },
            {
              name: "tuition",
              type: "number",
              required: false,
              rules: ["Optional JSON number"],
            },
            {
              name: "minimumSkill",
              type: "enum",
              required: false,
              enumValues: SKILL_ENUM,
              rules: [`Optional: ${SKILL_ENUM.join(" | ")}`],
            },
            {
              name: "scholarshipsAvailable",
              type: "boolean",
              required: false,
              rules: ["Optional boolean"],
            },
          ],
          sampleBody: {
            tuition: 11500,
            scholarshipsAvailable: true,
          },
          responses: [
            { status: 200, desc: "Updated course." },
            { status: 400, desc: "Validation error or invalid ID." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not course owner / wrong role." },
            { status: 404, desc: "Course not found." },
          ],
        },
        {
          id: "course-delete",
          method: "DELETE",
          path: "/api/v1/courses/:id",
          title: "Delete course",
          summary:
            "Deletes a course via document deleteOne(), triggering averageCost recalculation (or $unset if last course).",
          access: "AUTH",
          accessLabel: "Owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "Course ID")],
          responses: [
            { status: 200, desc: "Course deleted." },
            { status: 400, desc: "Invalid ObjectId." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not course owner / wrong role." },
            { status: 404, desc: "Course not found." },
          ],
        },
      ],
    },
    {
      id: "reviews",
      name: "Reviews",
      description:
        "One review per (bootcamp, user) pair enforced by a unique compound index. Triggers bootcamp.averageRating rollup (rounded to 3 decimals; unset when empty).",
      endpoints: [
        {
          id: "rev-list",
          method: "GET",
          path: "/api/v1/reviews",
          title: "List all reviews",
          summary:
            "Paginated, filterable list of reviews with bootcamp populated (name, description, email, phone).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          queryParams: commonQueryParams(REVIEW_SORT_FIELDS),
          responses: [
            {
              status: 200,
              desc: "Paginated review list envelope.",
              example: {
                success: true,
                total: 8,
                totalPages: 2,
                count: 5,
                pagination: { next: { page: 2, limit: 5 } },
                data: [],
              },
            },
          ],
        },
        {
          id: "rev-list-nested",
          method: "GET",
          path: "/api/v1/bootcamps/:bootcampId/reviews",
          title: "List reviews for a bootcamp",
          summary:
            "Returns all reviews for :bootcampId using { success, count, data } (no pagination).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          pathParams: [idParam("bootcampId", "Bootcamp ID")],
          responses: [
            {
              status: 200,
              desc: "Bootcamp reviews.",
              example: { success: true, count: 2, data: [] },
            },
          ],
        },
        {
          id: "rev-get",
          method: "GET",
          path: "/api/v1/reviews/:id",
          title: "Get single review",
          summary:
            "Fetches one review by ObjectId with bootcamp populated (name, description).",
          access: "PUBLIC",
          accessLabel: "Public",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          pathParams: [idParam("id", "Review ID")],
          responses: [
            { status: 200, desc: "Review object." },
            { status: 400, desc: "Invalid ObjectId." },
            { status: 404, desc: "Review not found." },
          ],
        },
        {
          id: "rev-create",
          method: "POST",
          path: "/api/v1/bootcamps/:bootcampId/reviews",
          title: "Add review to bootcamp",
          summary:
            "Only users with role 'user' or 'admin' can review (publishers are blocked with 403). Enforces unique (bootcamp, user) — duplicate reviews return 400.",
          access: "AUTH",
          accessLabel: "user | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 201,
          saveIdAs: "reviewId",
          pathParams: [idParam("bootcampId", "Bootcamp ID")],
          bodyFields: [
            {
              name: "title",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              max: 100,
              rules: ["trim().min(1).max(100)"],
            },
            {
              name: "text",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: ["trim().min(1)"],
            },
            {
              name: "rating",
              type: "number",
              required: true,
              minNum: 1,
              maxNum: 10,
              rules: ["JSON number between 1 and 10 (inclusive)"],
            },
            {
              name: "bootcamp",
              type: "string (ObjectId)",
              required: true,
              pattern: OBJECT_ID_REGEX,
              rules: [
                "Required by createReviewSchema (24-hex)",
                "Controller overrides stored value with :bootcampId param",
              ],
            },
          ],
          sampleBody: {
            title: "Excellent mentorship",
            text: "Strong curriculum, responsive instructors, and realistic projects.",
            rating: 9,
            bootcamp: "5d713a66ec8f2b88b8f830b8",
          },
          responses: [
            {
              status: 201,
              desc: "Review created and bootcamp.averageRating updated.",
            },
            {
              status: 400,
              desc: "Validation error, missing :bootcampId, or duplicate review (11000).",
            },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Publishers cannot submit reviews." },
            { status: 404, desc: "Bootcamp not found." },
          ],
        },
        {
          id: "rev-update",
          method: "PUT",
          path: "/api/v1/reviews/:id",
          title: "Update review",
          summary:
            "Partial update of whitelisted fields (owner or admin). Cannot reassign user or bootcamp.",
          access: "AUTH",
          accessLabel: "Owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "Review ID")],
          bodyFields: [
            {
              name: "title",
              type: "string",
              required: false,
              trim: true,
              min: 1,
              max: 100,
              rules: ["Optional; trim().min(1).max(100)"],
            },
            {
              name: "text",
              type: "string",
              required: false,
              trim: true,
              min: 1,
              rules: ["Optional; trim().min(1)"],
            },
            {
              name: "rating",
              type: "number",
              required: false,
              minNum: 1,
              maxNum: 10,
              rules: ["Optional JSON number between 1 and 10"],
            },
          ],
          sampleBody: {
            title: "Updated review title",
            rating: 10,
          },
          responses: [
            { status: 200, desc: "Updated review." },
            { status: 400, desc: "Validation error or invalid ID." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not review owner / wrong role." },
            { status: 404, desc: "Review not found." },
          ],
        },
        {
          id: "rev-delete",
          method: "DELETE",
          path: "/api/v1/reviews/:id",
          title: "Delete review",
          summary:
            "Deletes a review via document deleteOne(), recalculating bootcamp.averageRating (or $unset if empty).",
          access: "AUTH",
          accessLabel: "Owner | admin",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "Review ID")],
          responses: [
            { status: 200, desc: "Review deleted." },
            { status: 400, desc: "Invalid ObjectId." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not review owner / wrong role." },
            { status: 404, desc: "Review not found." },
          ],
        },
      ],
    },
    {
      id: "users",
      name: "Users (Admin)",
      description:
        "All /api/v1/users routes enforce protect + authorize('admin') at router level. Includes self-demotion & self-delete guards and strips sensitive fields from createUser responses.",
      endpoints: [
        {
          id: "user-list",
          method: "GET",
          path: "/api/v1/users",
          title: "List all users",
          summary:
            "Admin-only paginated user directory. Password and reset token fields are never selected.",
          access: "ADMIN",
          accessLabel: "admin only",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          queryParams: commonQueryParams(USER_SORT_FIELDS),
          responses: [
            { status: 200, desc: "Paginated users list." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not an admin." },
          ],
        },
        {
          id: "user-create",
          method: "POST",
          path: "/api/v1/users",
          title: "Create user (with role)",
          summary:
            "Creates a user with explicit role (user, publisher, or admin). Strips password, resetPasswordToken, and resetPasswordExpire from the 201 response.",
          access: "ADMIN",
          accessLabel: "admin only",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 201,
          saveIdAs: "userId",
          bodyFields: [
            {
              name: "name",
              type: "string",
              required: true,
              trim: true,
              min: 1,
              rules: ["trim().min(1)"],
            },
            {
              name: "email",
              type: "string (email)",
              required: true,
              isEmail: true,
              rules: ["z.email()", "Unique"],
            },
            {
              name: "password",
              type: "string",
              required: true,
              min: 6,
              rules: ["min(6) (admin route uses length >= 6)"],
            },
            {
              name: "role",
              type: "enum",
              required: true,
              enumValues: ALL_ROLES,
              rules: [`Required: ${ALL_ROLES.join(" | ")}`],
            },
          ],
          sampleBody: {
            name: "Grace Hopper",
            email: "grace.hopper@example.com",
            password: "Password123!",
            role: "publisher",
          },
          responses: [
            { status: 201, desc: "User created (sensitive fields stripped)." },
            { status: 400, desc: "Validation error or duplicate email." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not an admin." },
          ],
        },
        {
          id: "user-get",
          method: "GET",
          path: "/api/v1/users/:id",
          title: "Get single user",
          summary: "Admin-only lookup by 24-hex ObjectId.",
          access: "ADMIN",
          accessLabel: "admin only",
          rateLimit: "100 / 10 min (global)",
          csrf: false,
          successStatus: 200,
          pathParams: [idParam("id", "User ID")],
          responses: [
            { status: 200, desc: "User object." },
            { status: 400, desc: "Invalid ObjectId." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not an admin." },
            { status: 404, desc: "User not found." },
          ],
        },
        {
          id: "user-update",
          method: "PUT",
          path: "/api/v1/users/:id",
          title: "Update user",
          summary:
            "Updates whitelisted fields (name, email, role). Prevents an admin from demoting their own account role (400).",
          access: "ADMIN",
          accessLabel: "admin only",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "User ID")],
          bodyFields: [
            {
              name: "name",
              type: "string",
              required: false,
              trim: true,
              min: 1,
              rules: ["Optional; trim().min(1)"],
            },
            {
              name: "email",
              type: "string (email)",
              required: false,
              isEmail: true,
              rules: ["Optional; z.email()"],
            },
            {
              name: "role",
              type: "enum",
              required: false,
              enumValues: ALL_ROLES,
              rules: [
                `Optional: ${ALL_ROLES.join(" | ")}`,
                "Cannot demote own admin role",
              ],
            },
          ],
          sampleBody: {
            name: "Grace M. Hopper",
            role: "publisher",
          },
          responses: [
            { status: 200, desc: "Updated user." },
            {
              status: 400,
              desc: "Validation error or attempted admin self-demotion.",
            },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not an admin." },
            { status: 404, desc: "User not found." },
          ],
        },
        {
          id: "user-delete",
          method: "DELETE",
          path: "/api/v1/users/:id",
          title: "Delete user",
          summary:
            "Deletes a user by ObjectId. Blocks an admin from deleting their own account (400).",
          access: "ADMIN",
          accessLabel: "admin only",
          rateLimit: "100 / 10 min (global)",
          csrf: true,
          successStatus: 200,
          pathParams: [idParam("id", "User ID")],
          responses: [
            { status: 200, desc: "User deleted." },
            { status: 400, desc: "Invalid ID or attempted admin self-delete." },
            { status: 401, desc: "Not authenticated." },
            { status: 403, desc: "Not an admin." },
            { status: 404, desc: "User not found." },
          ],
        },
      ],
    },
  ];

  const checklist = [
    {
      id: "step-health",
      title: "1. Probe health & readiness",
      desc: "Confirm API is alive and MongoDB is connected.",
      target: "sys-health",
    },
    {
      id: "step-csrf",
      title: "2. Fetch CSRF token",
      desc: "Required for POST/PUT/DELETE outside development.",
      target: "auth-csrf",
    },
    {
      id: "step-auth",
      title: "3. Register or login",
      desc: "Auto-captures the HS256 JWT into the session bar.",
      target: "auth-register",
    },
    {
      id: "step-me",
      title: "4. Verify GET /auth/me",
      desc: "Confirm Bearer/cookie authentication works end-to-end.",
      target: "auth-me",
    },
    {
      id: "step-bc",
      title: "5. Create a bootcamp",
      desc: "Needs publisher/admin role; captures bootcampId.",
      target: "bc-create",
    },
    {
      id: "step-course",
      title: "6. Add a course",
      desc: "Verifies scholarshipsAvailable & averageCost rollup.",
      target: "course-create",
    },
    {
      id: "step-review",
      title: "7. Post a review",
      desc: "Use a 'user' or 'admin' token; updates averageRating.",
      target: "rev-create",
    },
    {
      id: "step-radius",
      title: "8. Run radius search",
      desc: "Queries $geoWithin within 1–12,500 miles.",
      target: "bc-radius",
    },
    {
      id: "step-photo",
      title: "9. Upload bootcamp photo",
      desc: "Test multipart .png/.jpg upload (SVG returns 400).",
      target: "bc-photo",
    },
  ];

  const rateLimits = [
    {
      scope: "Global (all /api/v1/* routes)",
      limit: "100 requests",
      window: "10 minutes",
    },
    {
      scope: "POST /api/v1/auth/register",
      limit: "10 requests",
      window: "10 minutes",
    },
    {
      scope: "POST /api/v1/auth/login",
      limit: "10 requests",
      window: "10 minutes",
    },
    {
      scope: "POST /api/v1/auth/forgotpassword",
      limit: "5 requests",
      window: "15 minutes",
    },
    {
      scope: "PUT /api/v1/auth/resetpassword/:resettoken",
      limit: "10 requests",
      window: "15 minutes",
    },
    {
      scope: "GET /health, GET /ready, /docs-assets/*",
      limit: "Bypassed",
      window: "—",
    },
  ];

  const errorCodes = [
    {
      code: "400",
      cause:
        "Zod validation failure, malformed JSON, duplicate key (11000), invalid ID, self-demotion/delete",
    },
    {
      code: "401",
      cause:
        "Missing, invalid, expired, or orphaned (deleted user) JWT; invalid login credentials",
    },
    {
      code: "403",
      cause:
        "Authenticated user lacks required role, does not own resource, or failed CSRF verification",
    },
    {
      code: "404",
      cause:
        "Resource not found, CastError, unknown route, or empty geocoder result on radius lookup",
    },
    {
      code: "413",
      cause:
        "JSON payload > 100 KB or multipart image > MAX_FILE_UPLOAD (default 1 MB)",
    },
    {
      code: "429",
      cause:
        "Rate limit exceeded (check RateLimit-Limit / RateLimit-Remaining / RateLimit-Reset headers)",
    },
    {
      code: "500",
      cause:
        "Unhandled server error or SMTP failure (stack logged server-side only)",
    },
    { code: "503", cause: "GET /ready when MongoDB is not connected" },
  ];

  window.DEVCAMPER_API_SPEC = {
    groups,
    checklist,
    rateLimits,
    errorCodes,
    constants: {
      PASSWORD_REGEX_STR,
      PASSWORD_RULE,
      OBJECT_ID_REGEX,
      RESET_TOKEN_REGEX,
      CAREERS_ENUM,
      SKILL_ENUM,
      ALL_ROLES,
      BOOTCAMP_SORT_FIELDS,
      COURSE_SORT_FIELDS,
      REVIEW_SORT_FIELDS,
      USER_SORT_FIELDS,
    },
  };
})();
