/* DevCamper API Interactive Docs & Live Playground Engine
 * Zero dependencies, zero innerHTML (safe DOM builders only), strict CSP compliant.
 */
(function () {
  "use strict";

  const spec = window.DEVCAMPER_API_SPEC;
  if (!spec) return;

  const STORAGE_KEYS = {
    theme: "devcamper_docs_theme",
    jwt: "devcamper_docs_jwt",
    csrf: "devcamper_docs_csrf",
    baseUrl: "devcamper_docs_base_url",
    savedIds: "devcamper_docs_saved_ids",
    checklist: "devcamper_docs_checklist",
    sidebarOpen: "devcamper_docs_sidebar_open",
  };

  function loadInitialSidebarOpen() {
    const saved = safeJsonParse(
      localStorage.getItem(STORAGE_KEYS.sidebarOpen),
      null,
    );
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return saved;
    }
    return { system: true, auth: true };
  }

  const state = {
    baseUrl:
      sessionStorage.getItem(STORAGE_KEYS.baseUrl) || window.location.origin,
    jwt: sessionStorage.getItem(STORAGE_KEYS.jwt) || "",
    csrf: sessionStorage.getItem(STORAGE_KEYS.csrf) || "",
    savedIds: safeJsonParse(sessionStorage.getItem(STORAGE_KEYS.savedIds), {}),
    checklist: safeJsonParse(localStorage.getItem(STORAGE_KEYS.checklist), {}),
    sidebarOpen: loadInitialSidebarOpen(),
    methodFilter: "ALL",
    authFilter: "ALL",
    search: "",
    activeGuideTab: "quickstart",
  };

  function safeJsonParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "className") node.className = v;
        else if (k === "text") node.textContent = String(v);
        else if (k === "hidden" || k === "disabled" || k === "checked") {
          node[k] = Boolean(v);
        } else if (k.startsWith("on") && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v === true) {
          node.setAttribute(k, "");
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (children !== undefined) {
      const list = Array.isArray(children) ? children : [children];
      for (const child of list) {
        if (child === undefined || child === null || child === false) continue;
        node.appendChild(
          typeof child === "string" || typeof child === "number"
            ? document.createTextNode(String(child))
            : child,
        );
      }
    }
    return node;
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.hidden = true;
    }, 2400);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label ? `Copied ${label}` : "Copied to clipboard");
    } catch {
      showToast("Copy blocked by browser");
    }
  }

  function decodeJwtPreview(token) {
    if (!token) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    try {
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const pad = "=".repeat((4 - (b64.length % 4)) % 4);
      return JSON.parse(atob(b64 + pad));
    } catch {
      return null;
    }
  }

  function highlightJsonInto(container, value) {
    container.textContent = "";
    const text =
      typeof value === "string" ? value : JSON.stringify(value, null, 2);
    if (!text) return;

    const tokenRe =
      /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenRe.exec(text)) !== null) {
      if (match.index > lastIndex) {
        container.appendChild(
          document.createTextNode(text.slice(lastIndex, match.index)),
        );
      }
      const tok = match[0];
      let cls = "tok-num";
      if (tok.startsWith('"')) {
        cls = match[2] ? "tok-key" : "tok-str";
      } else if (tok === "true" || tok === "false") {
        cls = "tok-bool";
      } else if (tok === "null") {
        cls = "tok-null";
      }
      container.appendChild(el("span", { className: cls, text: tok }));
      lastIndex = tokenRe.lastIndex;
    }

    if (lastIndex < text.length) {
      container.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function makeCodeBlock(label, codeText, lang) {
    const pre = el("pre");
    const code = el("code");
    if (lang === "json") {
      highlightJsonInto(code, codeText);
    } else {
      code.textContent = codeText;
    }
    pre.appendChild(code);

    return el("div", { className: "code-block" }, [
      el("div", { className: "code-block-header" }, [
        el("span", { text: label }),
        el("button", {
          className: "btn btn-xs btn-ghost",
          type: "button",
          text: "Copy",
          onClick: () => copyText(codeText, label),
        }),
      ]),
      pre,
    ]);
  }

  // Theme initialization
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const preferred =
      saved ||
      (window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark");
    document.documentElement.setAttribute("data-theme", preferred);

    const toggle = document.getElementById("theme-toggle");
    if (toggle) {
      toggle.addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme");
        const next = cur === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem(STORAGE_KEYS.theme, next);
      });
    }
  }

  // Session state sync
  function syncSessionUI() {
    const baseInput = document.getElementById("base-url-input");
    const jwtInput = document.getElementById("jwt-input");
    const csrfInput = document.getElementById("csrf-input");
    const jwtBadge = document.getElementById("jwt-badge");
    const csrfBadge = document.getElementById("csrf-badge");
    const jwtHint = document.getElementById("jwt-hint");

    if (baseInput && baseInput.value !== state.baseUrl) {
      baseInput.value = state.baseUrl;
    }
    if (jwtInput && jwtInput.value !== state.jwt) {
      jwtInput.value = state.jwt;
    }
    if (csrfInput && csrfInput.value !== state.csrf) {
      csrfInput.value = state.csrf;
    }

    if (state.jwt) {
      const payload = decodeJwtPreview(state.jwt);
      if (payload && payload.name) {
        jwtBadge.textContent = `JWT: ${payload.name}`;
        jwtBadge.className = "badge badge-ok";
      } else {
        jwtBadge.textContent = "JWT: set";
        jwtBadge.className = "badge badge-ok";
      }
      if (payload && payload.exp) {
        const expDate = new Date(payload.exp * 1000).toLocaleString();
        jwtHint.textContent = `Decoded payload preview — id: ${payload.id || "?"}, exp: ${expDate} (signature verified by server).`;
      } else {
        jwtHint.textContent = "Token stored in sessionStorage.";
      }
    } else {
      jwtBadge.textContent = "JWT: none";
      jwtBadge.className = "badge badge-neutral";
      jwtHint.textContent =
        "Automatically captured when Login, Register, Update Password, or Reset Password returns a token.";
    }

    if (state.csrf) {
      csrfBadge.textContent = `CSRF: ${state.csrf.slice(0, 8)}...`;
      csrfBadge.className = "badge badge-ok";
    } else {
      csrfBadge.textContent = "CSRF: none";
      csrfBadge.className = "badge badge-neutral";
    }

    renderSavedIds();
  }

  function renderSavedIds() {
    const bar = document.getElementById("saved-ids-bar");
    const list = document.getElementById("saved-ids-list");
    if (!bar || !list) return;
    const entries = Object.entries(state.savedIds).filter(([, v]) =>
      Boolean(v),
    );
    if (!entries.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    list.textContent = "";
    for (const [key, val] of entries) {
      list.appendChild(
        el("button", {
          type: "button",
          className: "saved-id-chip",
          title: `Click to copy ${key}`,
          text: `${key}: ${val}`,
          onClick: () => copyText(val, key),
        }),
      );
    }
  }

  function saveCapturedId(key, id) {
    if (!key || !id || typeof id !== "string") return;
    state.savedIds[key] = id;
    sessionStorage.setItem(
      STORAGE_KEYS.savedIds,
      JSON.stringify(state.savedIds),
    );
    renderSavedIds();
  }

  function setJwt(token) {
    state.jwt = (token || "").trim();
    if (state.jwt) sessionStorage.setItem(STORAGE_KEYS.jwt, state.jwt);
    else sessionStorage.removeItem(STORAGE_KEYS.jwt);
    syncSessionUI();
  }

  function setCsrf(token) {
    state.csrf = (token || "").trim();
    if (state.csrf) sessionStorage.setItem(STORAGE_KEYS.csrf, state.csrf);
    else sessionStorage.removeItem(STORAGE_KEYS.csrf);
    syncSessionUI();
  }

  function cleanBaseUrl() {
    return (state.baseUrl || window.location.origin).replace(/\/+$/, "");
  }

  async function fetchCsrfToken(silent) {
    const url = `${cleanBaseUrl()}/api/v1/auth/csrf-token`;
    try {
      const res = await fetch(url, { credentials: "same-origin" });
      const data = await res.json();
      if (data && typeof data.csrfToken === "string" && data.csrfToken) {
        setCsrf(data.csrfToken);
        if (!silent) showToast("CSRF token fetched");
        return data.csrfToken;
      }
      if (!silent) {
        showToast("No CSRF token returned (development mode skips CSRF)");
      }
      return "";
    } catch (err) {
      if (!silent) showToast(`CSRF fetch failed: ${err.message}`);
      return "";
    }
  }

  async function probeHealth(notify) {
    const dot = document.getElementById("status-dot");
    const label = document.getElementById("status-label");
    if (!dot || !label) return;
    dot.className = "status-dot";
    label.textContent = "Checking...";
    try {
      const [hRes, rRes] = await Promise.all([
        fetch(`${cleanBaseUrl()}/health`),
        fetch(`${cleanBaseUrl()}/ready`),
      ]);
      const hData = await hRes.json();
      const rData = await rRes.json();
      if (rRes.ok && rData.status === "ready") {
        dot.className = "status-dot ok";
        label.textContent = "API Ready · DB connected";
        if (notify) showToast("Healthy — MongoDB connected");
      } else if (hRes.ok) {
        dot.className = "status-dot warn";
        label.textContent = `Alive · DB ${hData.db || "unavailable"}`;
        if (notify) showToast(`API alive, DB state: ${hData.db}`);
      } else {
        dot.className = "status-dot err";
        label.textContent = `Status ${hRes.status}`;
        if (notify) showToast(`Health check returned ${hRes.status}`);
      }
    } catch (err) {
      dot.className = "status-dot err";
      label.textContent = "Offline";
      if (notify) showToast(`Cannot reach API: ${err.message}`);
    }
  }

  // Guide tabs content
  function renderGuideTab(tabId) {
    state.activeGuideTab = tabId;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      const isActive = b.getAttribute("data-tab") === tabId;
      b.classList.toggle("active", isActive);
      b.setAttribute("aria-selected", String(isActive));
    });

    const body = document.getElementById("guide-tab-body");
    if (!body) return;
    body.textContent = "";

    const origin = cleanBaseUrl();

    if (tabId === "quickstart") {
      body.appendChild(
        el("p", {
          text: "Every API endpoint is mounted under /api/v1 and exchanges JSON (except bootcamp photo upload, which uses multipart/form-data). Liveness and readiness probes sit at /health and /ready.",
        }),
      );
      body.appendChild(
        el("div", { className: "two-col" }, [
          makeCodeBlock(
            "1. Check server & DB (curl)",
            `curl ${origin}/health\ncurl ${origin}/ready\ncurl "${origin}/api/v1/bootcamps?limit=5&sort=-averageRating"`,
          ),
          makeCodeBlock(
            "2. Success & list response envelopes",
            JSON.stringify(
              {
                single: { success: true, data: { _id: "..." } },
                list: {
                  success: true,
                  total: 4,
                  totalPages: 1,
                  count: 4,
                  pagination: {},
                  data: [],
                },
                error: {
                  success: false,
                  error: { email: "Please provide a valid email" },
                  source: "body",
                },
              },
              null,
              2,
            ),
            "json",
          ),
        ]),
      );
      body.appendChild(
        el("div", { className: "callout callout-ok" }, [
          el("strong", { text: "Tip: " }),
          "Use the ",
          el("strong", { text: "Try It Out" }),
          " section inside any endpoint below. Login/Register automatically saves your JWT and mutating requests auto-fetch the CSRF token when required.",
        ]),
      );
    } else if (tabId === "auth") {
      body.appendChild(
        el("p", {
          text: "Authentication uses HS256 JWTs signed with jose (configurable JWT_EXPIRE, default 30d). Send the token via Authorization: Bearer <token> OR rely on the httpOnly token cookie (sameSite: strict; secure in production). Protected routes re-fetch the user via .lean(), so deleted accounts fail closed with 401.",
        }),
      );
      body.appendChild(
        makeTable(
          ["Role", "Create", "Read", "Update / Delete", "Notes"],
          [
            [
              "user",
              "Reviews (1 per bootcamp)",
              "Public resources",
              "Own reviews only",
              "Default for POST /auth/register (cannot self-assign publisher/admin)",
            ],
            [
              "publisher",
              "Bootcamps (max 1) & own courses",
              "Public resources",
              "Own bootcamp & own courses",
              "Cannot submit bootcamp reviews",
            ],
            [
              "admin",
              "Everything incl. /users",
              "Everything incl. /users",
              "Any resource (no self-demotion / self-delete)",
              "Only role allowed on /api/v1/users",
            ],
          ],
        ),
      );
      body.appendChild(
        el("div", { className: "callout" }, [
          el("strong", { text: "Ownership HTTP semantics: " }),
          "Unauthenticated or invalid/orphaned tokens return ",
          el("code", { text: "401" }),
          ". Authenticated users missing the required role or not owning the resource return ",
          el("code", { text: "403" }),
          ".",
        ]),
      );
    } else if (tabId === "csrf") {
      body.appendChild(
        el("p", {
          text: "lusca.csrf() is enabled whenever NODE_ENV !== 'development' (so both test and production require CSRF tokens). Mutating requests (POST, PUT, DELETE) must include BOTH the session cookie and the matching x-csrf-token header.",
        }),
      );
      body.appendChild(
        makeCodeBlock(
          "curl — Fetch CSRF token + session cookie, then login",
          `# Step 1: get token and save cookie jar\nCSRF=$(curl -s -c cookies.txt ${origin}/api/v1/auth/csrf-token \\\n  | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.csrfToken);")\n\n# Step 2: send cookie jar + x-csrf-token header\ncurl -X POST ${origin}/api/v1/auth/login \\\n  -b cookies.txt \\\n  -H "Content-Type: application/json" \\\n  -H "x-csrf-token: $CSRF" \\\n  -d '{"email":"ada@example.com","password":"Password123!"}'`,
        ),
      );
      body.appendChild(
        el("div", { className: "callout callout-warn" }, [
          el("strong", { text: "Development mode: " }),
          "When ",
          el("code", { text: "NODE_ENV=development" }),
          ", CSRF middleware is skipped so ",
          el("code", { text: "GET /api/v1/auth/csrf-token" }),
          " omits ",
          el("code", { text: "csrfToken" }),
          " — requests work without the header.",
        ]),
      );
    } else if (tabId === "query") {
      body.appendChild(
        el("p", {
          text: "All unnested list endpoints (GET /bootcamps, /courses, /reviews, /users) share advancedResults: filtering, comparison operators, projection, allowlisted sorting, pagination (default 5, max 50), and concurrent count + find queries.",
        }),
      );
      body.appendChild(
        makeTable(
          ["Parameter", "Example", "Rule / Behavior"],
          [
            [
              "select",
              "?select=name,slug,housing",
              "Comma-separated projection. Strips + inclusions & blocks password, resetPasswordToken, resetPasswordExpire.",
            ],
            [
              "sort",
              "?sort=-averageRating,name",
              "Prefix - for descending. Default: -createdAt. Restricted to per-resource allowedSortFields.",
            ],
            ["page", "?page=2", "1-based integer (coerced, clamped >= 1)."],
            ["limit", "?limit=10", "Integer default 5, hard-capped at 50."],
            [
              "gt / gte / lt / lte / in",
              "?averageCost[lte]=10000&careers[in]=Web Development",
              "Only nested operator keys are rewritten to $op; string values are never mutated.",
            ],
          ],
        ),
      );
      body.appendChild(
        makeCodeBlock(
          "Nested vs. Unnested response envelope",
          `GET /api/v1/courses                 -> { success, total, totalPages, count, pagination, data }\nGET /api/v1/bootcamps/:id/courses   -> { success, count, data }`,
        ),
      );
    } else if (tabId === "uploads") {
      body.appendChild(
        el("p", {
          text: "Upload bootcamp photos with PUT /api/v1/bootcamps/:id/photo as multipart/form-data using field name file. You must be the bootcamp owner or an admin.",
        }),
      );
      body.appendChild(
        makeTable(
          ["Check", "Requirement", "On failure"],
          [
            [
              "Field name",
              "file (multipart/form-data)",
              "400 Please upload a file with field name 'file'",
            ],
            [
              "MIME type",
              "image/jpeg, image/png, image/gif, image/webp (SVG rejected)",
              "400",
            ],
            ["Extension", ".jpg, .jpeg, .png, .gif, .webp", "400"],
            [
              "File size",
              "MAX_FILE_UPLOAD bytes (default 1,000,000 / ~1 MB)",
              "413 (limitHandler) or 400",
            ],
            [
              "Filename safety",
              "Rewritten to photo_<bootcampId><ext> + path.resolve containment",
              "Path traversal blocked",
            ],
          ],
        ),
      );
      body.appendChild(
        makeCodeBlock(
          "curl — Upload a PNG image",
          `curl -X PUT ${origin}/api/v1/bootcamps/<BOOTCAMP_ID>/photo \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -H "x-csrf-token: <CSRF>" \\\n  -b cookies.txt \\\n  -F "file=@./banner.png"`,
        ),
      );
      body.appendChild(
        el("div", { className: "callout callout-warn" }, [
          el("strong", { text: "Serverless note: " }),
          "Local ",
          el("code", { text: "./public/uploads" }),
          " is auto-created at runtime, but serverless filesystems (e.g. Vercel) are ephemeral — persist production uploads in object storage such as S3.",
        ]),
      );
    } else if (tabId === "validation") {
      body.appendChild(
        el("p", {
          text: "All request bodies, path params, and query strings are validated by Zod v4 via middleware/validate.js. Zod collects every issue (not just the first) into an { [fieldPath]: message } map with source set to 'body', 'params', or 'query'.",
        }),
      );
      body.appendChild(
        makeTable(
          ["Constraint", "Exact rule", "Used on"],
          [
            [
              "ObjectId",
              "/^[0-9a-fA-F]{24}$/ (24 hex chars)",
              ":id, :bootcampId, course.bootcamp, review.bootcamp",
            ],
            [
              "Reset token",
              "/^[0-9a-fA-F]{40}$/ (40 hex chars)",
              "PUT /auth/resetpassword/:resettoken",
            ],
            [
              "Password",
              spec.constants.PASSWORD_RULE,
              "register, resetpassword, updatepassword (admin createUser uses min 6)",
            ],
            [
              "Email",
              "Zod v4 z.email() + RFC-friendly UserModel regex (lowercase trimmed)",
              "register, login, updatedetails, forgotpassword, bootcamp.email, /users",
            ],
            [
              "HTTP URL",
              "z.url() refined to http: or https: only (rejects javascript:)",
              "bootcamp.website",
            ],
            [
              "Radius distance",
              "Finite coerced number > 0 and <= 12500 miles",
              "GET /bootcamps/radius/:zipcode/:distance",
            ],
            [
              "Careers enum",
              spec.constants.CAREERS_ENUM.join(", "),
              "bootcamp.careers (array, min 1)",
            ],
            [
              "minimumSkill",
              spec.constants.SKILL_ENUM.join(" | "),
              "course.minimumSkill",
            ],
            [
              "scholarshipsAvailable",
              "Optional boolean (plural field name)",
              "course create & update",
            ],
            ["rating", "JSON number 1..10 inclusive", "review create & update"],
          ],
        ),
      );
    }
  }

  function makeTable(headers, rows) {
    const thead = el(
      "thead",
      null,
      el(
        "tr",
        null,
        headers.map((h) => el("th", { text: h })),
      ),
    );
    const tbody = el(
      "tbody",
      null,
      rows.map((cells) =>
        el(
          "tr",
          null,
          cells.map((c) => el("td", null, c)),
        ),
      ),
    );
    return el(
      "div",
      { className: "table-wrap" },
      el("table", null, [thead, tbody]),
    );
  }

  // Client-side pre-validation (warns without blocking intentional negative tests)
  function validateDraft(ep, pathVals, parsedBody, parseErr) {
    const warnings = [];
    if (ep.pathParams) {
      for (const p of ep.pathParams) {
        const val = (pathVals[p.name] || "").trim();
        if (p.required && !val) {
          warnings.push(`Path param :${p.name} is required.`);
        } else if (val && p.pattern && !new RegExp(p.pattern).test(val)) {
          warnings.push(
            `Path param :${p.name} — ${p.patternMessage || "invalid format"}.`,
          );
        } else if (val && p.minNum !== undefined) {
          const n = Number(val);
          if (
            !Number.isFinite(n) ||
            n < p.minNum ||
            (p.maxNum && n > p.maxNum)
          ) {
            warnings.push(
              `Path param :${p.name} must be a number between ${p.minNum} and ${p.maxNum}.`,
            );
          }
        }
      }
    }

    if (ep.bodyFields && !ep.isUpload) {
      if (parseErr) {
        warnings.push(
          `JSON syntax error: ${parseErr} (sending raw text will test 400 Invalid JSON payload).`,
        );
        return warnings;
      }
      if (
        parsedBody &&
        typeof parsedBody === "object" &&
        !Array.isArray(parsedBody)
      ) {
        for (const f of ep.bodyFields) {
          if (f.name.includes(" ")) continue; // grouped summary row on update
          const v = parsedBody[f.name];
          if (v === undefined || v === null || v === "") {
            if (f.required)
              warnings.push(`Body field "${f.name}" is required.`);
            continue;
          }
          if (
            f.min &&
            typeof v === "string" &&
            (f.trim ? v.trim().length : v.length) < f.min
          ) {
            warnings.push(
              `Body field "${f.name}" must be at least ${f.min} char(s).`,
            );
          }
          if (f.max && typeof v === "string" && v.length > f.max) {
            warnings.push(
              `Body field "${f.name}" exceeds max length ${f.max}.`,
            );
          }
          if (
            f.isEmail &&
            typeof v === "string" &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
          ) {
            warnings.push(`Body field "${f.name}" must be a valid email.`);
          }
          if (f.isHttpUrl && typeof v === "string") {
            try {
              const u = new URL(v);
              if (u.protocol !== "http:" && u.protocol !== "https:") {
                warnings.push(
                  `Body field "${f.name}" must use http:// or https://.`,
                );
              }
            } catch {
              warnings.push(`Body field "${f.name}" must be a valid URL.`);
            }
          }
          if (
            f.pattern &&
            typeof v === "string" &&
            !new RegExp(f.pattern).test(v)
          ) {
            warnings.push(
              `Body field "${f.name}" does not match required format.`,
            );
          }
          if (f.enumValues && !f.isArray && !f.enumValues.includes(v)) {
            warnings.push(
              `Body field "${f.name}" must be one of: ${f.enumValues.join(", ")}.`,
            );
          }
          if (f.isArray && f.enumValues) {
            if (!Array.isArray(v) || v.length < 1) {
              warnings.push(
                `Body field "${f.name}" must be a non-empty array.`,
              );
            } else {
              const bad = v.filter((x) => !f.enumValues.includes(x));
              if (bad.length) {
                warnings.push(
                  `Body field "${f.name}" has invalid value(s): ${bad.join(", ")}.`,
                );
              }
            }
          }
          if (
            f.minNum !== undefined &&
            (typeof v !== "number" || v < f.minNum)
          ) {
            warnings.push(
              `Body field "${f.name}" must be a number >= ${f.minNum}.`,
            );
          }
          if (
            f.maxNum !== undefined &&
            (typeof v !== "number" || v > f.maxNum)
          ) {
            warnings.push(
              `Body field "${f.name}" must be a number <= ${f.maxNum}.`,
            );
          }
        }
      }
    }
    return warnings;
  }

  function resolvePath(ep, pathVals) {
    return ep.path.replace(/:([a-zA-Z0-9_]+)/g, (_, name) => {
      const val = (pathVals[name] || "").trim();
      return val ? encodeURIComponent(val) : `:${name}`;
    });
  }

  function buildSnippets(ep, fullUrl, rawBody, fileSelected) {
    const method = ep.method;
    const headers = [];
    if (ep.access !== "PUBLIC" || state.jwt) {
      headers.push(["Authorization", `Bearer ${state.jwt || "<YOUR_JWT>"}`]);
    }
    if (ep.csrf) {
      headers.push(["x-csrf-token", state.csrf || "<CSRF_TOKEN>"]);
    }
    if (!ep.isUpload && rawBody && (method === "POST" || method === "PUT")) {
      headers.push(["Content-Type", "application/json"]);
    }

    const curlParts = [`curl -X ${method} "${fullUrl}"`];
    if (ep.csrf) curlParts.push(`  -b cookies.txt`);
    for (const [k, v] of headers) {
      curlParts.push(`  -H "${k}: ${v}"`);
    }
    if (ep.isUpload) {
      const fname = fileSelected ? fileSelected.name : "photo.png";
      curlParts.push(`  -F "file=@./${fname}"`);
    } else if (rawBody && (method === "POST" || method === "PUT")) {
      const singleLine = rawBody
        .replace(/\s+/g, " ")
        .trim()
        .replace(/'/g, "'\\''");
      curlParts.push(`  -d '${singleLine}'`);
    }

    const fetchHeaderObj = {};
    for (const [k, v] of headers) fetchHeaderObj[k] = v;

    let fetchCode = "";
    if (ep.isUpload) {
      fetchCode =
        `const formData = new FormData();\n` +
        `formData.append("file", fileInput.files[0]);\n\n` +
        `const res = await fetch("${fullUrl}", {\n` +
        `  method: "${method}",\n` +
        `  credentials: "same-origin",\n` +
        `  headers: ${JSON.stringify(fetchHeaderObj, null, 2).replace(/\n/g, "\n  ")},\n` +
        `  body: formData,\n` +
        `});\nconst data = await res.json();`;
    } else {
      const opts = {
        method,
        credentials: "same-origin",
      };
      if (Object.keys(fetchHeaderObj).length) opts.headers = fetchHeaderObj;
      let bodyLine = "";
      if (rawBody && (method === "POST" || method === "PUT")) {
        bodyLine = `,\n  body: JSON.stringify(${rawBody.replace(/\n/g, "\n  ")})`;
      }
      const optsJson = JSON.stringify(opts, null, 2).replace(
        /\}$/,
        `${bodyLine}\n}`,
      );
      fetchCode = `const res = await fetch("${fullUrl}", ${optsJson});\nconst data = await res.json();`;
    }

    return {
      curl: curlParts.join(" \\\n"),
      fetch: fetchCode,
    };
  }

  function renderValidationTables(ep) {
    const sections = [];

    if (ep.pathParams && ep.pathParams.length) {
      sections.push(
        el("div", { className: "ep-section" }, [
          el("h4", { text: "Path Parameters" }),
          makeTable(
            ["Parameter", "Type", "Validation Rules", "Example"],
            ep.pathParams.map((p) => [
              [
                el("code", { text: `:${p.name}` }),
                el("span", { className: "req-pill", text: "required" }),
              ],
              el("span", { className: "type-tag", text: p.type }),
              el(
                "ul",
                { className: "rule-list" },
                p.rules.map((r) => el("li", { text: r })),
              ),
              el("code", { text: p.example || "" }),
            ]),
          ),
        ]),
      );
    }

    if (ep.queryParams && ep.queryParams.length) {
      sections.push(
        el("div", { className: "ep-section" }, [
          el("h4", { text: "Query Parameters" }),
          makeTable(
            ["Parameter", "Type", "Rules / Allowed Values", "Default"],
            ep.queryParams.map((q) => [
              [
                el("code", { text: q.name }),
                el("span", { className: "opt-pill", text: "optional" }),
              ],
              el("span", { className: "type-tag", text: q.type }),
              el(
                "ul",
                { className: "rule-list" },
                q.rules.map((r) => el("li", { text: r })),
              ),
              el("span", { className: "muted", text: q.defaultVal || "—" }),
            ]),
          ),
        ]),
      );
    }

    if (ep.bodyFields && ep.bodyFields.length) {
      sections.push(
        el("div", { className: "ep-section" }, [
          el("h4", {
            text: ep.isUpload
              ? "Multipart Upload Fields"
              : "Request Body Field Validations (Zod v4)",
          }),
          makeTable(
            ["Field", "Type", "Validation Rules", "Default"],
            ep.bodyFields.map((f) => [
              [
                el("code", { text: f.name }),
                el("span", {
                  className: f.required ? "req-pill" : "opt-pill",
                  text: f.required ? "required" : "optional",
                }),
              ],
              el("span", { className: "type-tag", text: f.type }),
              el(
                "ul",
                { className: "rule-list" },
                f.rules.map((r) => el("li", { text: r })),
              ),
              el("span", { className: "muted", text: f.defaultVal || "—" }),
            ]),
          ),
        ]),
      );
    }

    if (ep.responses && ep.responses.length) {
      const panelId = `resp-details-${ep.id}`;
      const detailsWrap = el(
        "div",
        {
          id: panelId,
          className: "resp-details",
          hidden: true,
        },
        [
          makeTable(
            ["Status", "Meaning"],
            ep.responses.map((r) => {
              const cls =
                r.status >= 500
                  ? "badge-err"
                  : r.status >= 400
                    ? "badge-warn"
                    : "badge-ok";
              const cell = [el("div", { text: r.desc })];
              if (r.example) {
                const pre = el("pre", { className: "resp-example" });
                const code = el("code");
                highlightJsonInto(code, r.example);
                pre.appendChild(code);
                cell.push(pre);
              }
              return [
                el("span", {
                  className: `badge ${cls}`,
                  text: String(r.status),
                }),
                cell,
              ];
            }),
          ),
        ],
      );

      const actionLabel = el("span", {
        className: "resp-toggle-action",
        text: "Show details",
      });

      const statusPreview = el(
        "span",
        { className: "resp-status-preview" },
        ep.responses.map((r) => {
          const cls =
            r.status >= 500
              ? "badge-err"
              : r.status >= 400
                ? "badge-warn"
                : "badge-ok";
          return el("span", {
            className: `badge ${cls}`,
            text: String(r.status),
          });
        }),
      );

      const toggleBtn = el(
        "button",
        {
          type: "button",
          className: "resp-toggle-btn",
          "aria-expanded": "false",
          "aria-controls": panelId,
          "data-resp-toggle": ep.id,
          onClick: () => {
            const isOpen = toggleBtn.getAttribute("aria-expanded") === "true";
            const nextOpen = !isOpen;
            toggleBtn.classList.toggle("open", nextOpen);
            toggleBtn.setAttribute("aria-expanded", String(nextOpen));
            detailsWrap.hidden = !nextOpen;
            actionLabel.textContent = nextOpen
              ? "Hide details"
              : "Show details";
          },
        },
        [
          el("span", { className: "resp-toggle-left" }, [
            el("span", { className: "resp-chevron", "aria-hidden": "true" }, [
              makeChevronIcon("9 6 15 12 9 18"),
            ]),
            el("span", { className: "resp-toggle-title", text: "Responses" }),
            statusPreview,
          ]),
          actionLabel,
        ],
      );

      sections.push(
        el("div", { className: "ep-section" }, [toggleBtn, detailsWrap]),
      );
    }

    return sections;
  }

  function buildPlayground(ep) {
    const pathVals = {};
    const queryVals = {
      select: "",
      sort: "",
      page: "",
      limit: "",
      extra: "",
    };
    let activeSnippet = "curl";
    let selectedFile = null;

    const urlPreviewEl = el("div", { className: "pg-url-preview" });
    const warningsEl = el("div", {
      className: "validation-warnings",
      hidden: true,
    });
    const snippetPre = el("pre");
    const snippetCode = el("code");
    snippetPre.appendChild(snippetCode);

    const responseWrap = el("div", { className: "pg-response", hidden: true });
    const respBadges = el("div", { className: "pg-resp-badges" });
    const respPre = el("pre");
    const respCode = el("code");
    respPre.appendChild(respCode);
    const headersWrap = el("div", { hidden: true });
    const headersPre = el("pre");
    headersWrap.appendChild(headersPre);
    let lastRespText = "";

    const bodyTextarea =
      !ep.isUpload && (ep.method === "POST" || ep.method === "PUT")
        ? el("textarea", {
            spellcheck: "false",
            "aria-label": `${ep.path} JSON body`,
          })
        : null;
    if (bodyTextarea && ep.sampleBody) {
      bodyTextarea.value = JSON.stringify(ep.sampleBody, null, 2);
    }

    function currentFullUrl() {
      const resolved = resolvePath(ep, pathVals);
      const qs = new URLSearchParams();
      for (const k of ["select", "sort", "page", "limit"]) {
        if (queryVals[k] && queryVals[k].trim()) {
          qs.set(k, queryVals[k].trim());
        }
      }
      if (queryVals.extra && queryVals.extra.trim()) {
        const extraStr = queryVals.extra.trim().replace(/^\?/, "");
        const extraParams = new URLSearchParams(extraStr);
        for (const [ek, ev] of extraParams.entries()) {
          qs.append(ek, ev);
        }
      }
      const qStr = qs.toString();
      return `${cleanBaseUrl()}${resolved}${qStr ? `?${qStr}` : ""}`;
    }

    function refreshPreview() {
      const fullUrl = currentFullUrl();
      urlPreviewEl.textContent = "";
      urlPreviewEl.appendChild(el("strong", { text: `${ep.method} ` }));
      urlPreviewEl.appendChild(document.createTextNode(fullUrl));

      let parsedBody = null;
      let parseErr = null;
      const rawBody = bodyTextarea ? bodyTextarea.value : "";
      if (bodyTextarea && rawBody.trim()) {
        try {
          parsedBody = JSON.parse(rawBody);
        } catch (err) {
          parseErr = err.message;
        }
      }

      const warnings = validateDraft(ep, pathVals, parsedBody, parseErr);
      warningsEl.textContent = "";
      if (warnings.length) {
        warningsEl.hidden = false;
        warningsEl.appendChild(
          el("strong", {
            text: "Pre-flight validation hints (you can still send to test 400 errors):",
          }),
        );
        for (const w of warnings) {
          warningsEl.appendChild(el("div", { text: `• ${w}` }));
        }
      } else {
        warningsEl.hidden = true;
      }

      const snippets = buildSnippets(ep, fullUrl, rawBody, selectedFile);
      snippetCode.textContent = snippets[activeSnippet];
    }

    const inputControls = [];

    if (ep.pathParams && ep.pathParams.length) {
      for (const p of ep.pathParams) {
        const defaultVal =
          (p.name === "bootcampId" && state.savedIds.bootcampId) ||
          (p.name === "id" &&
            ep.id.startsWith("bc-") &&
            state.savedIds.bootcampId) ||
          (p.name === "id" &&
            ep.id.startsWith("course-") &&
            state.savedIds.courseId) ||
          (p.name === "id" &&
            ep.id.startsWith("rev-") &&
            state.savedIds.reviewId) ||
          (p.name === "id" &&
            ep.id.startsWith("user-") &&
            state.savedIds.userId) ||
          p.example ||
          "";
        pathVals[p.name] = defaultVal;

        const inp = el("input", {
          type: "text",
          value: defaultVal,
          placeholder: p.example || p.name,
          onInput: (e) => {
            pathVals[p.name] = e.target.value;
            refreshPreview();
          },
        });
        inputControls.push(
          el("div", { className: "field" }, [
            el("label", { text: `:${p.name} (${p.type})` }),
            inp,
          ]),
        );
      }
    }

    if (ep.queryParams && ep.queryParams.length) {
      const sortParam = ep.queryParams.find((q) => q.name === "sort");
      inputControls.push(
        el("div", { className: "field" }, [
          el("label", { text: "select" }),
          el("input", {
            type: "text",
            placeholder: "e.g. name,averageCost",
            onInput: (e) => {
              queryVals.select = e.target.value;
              refreshPreview();
            },
          }),
        ]),
      );
      if (sortParam && sortParam.options) {
        const sel = el(
          "select",
          {
            onChange: (e) => {
              queryVals.sort = e.target.value;
              refreshPreview();
            },
          },
          [
            el("option", { value: "", text: "(default: -createdAt)" }),
            ...sortParam.options.flatMap((f) => [
              el("option", { value: f, text: `${f} (asc)` }),
              el("option", { value: `-${f}`, text: `-${f} (desc)` }),
            ]),
          ],
        );
        inputControls.push(
          el("div", { className: "field" }, [
            el("label", { text: "sort" }),
            sel,
          ]),
        );
      }
      inputControls.push(
        el("div", { className: "field" }, [
          el("label", { text: "page" }),
          el("input", {
            type: "text",
            placeholder: "1",
            onInput: (e) => {
              queryVals.page = e.target.value;
              refreshPreview();
            },
          }),
        ]),
        el("div", { className: "field" }, [
          el("label", { text: "limit (1–50)" }),
          el("input", {
            type: "text",
            placeholder: "5",
            onInput: (e) => {
              queryVals.limit = e.target.value;
              refreshPreview();
            },
          }),
        ]),
        el("div", { className: "field" }, [
          el("label", { text: "extra filters (raw query)" }),
          el("input", {
            type: "text",
            placeholder: "housing=true&averageCost[lte]=10000",
            onInput: (e) => {
              queryVals.extra = e.target.value;
              refreshPreview();
            },
          }),
        ]),
      );
    }

    let fileInput = null;
    let fileInfo = null;
    if (ep.isUpload) {
      fileInfo = el("small", {
        className: "field-hint",
        text: "Allowed: .jpg, .jpeg, .png, .gif, .webp (max 1,000,000 bytes; SVG rejected).",
      });
      fileInput = el("input", {
        type: "file",
        accept:
          ".jpg,.jpeg,.png,.gif,.webp,image/jpeg,image/png,image/gif,image/webp",
        onChange: (e) => {
          selectedFile =
            e.target.files && e.target.files[0] ? e.target.files[0] : null;
          if (selectedFile) {
            fileInfo.textContent = `Selected: ${selectedFile.name} (${selectedFile.type || "unknown MIME"}, ${selectedFile.size.toLocaleString()} bytes)`;
          } else {
            fileInfo.textContent = "No file selected.";
          }
          refreshPreview();
        },
      });
    }

    const sendBtn = el("button", {
      className: "btn btn-sm btn-primary",
      type: "button",
      text: "Send Request",
    });

    sendBtn.addEventListener("click", async () => {
      sendBtn.disabled = true;
      sendBtn.textContent = "Sending...";

      try {
        // Auto-fetch CSRF token when sending a mutating request if empty
        if (ep.csrf && !state.csrf) {
          await fetchCsrfToken(true);
        }

        const fullUrl = currentFullUrl();
        const headers = {};
        if (state.jwt) {
          headers["Authorization"] = `Bearer ${state.jwt}`;
        }
        if (ep.csrf && state.csrf) {
          headers["x-csrf-token"] = state.csrf;
        }

        const fetchOpts = {
          method: ep.method,
          headers,
          credentials: "same-origin",
        };

        if (ep.isUpload) {
          const fd = new FormData();
          if (selectedFile) fd.append("file", selectedFile);
          fetchOpts.body = fd;
        } else if (bodyTextarea) {
          headers["Content-Type"] = "application/json";
          fetchOpts.body = bodyTextarea.value;
        }

        const started = performance.now();
        const res = await fetch(fullUrl, fetchOpts);
        const elapsed = Math.round(performance.now() - started);
        const text = await res.text();
        lastRespText = text;

        let parsed = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }

        // Auto-capture tokens & IDs on successful responses
        if (res.ok && parsed) {
          if (ep.capturesCsrf && parsed.csrfToken) {
            setCsrf(parsed.csrfToken);
            showToast("CSRF token captured");
          }
          if (ep.capturesToken && parsed.token) {
            setJwt(parsed.token);
            showToast("JWT captured into session");
          }
          if (ep.saveIdAs && parsed.data && parsed.data._id) {
            saveCapturedId(ep.saveIdAs, parsed.data._id);
          }
          if (ep.id === "auth-logout") {
            setJwt("");
          }
        }

        const badgeCls =
          res.status >= 500
            ? "badge-err"
            : res.status >= 400
              ? "badge-warn"
              : "badge-ok";

        respBadges.textContent = "";
        respBadges.appendChild(
          el("span", {
            className: `badge ${badgeCls}`,
            text: `${res.status} ${res.statusText || ""}`.trim(),
          }),
        );
        respBadges.appendChild(
          el("span", {
            className: "badge badge-neutral",
            text: `${elapsed} ms`,
          }),
        );
        respBadges.appendChild(
          el("span", {
            className: "badge badge-neutral",
            text: `${text.length.toLocaleString()} B`,
          }),
        );

        const rlRem = res.headers.get("ratelimit-remaining");
        const rlLim = res.headers.get("ratelimit-limit");
        if (rlRem !== null && rlLim !== null) {
          respBadges.appendChild(
            el("span", {
              className: "badge badge-accent",
              text: `Rate: ${rlRem}/${rlLim}`,
            }),
          );
        }

        if (parsed !== null) {
          highlightJsonInto(respCode, parsed);
        } else {
          respCode.textContent = text || "(empty response)";
        }

        const headerLines = [];
        res.headers.forEach((v, k) => headerLines.push(`${k}: ${v}`));
        headersPre.textContent =
          headerLines.join("\n") || "(no headers exposed)";

        responseWrap.hidden = false;
        refreshPreview();
      } catch (err) {
        respBadges.textContent = "";
        respBadges.appendChild(
          el("span", {
            className: "badge badge-err",
            text: "Network / CORS Error",
          }),
        );
        respCode.textContent = err.message;
        headersPre.textContent = "";
        responseWrap.hidden = false;
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = "Send Request";
      }
    });

    const toggleHeadersBtn = el("button", {
      className: "btn btn-xs btn-ghost",
      type: "button",
      text: "Headers",
      onClick: () => {
        headersWrap.hidden = !headersWrap.hidden;
      },
    });

    const copyRespBtn = el("button", {
      className: "btn btn-xs btn-ghost",
      type: "button",
      text: "Copy JSON",
      onClick: () => copyText(lastRespText, "response"),
    });

    responseWrap.appendChild(
      el("div", { className: "pg-resp-meta" }, [
        respBadges,
        el("div", { className: "pg-actions" }, [toggleHeadersBtn, copyRespBtn]),
      ]),
    );
    responseWrap.appendChild(headersWrap);
    responseWrap.appendChild(respPre);

    const curlTab = el("button", {
      type: "button",
      className: "snippet-tab active",
      text: "curl",
    });
    const fetchTab = el("button", {
      type: "button",
      className: "snippet-tab",
      text: "fetch",
    });
    curlTab.addEventListener("click", () => {
      activeSnippet = "curl";
      curlTab.classList.add("active");
      fetchTab.classList.remove("active");
      refreshPreview();
    });
    fetchTab.addEventListener("click", () => {
      activeSnippet = "fetch";
      fetchTab.classList.add("active");
      curlTab.classList.remove("active");
      refreshPreview();
    });

    const children = [
      el("div", { className: "playground-head" }, [
        el("div", { className: "playground-title" }, [
          el("span", { text: "Try It Out" }),
          ep.csrf
            ? el("span", { className: "badge badge-warn", text: "Auto CSRF" })
            : null,
          ep.access !== "PUBLIC"
            ? el("span", {
                className: "badge badge-accent",
                text: "Uses Session JWT",
              })
            : null,
        ]),
        bodyTextarea && ep.sampleBody
          ? el("button", {
              className: "btn btn-xs btn-ghost",
              type: "button",
              text: "Reset Sample Body",
              onClick: () => {
                const sample = { ...ep.sampleBody };
                if (sample.bootcamp && state.savedIds.bootcampId) {
                  sample.bootcamp = state.savedIds.bootcampId;
                }
                bodyTextarea.value = JSON.stringify(sample, null, 2);
                refreshPreview();
              },
            })
          : null,
      ]),
      urlPreviewEl,
    ];

    if (inputControls.length) {
      children.push(el("div", { className: "pg-grid" }, inputControls));
    }
    if (bodyTextarea) {
      bodyTextarea.addEventListener("input", refreshPreview);
      children.push(
        el("div", { className: "field" }, [
          el("label", { text: "Request Body (JSON)" }),
          bodyTextarea,
        ]),
      );
    }
    if (ep.isUpload) {
      children.push(
        el("div", { className: "file-drop" }, [
          el("label", { text: "Select image file (field: file)" }),
          fileInput,
          fileInfo,
        ]),
      );
    }

    children.push(warningsEl);
    children.push(
      el("div", { className: "pg-actions" }, [
        sendBtn,
        el("button", {
          className: "btn btn-sm btn-ghost",
          type: "button",
          text: "Copy curl",
          onClick: () => {
            const snips = buildSnippets(
              ep,
              currentFullUrl(),
              bodyTextarea ? bodyTextarea.value : "",
              selectedFile,
            );
            copyText(snips.curl, "curl command");
          },
        }),
      ]),
    );
    children.push(responseWrap);
    children.push(
      el("div", { className: "code-block" }, [
        el("div", { className: "code-block-header" }, [
          el("div", { className: "snippet-tabs" }, [curlTab, fetchTab]),
          el("button", {
            className: "btn btn-xs btn-ghost",
            type: "button",
            text: "Copy",
            onClick: () => copyText(snippetCode.textContent, activeSnippet),
          }),
        ]),
        snippetPre,
      ]),
    );

    const wrap = el("div", { className: "playground" }, children);
    refreshPreview();
    return wrap;
  }

  function buildEndpointCard(ep) {
    const body = el("div", { className: "ep-body", hidden: true });
    let initialized = false;

    const chevron = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    );
    chevron.setAttribute("viewBox", "0 0 24 24");
    chevron.setAttribute("width", "16");
    chevron.setAttribute("height", "16");
    chevron.setAttribute("fill", "none");
    chevron.setAttribute("stroke", "currentColor");
    chevron.setAttribute("stroke-width", "2");
    chevron.setAttribute("stroke-linecap", "round");
    chevron.setAttribute("stroke-linejoin", "round");
    const poly = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "polyline",
    );
    poly.setAttribute("points", "6 9 12 15 18 9");
    chevron.appendChild(poly);

    const card = el("article", {
      className: "ep-card",
      id: `ep-${ep.id}`,
      "data-method": ep.method,
      "data-access": ep.access,
    });

    function ensureInitialized() {
      if (initialized) return;
      initialized = true;
      const metaPills = [
        el("span", {
          className: `badge ${ep.access === "PUBLIC" ? "badge-ok" : ep.access === "ADMIN" ? "badge-err" : "badge-accent"}`,
          text: `Access: ${ep.accessLabel}`,
        }),
        el("span", {
          className: "badge badge-neutral",
          text: `Limit: ${ep.rateLimit}`,
        }),
        el("span", {
          className: "badge badge-neutral",
          text: `Success: ${ep.successStatus}`,
        }),
        el("span", {
          className: `badge ${ep.csrf ? "badge-warn" : "badge-neutral"}`,
          text: ep.csrf ? "CSRF: required (non-dev)" : "CSRF: not required",
        }),
      ];

      body.appendChild(
        el("div", { className: "ep-desc-row" }, [
          el("p", { text: ep.summary }),
          el("div", { className: "ep-meta-pills" }, metaPills),
        ]),
      );

      for (const sec of renderValidationTables(ep)) {
        body.appendChild(sec);
      }

      body.appendChild(buildPlayground(ep));
    }

    function setOpen(open) {
      if (open) ensureInitialized();
      card.classList.toggle("open", open);
      body.hidden = !open;
      summaryBtn.setAttribute("aria-expanded", String(open));
    }

    const summaryBtn = el(
      "button",
      {
        type: "button",
        className: "ep-summary",
        "aria-expanded": "false",
        onClick: () => setOpen(body.hidden),
      },
      [
        el("div", { className: "ep-summary-left" }, [
          el("span", {
            className: `ep-method method-${ep.method}`,
            text: ep.method,
          }),
          el("span", { className: "ep-path", text: ep.path }),
          el("span", { className: "ep-title", text: ep.title }),
        ]),
        el("div", { className: "ep-summary-right" }, [
          el("span", {
            className: `badge ${ep.access === "PUBLIC" ? "badge-ok" : ep.access === "ADMIN" ? "badge-err" : "badge-neutral"}`,
            text: ep.accessLabel,
          }),
          el("span", { className: "ep-chevron" }, chevron),
        ]),
      ],
    );

    card.appendChild(summaryBtn);
    card.appendChild(body);
    card.__setOpen = setOpen;
    card.__ep = ep;
    return card;
  }

  const sidebarGroupsMap = new Map();
  const endpointGroupMap = new Map();

  function makeChevronIcon(points) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "14");
    svg.setAttribute("height", "14");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const poly = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "polyline",
    );
    poly.setAttribute("points", points);
    svg.appendChild(poly);
    return svg;
  }

  function persistSidebarOpen() {
    localStorage.setItem(
      STORAGE_KEYS.sidebarOpen,
      JSON.stringify(state.sidebarOpen),
    );
  }

  function setSidebarGroupOpen(groupId, isOpen, persist = true) {
    const entry = sidebarGroupsMap.get(groupId);
    const open = Boolean(isOpen);
    if (persist) {
      state.sidebarOpen[groupId] = open;
      persistSidebarOpen();
    }
    if (!entry) return;
    entry.btn.classList.toggle("open", open);
    entry.btn.setAttribute("aria-expanded", String(open));
    entry.sub.hidden = !open;
  }

  function setAllSidebarGroupsOpen(isOpen) {
    for (const g of spec.groups) {
      setSidebarGroupOpen(g.id, isOpen, true);
    }
  }

  function ensureSidebarGroupForEndpoint(epId) {
    const groupId = endpointGroupMap.get(epId);
    if (groupId) {
      setSidebarGroupOpen(groupId, true, true);
    }
  }

  function renderSidebar() {
    const root = document.getElementById("sidebar-groups");
    if (!root) return;
    root.textContent = "";
    sidebarGroupsMap.clear();
    endpointGroupMap.clear();
    let total = 0;

    for (const g of spec.groups) {
      total += g.endpoints.length;
      const isOpen = Boolean(state.sidebarOpen[g.id]);
      const subId = `nav-sub-${g.id}`;

      const countEl = el("span", {
        className: "nav-count",
        text: String(g.endpoints.length),
      });

      const btn = el(
        "button",
        {
          type: "button",
          className: `nav-group-btn${isOpen ? " open" : ""}`,
          "aria-expanded": String(isOpen),
          "aria-controls": subId,
          "data-group-toggle": g.id,
          onClick: () => {
            const currentlyOpen = btn.getAttribute("aria-expanded") === "true";
            setSidebarGroupOpen(g.id, !currentlyOpen, true);
          },
        },
        [
          el("span", { className: "nav-group-left" }, [
            el("span", { className: "nav-chevron", "aria-hidden": "true" }, [
              makeChevronIcon("9 6 15 12 9 18"),
            ]),
            el("span", { text: g.name }),
          ]),
          countEl,
        ],
      );

      const sub = el("div", {
        className: "nav-sublist",
        id: subId,
        hidden: !isOpen,
      });

      const epLinks = [];
      for (const ep of g.endpoints) {
        endpointGroupMap.set(ep.id, g.id);
        const link = el(
          "a",
          {
            className: "nav-ep-link",
            href: `#ep-${ep.id}`,
            "data-ep-id": ep.id,
            title: `${ep.method} ${ep.path} — ${ep.title}`,
            onClick: () => {
              closeMobileSidebar();
              setSidebarGroupOpen(g.id, true, true);
              const card = document.getElementById(`ep-${ep.id}`);
              if (card && card.__setOpen) card.__setOpen(true);
            },
          },
          [
            el("span", {
              className: `nav-method method-${ep.method}`,
              text: ep.method === "DELETE" ? "DEL" : ep.method,
            }),
            el("span", {
              className: "nav-ep-path",
              text: ep.path.replace("/api/v1", ""),
            }),
          ],
        );
        epLinks.push({ ep, link });
        sub.appendChild(link);
      }

      const groupWrap = el(
        "div",
        {
          className: "nav-group",
          "data-sidebar-group": g.id,
        },
        [btn, sub],
      );

      sidebarGroupsMap.set(g.id, {
        group: g,
        wrap: groupWrap,
        btn,
        sub,
        countEl,
        epLinks,
      });

      root.appendChild(groupWrap);
    }

    const statEl = document.getElementById("stat-endpoints");
    const metricEl = document.getElementById("metric-ops");
    if (statEl) statEl.textContent = String(total);
    if (metricEl) metricEl.textContent = String(total);
  }

  function renderEndpoints() {
    const root = document.getElementById("endpoints-root");
    if (!root) return;
    root.textContent = "";
    for (const g of spec.groups) {
      const section = el("section", {
        className: "group-section",
        id: `group-${g.id}`,
        "data-group": g.id,
      });
      section.appendChild(
        el("div", { className: "group-header" }, [
          el("div", null, [
            el("h2", { text: g.name }),
            el("p", { className: "group-desc", text: g.description }),
          ]),
          el("span", {
            className: "badge badge-neutral",
            text: `${g.endpoints.length} endpoints`,
          }),
        ]),
      );
      for (const ep of g.endpoints) {
        section.appendChild(buildEndpointCard(ep));
      }
      root.appendChild(section);
    }

    // Open health & login cards by default for immediate clarity
    const first = document.getElementById("ep-sys-health");
    if (first && first.__setOpen) first.__setOpen(true);
  }

  function renderChecklist() {
    const root = document.getElementById("checklist-items");
    const countEl = document.getElementById("checklist-count");
    if (!root) return;
    root.textContent = "";
    let doneCount = 0;

    for (const item of spec.checklist) {
      const done = Boolean(state.checklist[item.id]);
      if (done) doneCount++;
      const cb = el("input", {
        type: "checkbox",
        checked: done,
        "aria-label": item.title,
        onChange: (e) => {
          state.checklist[item.id] = e.target.checked;
          localStorage.setItem(
            STORAGE_KEYS.checklist,
            JSON.stringify(state.checklist),
          );
          renderChecklist();
        },
      });
      root.appendChild(
        el("div", { className: `check-card${done ? " done" : ""}` }, [
          cb,
          el("div", { className: "check-card-body" }, [
            el("div", { className: "check-card-title" }, [
              el("span", { text: item.title }),
              el("a", {
                className: "jump-link",
                href: `#ep-${item.target}`,
                text: "Jump →",
                onClick: () => {
                  ensureSidebarGroupForEndpoint(item.target);
                  const card = document.getElementById(`ep-${item.target}`);
                  if (card && card.__setOpen) card.__setOpen(true);
                },
              }),
            ]),
            el("div", { className: "check-card-desc", text: item.desc }),
          ]),
        ]),
      );
    }
    if (countEl) {
      countEl.textContent = `${doneCount} / ${spec.checklist.length} completed`;
    }
  }

  function renderErrorsAndRates() {
    const root = document.getElementById("errors-rates-body");
    if (!root) return;
    root.textContent = "";

    root.appendChild(
      el("div", { className: "ep-section" }, [
        el("h4", { text: "HTTP Error Status Codes" }),
        makeTable(
          ["Status", "When it occurs"],
          spec.errorCodes.map((e) => [
            el("span", {
              className: `badge ${Number(e.code) >= 500 ? "badge-err" : "badge-warn"}`,
              text: e.code,
            }),
            e.cause,
          ]),
        ),
      ]),
    );

    root.appendChild(
      el("div", { className: "ep-section" }, [
        el("h4", { text: "Rate Limits (express-rate-limit v8)" }),
        makeTable(
          ["Scope", "Limit", "Window"],
          spec.rateLimits.map((r) => [
            el("code", { text: r.scope }),
            r.limit,
            r.window,
          ]),
        ),
      ]),
    );
  }

  function endpointMatchesFilter(ep, q) {
    const matchMethod =
      state.methodFilter === "ALL" || ep.method === state.methodFilter;
    const matchAuth =
      state.authFilter === "ALL" ||
      (state.authFilter === "PUBLIC" && ep.access === "PUBLIC") ||
      (state.authFilter === "AUTH" && ep.access !== "PUBLIC") ||
      (state.authFilter === "ADMIN" && ep.access === "ADMIN");

    let matchQuery = true;
    if (q) {
      const hay = [
        ep.method,
        ep.path,
        ep.title,
        ep.summary,
        ep.accessLabel,
        ...(ep.bodyFields || []).map((f) => f.name),
        ...(ep.pathParams || []).map((p) => p.name),
        ...(ep.queryParams || []).map((qp) => qp.name),
      ]
        .join(" ")
        .toLowerCase();
      matchQuery = hay.includes(q);
    }

    return matchMethod && matchAuth && matchQuery;
  }

  function applyFilters() {
    const q = state.search.trim().toLowerCase();
    const hasFilter =
      Boolean(q) || state.methodFilter !== "ALL" || state.authFilter !== "ALL";
    let visibleTotal = 0;

    document.querySelectorAll(".group-section").forEach((sec) => {
      let groupVisible = 0;
      const visibleIds = new Set();
      sec.querySelectorAll(".ep-card").forEach((card) => {
        const ep = card.__ep;
        const show = endpointMatchesFilter(ep, q);
        card.hidden = !show;
        if (show) {
          groupVisible++;
          visibleIds.add(ep.id);
        }
      });
      sec.hidden = groupVisible === 0;
      visibleTotal += groupVisible;

      const groupId = sec.getAttribute("data-group");
      const entry = sidebarGroupsMap.get(groupId);
      if (entry) {
        entry.wrap.hidden = groupVisible === 0;
        entry.countEl.textContent = String(
          hasFilter ? groupVisible : entry.group.endpoints.length,
        );
        for (const { ep, link } of entry.epLinks) {
          link.hidden = !visibleIds.has(ep.id);
        }
        if (hasFilter) {
          setSidebarGroupOpen(groupId, groupVisible > 0, false);
        } else {
          setSidebarGroupOpen(
            groupId,
            Boolean(state.sidebarOpen[groupId]),
            false,
          );
        }
      }
    });

    const empty = document.getElementById("no-results");
    if (empty) empty.hidden = visibleTotal > 0;
  }

  function closeMobileSidebar() {
    const sb = document.getElementById("sidebar");
    const bd = document.getElementById("sidebar-backdrop");
    const btn = document.getElementById("menu-toggle");
    if (sb) sb.classList.remove("open");
    if (bd) bd.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function bindControls() {
    const menuBtn = document.getElementById("menu-toggle");
    const sb = document.getElementById("sidebar");
    const bd = document.getElementById("sidebar-backdrop");
    if (menuBtn && sb && bd) {
      menuBtn.addEventListener("click", () => {
        const open = !sb.classList.contains("open");
        sb.classList.toggle("open", open);
        bd.hidden = !open;
        menuBtn.setAttribute("aria-expanded", String(open));
      });
      bd.addEventListener("click", closeMobileSidebar);
    }

    const searchInput = document.getElementById("search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.search = e.target.value;
        applyFilters();
      });
      document.addEventListener("keydown", (e) => {
        if (
          e.key === "/" &&
          document.activeElement !== searchInput &&
          !/^(INPUT|TEXTAREA|SELECT)$/.test(
            (document.activeElement && document.activeElement.tagName) || "",
          )
        ) {
          e.preventDefault();
          searchInput.focus();
        }
      });
    }

    document.querySelectorAll("#method-filters .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document
          .querySelectorAll("#method-filters .chip")
          .forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        state.methodFilter = chip.getAttribute("data-method");
        applyFilters();
      });
    });

    const authFilter = document.getElementById("auth-filter");
    if (authFilter) {
      authFilter.addEventListener("change", (e) => {
        state.authFilter = e.target.value;
        applyFilters();
      });
    }

    document
      .getElementById("sidebar-expand-all")
      ?.addEventListener("click", () => {
        setAllSidebarGroupsOpen(true);
      });

    document
      .getElementById("sidebar-collapse-all")
      ?.addEventListener("click", () => {
        setAllSidebarGroupsOpen(false);
      });

    document.getElementById("expand-all-btn")?.addEventListener("click", () => {
      document.querySelectorAll(".ep-card").forEach((c) => {
        if (!c.hidden && c.__setOpen) c.__setOpen(true);
      });
    });

    document
      .getElementById("collapse-all-btn")
      ?.addEventListener("click", () => {
        document.querySelectorAll(".ep-card").forEach((c) => {
          if (c.__setOpen) c.__setOpen(false);
        });
      });

    document
      .getElementById("reset-filters-btn")
      ?.addEventListener("click", () => {
        state.search = "";
        state.methodFilter = "ALL";
        state.authFilter = "ALL";
        if (searchInput) searchInput.value = "";
        if (authFilter) authFilter.value = "ALL";
        document.querySelectorAll("#method-filters .chip").forEach((c) => {
          c.classList.toggle("active", c.getAttribute("data-method") === "ALL");
        });
        applyFilters();
      });

    document
      .getElementById("base-url-input")
      ?.addEventListener("input", (e) => {
        state.baseUrl = e.target.value.trim();
        if (state.baseUrl)
          sessionStorage.setItem(STORAGE_KEYS.baseUrl, state.baseUrl);
        else sessionStorage.removeItem(STORAGE_KEYS.baseUrl);
      });

    document.getElementById("reset-base-url")?.addEventListener("click", () => {
      state.baseUrl = window.location.origin;
      sessionStorage.removeItem(STORAGE_KEYS.baseUrl);
      syncSessionUI();
      showToast("Base URL reset to current origin");
    });

    document.getElementById("jwt-input")?.addEventListener("input", (e) => {
      setJwt(e.target.value);
    });

    document.getElementById("clear-jwt-btn")?.addEventListener("click", () => {
      setJwt("");
      showToast("JWT cleared");
    });

    document.getElementById("csrf-input")?.addEventListener("input", (e) => {
      setCsrf(e.target.value);
    });

    document.getElementById("fetch-csrf-btn")?.addEventListener("click", () => {
      fetchCsrfToken(false);
    });

    document.getElementById("status-pill")?.addEventListener("click", () => {
      probeHealth(true);
    });

    document
      .getElementById("probe-health-btn")
      ?.addEventListener("click", () => {
        probeHealth(true);
      });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        renderGuideTab(btn.getAttribute("data-tab"));
      });
    });

    document
      .getElementById("reset-checklist-btn")
      ?.addEventListener("click", () => {
        state.checklist = {};
        localStorage.removeItem(STORAGE_KEYS.checklist);
        renderChecklist();
        showToast("Checklist reset");
      });

    const syncFromHash = () => {
      const hash = window.location.hash || "";
      if (hash.startsWith("#ep-")) {
        const epId = hash.slice(4);
        ensureSidebarGroupForEndpoint(epId);
        const card = document.getElementById(hash.slice(1));
        if (card && card.__setOpen) card.__setOpen(true);
      } else if (hash.startsWith("#group-")) {
        const groupId = hash.slice(7);
        if (sidebarGroupsMap.has(groupId)) {
          setSidebarGroupOpen(groupId, true, true);
        }
      }
    };
    window.addEventListener("hashchange", syncFromHash);
    if (window.location.hash) syncFromHash();
  }

  // Boot
  initTheme();
  renderSidebar();
  renderEndpoints();
  renderGuideTab("quickstart");
  renderChecklist();
  renderErrorsAndRates();
  syncSessionUI();
  bindControls();
  // Defer initial health probe until after first paint so the portal becomes interactive immediately
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => probeHealth(false), { timeout: 1500 });
  } else {
    setTimeout(() => probeHealth(false), 0);
  }
})();
