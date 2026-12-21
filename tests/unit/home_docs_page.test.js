const fs = require("fs");
const path = require("path");
const vm = require("vm");
const request = require("supertest");
const { mockCjs } = require("../helpers/cjsMock");

mockCjs(__filename, "../../src/infrastructure/db", () =>
  vi.fn().mockResolvedValue(true),
);
const app = require("../../index");

describe("Home Page API Documentation & Playground", () => {
  it("GET / serves the HTML docs portal with strict CSP (no inline scripts or handlers)", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/i);
    expect(res.headers["content-security-policy"]).toBeDefined();
    expect(res.text).toContain("DevCamper API");
    expect(res.text).toContain("/docs-assets/styles.css");
    expect(res.text).toContain("/docs-assets/api-spec.js");
    expect(res.text).toContain("/docs-assets/app.js");

    // Ensure strict Helmet script-src 'self' compliance without HTML-filtering regexes (CodeQL js/bad-tag-filter)
    const lowerHtml = res.text.toLowerCase();
    const scriptTags = [];
    let cursor = 0;
    while (cursor < lowerHtml.length) {
      const start = lowerHtml.indexOf("<script", cursor);
      if (start === -1) break;
      const nextChar = lowerHtml[start + 7];
      if (nextChar && !/[\s>/]/.test(nextChar)) {
        cursor = start + 7;
        continue;
      }
      const openEnd = res.text.indexOf(">", start);
      expect(openEnd).toBeGreaterThan(start);
      const openTag = res.text.slice(start, openEnd + 1);
      const closeStart = lowerHtml.indexOf("</script", openEnd + 1);
      expect(closeStart).toBeGreaterThan(openEnd);
      const closeEnd = res.text.indexOf(">", closeStart);
      expect(closeEnd).toBeGreaterThan(closeStart);
      const innerBody = res.text.slice(openEnd + 1, closeStart);
      scriptTags.push({ openTag, innerBody });
      cursor = closeEnd + 1;
    }

    expect(scriptTags.length).toBe(2);
    for (const { openTag, innerBody } of scriptTags) {
      expect(openTag).toMatch(/\bsrc="\/docs-assets\//);
      expect(innerBody).toBe("");
    }
    expect(res.text).not.toMatch(/\son[a-z]+=/i);
    expect(res.text).not.toMatch(/\sstyle=/i);
  });

  it("serves CSS and JS assets from /docs-assets/ with correct MIME types", async () => {
    const css = await request(app).get("/docs-assets/styles.css");
    expect(css.status).toBe(200);
    expect(css.headers["content-type"]).toMatch(/text\/css/i);

    const specJs = await request(app).get("/docs-assets/api-spec.js");
    expect(specJs.status).toBe(200);
    expect(specJs.headers["content-type"]).toMatch(/javascript/i);

    const appJs = await request(app).get("/docs-assets/app.js");
    expect(appJs.status).toBe(200);
    expect(appJs.headers["content-type"]).toMatch(/javascript/i);

    // Directory root should not serve index.html; traversal attempts fall through to 404
    const dirRoot = await request(app).get("/docs-assets/");
    expect(dirRoot.status).toBe(404);
    const traversal = await request(app).get("/docs-assets/../index.js");
    expect(traversal.status).toBe(404);
  });

  it("pre-compresses home docs (br/gzip), emits content hashes, ETags, 304s, and Vercel CDN cache headers", async () => {
    const express = require("express");
    const { createHomeDocsHandlers } = require("../../src/web/home/homeAssets");
    const prodApp = express();
    const { homeHandler, assetHandler, bundle } = createHomeDocsHandlers({
      isProduction: true,
    });
    prodApp.get("/", homeHandler);
    prodApp.use("/docs-assets", assetHandler);

    // Home HTML has ?v=<hash> cache-busting query strings and edge s-maxage caching
    const home = await request(prodApp)
      .get("/")
      .set("Accept-Encoding", "br, gzip");
    expect(home.status).toBe(200);
    expect(home.headers["content-encoding"]).toBe("br");
    expect(home.headers["vary"]).toContain("Accept-Encoding");
    expect(home.headers["cache-control"]).toBe(
      "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    );
    expect(home.headers["etag"]).toBeDefined();
    expect(home.text).toContain(
      `/docs-assets/styles.css?v=${bundle.assets.get("styles.css").hash}`,
    );
    expect(home.text).toContain(
      `/docs-assets/api-spec.js?v=${bundle.assets.get("api-spec.js").hash}`,
    );
    expect(home.text).toContain(
      `/docs-assets/app.js?v=${bundle.assets.get("app.js").hash}`,
    );

    // Conditional request returns 304 Not Modified
    const notMod = await request(prodApp)
      .get("/")
      .set("If-None-Match", home.headers["etag"]);
    expect(notMod.status).toBe(304);

    // Gzip fallback works
    const gz = await request(prodApp)
      .get("/docs-assets/app.js")
      .set("Accept-Encoding", "gzip");
    expect(gz.status).toBe(200);
    expect(gz.headers["content-encoding"]).toBe("gzip");
    expect(gz.headers["cache-control"]).toBe(
      "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    );

    // Versioned asset gets 1-year immutable CDN cache header
    const appHash = bundle.assets.get("app.js").hash;
    const immut = await request(prodApp)
      .get(`/docs-assets/app.js?v=${appHash}`)
      .set("Accept-Encoding", "br");
    expect(immut.status).toBe(200);
    expect(immut.headers["content-encoding"]).toBe("br");
    expect(immut.headers["cache-control"]).toBe(
      "public, max-age=31536000, immutable",
    );

    // Verify GET / bypasses session cookie creation & rate-limit headers
    const rootRes = await request(app).get("/");
    expect(rootRes.headers["set-cookie"]).toBeUndefined();
    expect(rootRes.headers["ratelimit-limit"]).toBeUndefined();
  });

  it("api-spec.js covers all 35 endpoints across 6 groups with valid structure and exact field rules", () => {
    const specPath = path.join(
      __dirname,
      "..",
      "..",
      "src",
      "web",
      "home",
      "api-spec.js",
    );
    const code = fs.readFileSync(specPath, "utf8");
    const sandbox = { window: {} };
    vm.runInNewContext(code, sandbox);

    const spec = sandbox.window.DEVCAMPER_API_SPEC;
    expect(spec).toBeDefined();
    expect(spec.groups.length).toBe(6);

    const endpoints = spec.groups.flatMap((g) => g.endpoints);
    expect(endpoints.length).toBe(35);

    const requiredKeys = [
      "GET /health",
      "GET /ready",
      "GET /api/v1/auth/csrf-token",
      "POST /api/v1/auth/register",
      "POST /api/v1/auth/login",
      "GET /api/v1/auth/logout",
      "GET /api/v1/auth/me",
      "PUT /api/v1/auth/updatedetails",
      "PUT /api/v1/auth/updatepassword",
      "POST /api/v1/auth/forgotpassword",
      "PUT /api/v1/auth/resetpassword/:resettoken",
      "GET /api/v1/bootcamps",
      "GET /api/v1/bootcamps/radius/:zipcode/:distance",
      "GET /api/v1/bootcamps/:id",
      "POST /api/v1/bootcamps",
      "PUT /api/v1/bootcamps/:id",
      "DELETE /api/v1/bootcamps/:id",
      "PUT /api/v1/bootcamps/:id/photo",
      "GET /api/v1/courses",
      "GET /api/v1/bootcamps/:bootcampId/courses",
      "GET /api/v1/courses/:id",
      "POST /api/v1/bootcamps/:bootcampId/courses",
      "PUT /api/v1/courses/:id",
      "DELETE /api/v1/courses/:id",
      "GET /api/v1/reviews",
      "GET /api/v1/bootcamps/:bootcampId/reviews",
      "GET /api/v1/reviews/:id",
      "POST /api/v1/bootcamps/:bootcampId/reviews",
      "PUT /api/v1/reviews/:id",
      "DELETE /api/v1/reviews/:id",
      "GET /api/v1/users",
      "POST /api/v1/users",
      "GET /api/v1/users/:id",
      "PUT /api/v1/users/:id",
      "DELETE /api/v1/users/:id",
    ];

    const documented = new Set(
      endpoints.map((ep) => `${ep.method} ${ep.path}`),
    );
    for (const key of requiredKeys) {
      expect(documented.has(key)).toBe(true);
    }

    // Confirm Zod password regex, ObjectId regex, reset token regex, and plural scholarshipsAvailable
    const courseCreate = endpoints.find((e) => e.id === "course-create");
    expect(
      courseCreate.bodyFields.some((f) => f.name === "scholarshipsAvailable"),
    ).toBe(true);
    expect(
      courseCreate.bodyFields.some((f) => f.name === "scholarshipAvailable"),
    ).toBe(false);

    const resetPw = endpoints.find((e) => e.id === "auth-reset-password");
    expect(new RegExp(resetPw.pathParams[0].pattern).test("a".repeat(40))).toBe(
      true,
    );
    expect(new RegExp(resetPw.pathParams[0].pattern).test("short")).toBe(false);

    expect(
      new RegExp(spec.constants.PASSWORD_REGEX_STR).test("Password123!"),
    ).toBe(true);
    expect(new RegExp(spec.constants.PASSWORD_REGEX_STR).test("weak")).toBe(
      false,
    );
    expect(spec.checklist.length).toBe(9);
  });

  it("app.js parses cleanly and avoids innerHTML", () => {
    const appJsPath = path.join(
      __dirname,
      "..",
      "..",
      "src",
      "web",
      "home",
      "app.js",
    );
    const appCode = fs.readFileSync(appJsPath, "utf8");
    expect(appCode).not.toMatch(/\.innerHTML\s*=/);
    expect(appCode).not.toMatch(/\.outerHTML\s*=/);
    expect(appCode).not.toMatch(/document\.write\s*\(/);
  });

  it("supports collapsible sidebar categories, expand/collapse all, persistence, search auto-expand, and checklist jump sync", () => {
    const makeStorage = (initial = {}) => {
      const map = new Map(Object.entries(initial));
      return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(String(k), String(v)),
        removeItem: (k) => map.delete(String(k)),
      };
    };

    const matchSimple = (node, selector) => {
      if (!node || !node.tagName) return false;
      const parts = selector.split(" ").filter(Boolean);
      if (parts.length > 1) {
        const last = parts[parts.length - 1];
        if (!matchSimple(node, last)) return false;
        let cur = node.parentNode;
        for (let i = parts.length - 2; i >= 0; i--) {
          while (cur && !matchSimple(cur, parts[i])) cur = cur.parentNode;
          if (!cur) return false;
          cur = cur.parentNode;
        }
        return true;
      }
      let s = selector;
      const attrMatches = [];
      s = s.replace(/\[([^\]=]+)="([^"]*)"\]/g, (_, k, v) => {
        attrMatches.push([k, v]);
        return "";
      });
      const idMatch = s.match(/#([a-zA-Z0-9_-]+)/);
      if (idMatch) {
        if (node.id !== idMatch[1]) return false;
        s = s.replace(idMatch[0], "");
      }
      const classes = [];
      s = s.replace(/\.([a-zA-Z0-9_-]+)/g, (_, c) => {
        classes.push(c);
        return "";
      });
      if (s && node.tagName.toLowerCase() !== s.toLowerCase()) return false;
      for (const c of classes) {
        if (!node.classList.contains(c)) return false;
      }
      for (const [k, v] of attrMatches) {
        if (node.getAttribute(k) !== v) return false;
      }
      return true;
    };

    class FakeEl {
      constructor(tagName) {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.attrs = new Map();
        this.listeners = new Map();
        this.hidden = false;
        this.value = "";
        this._text = "";
        this.classList = {
          _set: () =>
            new Set(
              String(this.attrs.get("class") || "")
                .split(/\s+/)
                .filter(Boolean),
            ),
          add: (...cls) => {
            const set = this.classList._set();
            cls.forEach((c) => set.add(c));
            this.attrs.set("class", [...set].join(" "));
          },
          remove: (...cls) => {
            const set = this.classList._set();
            cls.forEach((c) => set.delete(c));
            this.attrs.set("class", [...set].join(" "));
          },
          toggle: (c, force) => {
            const set = this.classList._set();
            const shouldAdd =
              force === undefined ? !set.has(c) : Boolean(force);
            if (shouldAdd) set.add(c);
            else set.delete(c);
            this.attrs.set("class", [...set].join(" "));
            return shouldAdd;
          },
          contains: (c) => this.classList._set().has(c),
        };
      }
      get id() {
        return this.attrs.get("id") || "";
      }
      set id(v) {
        this.attrs.set("id", String(v));
      }
      get className() {
        return this.attrs.get("class") || "";
      }
      set className(v) {
        this.attrs.set("class", String(v));
      }
      get textContent() {
        return (
          this._text + this.children.map((c) => c.textContent || "").join("")
        );
      }
      set textContent(v) {
        this._text = String(v);
        this.children = [];
      }
      setAttribute(k, v) {
        this.attrs.set(k, String(v));
      }
      getAttribute(k) {
        return this.attrs.has(k) ? this.attrs.get(k) : null;
      }
      appendChild(child) {
        if (child && typeof child === "object") {
          child.parentNode = this;
          this.children.push(child);
        }
        return child;
      }
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      }
      click() {
        const event = { target: this, preventDefault: () => {} };
        for (const fn of this.listeners.get("click") || []) fn(event);
      }
      dispatch(type, event = {}) {
        const e = { target: this, preventDefault: () => {}, ...event };
        for (const fn of this.listeners.get(type) || []) fn(e);
      }
      querySelectorAll(selector) {
        const out = [];
        const walk = (n) => {
          for (const ch of n.children || []) {
            if (ch.tagName && matchSimple(ch, selector)) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      }
    }

    const bootPortal = (initialLocal = {}) => {
      const root = new FakeEl("html");
      const ids = [
        "sidebar-groups",
        "endpoints-root",
        "checklist-items",
        "checklist-count",
        "errors-rates-body",
        "guide-tab-body",
        "stat-endpoints",
        "metric-ops",
        "search-input",
        "auth-filter",
        "sidebar-expand-all",
        "sidebar-collapse-all",
        "expand-all-btn",
        "collapse-all-btn",
        "reset-filters-btn",
        "no-results",
        "base-url-input",
        "jwt-input",
        "csrf-input",
        "jwt-badge",
        "csrf-badge",
        "jwt-hint",
        "saved-ids-bar",
        "saved-ids-list",
        "status-dot",
        "status-label",
        "toast",
      ];
      const byId = new Map();
      for (const id of ids) {
        const node = new FakeEl(id === "search-input" ? "input" : "div");
        node.id = id;
        byId.set(id, node);
        root.appendChild(node);
      }

      const findById = (node, id) => {
        if (node.id === id) return node;
        for (const ch of node.children || []) {
          if (ch.tagName) {
            const hit = findById(ch, id);
            if (hit) return hit;
          }
        }
        return null;
      };

      const doc = {
        documentElement: root,
        activeElement: null,
        createElement: (tag) => new FakeEl(tag),
        createElementNS: (_ns, tag) => new FakeEl(tag),
        createTextNode: (text) => ({ textContent: String(text), children: [] }),
        getElementById: (id) => findById(root, id),
        querySelectorAll: (sel) => root.querySelectorAll(sel),
        addEventListener: () => {},
      };

      const localStorage = makeStorage(initialLocal);
      const sessionStorage = makeStorage();
      const win = {
        location: { origin: "http://localhost:4444", hash: "" },
        matchMedia: () => ({ matches: false }),
        addEventListener: () => {},
      };
      const sandbox = {
        window: win,
        document: doc,
        localStorage,
        sessionStorage,
        navigator: { clipboard: { writeText: async () => {} } },
        performance: { now: () => 0 },
        URL,
        URLSearchParams,
        FormData: class {},
        fetch: async () => ({
          ok: true,
          status: 200,
          statusText: "OK",
          headers: { get: () => null, forEach: () => {} },
          json: async () => ({ status: "ready", db: "connected" }),
          text: async () => "{}",
        }),
        setTimeout: () => 1,
        clearTimeout: () => {},
        atob: (s) => Buffer.from(s, "base64").toString("utf8"),
      };
      vm.runInNewContext(
        fs.readFileSync(
          path.join(__dirname, "..", "..", "src", "web", "home", "api-spec.js"),
          "utf8",
        ),
        sandbox,
      );
      vm.runInNewContext(
        fs.readFileSync(
          path.join(__dirname, "..", "..", "src", "web", "home", "app.js"),
          "utf8",
        ),
        sandbox,
      );
      return { doc, localStorage };
    };

    const { doc, localStorage } = bootPortal();

    // 1. Default open/closed state: system & auth open; bootcamps, courses, reviews, users closed
    const getGroup = (id) => ({
      btn: doc.querySelectorAll(`[data-group-toggle="${id}"]`)[0],
      sub: doc.getElementById(`nav-sub-${id}`),
      wrap: doc.querySelectorAll(`[data-sidebar-group="${id}"]`)[0],
    });

    expect(getGroup("system").btn.getAttribute("aria-expanded")).toBe("true");
    expect(getGroup("system").sub.hidden).toBe(false);
    expect(getGroup("auth").btn.getAttribute("aria-expanded")).toBe("true");
    expect(getGroup("auth").sub.hidden).toBe(false);
    for (const closed of ["bootcamps", "courses", "reviews", "users"]) {
      expect(getGroup(closed).btn.getAttribute("aria-expanded")).toBe("false");
      expect(getGroup(closed).sub.hidden).toBe(true);
    }

    // 2. Toggle bootcamps open, then closed, verifying persistence
    getGroup("bootcamps").btn.click();
    expect(getGroup("bootcamps").btn.getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(getGroup("bootcamps").btn.classList.contains("open")).toBe(true);
    expect(getGroup("bootcamps").sub.hidden).toBe(false);
    expect(
      JSON.parse(localStorage.getItem("devcamper_docs_sidebar_open")).bootcamps,
    ).toBe(true);

    // Reload preserves state
    const reloaded = bootPortal({
      devcamper_docs_sidebar_open: localStorage.getItem(
        "devcamper_docs_sidebar_open",
      ),
    });
    expect(
      reloaded.doc
        .querySelectorAll('[data-group-toggle="bootcamps"]')[0]
        .getAttribute("aria-expanded"),
    ).toBe("true");

    getGroup("bootcamps").btn.click();
    expect(getGroup("bootcamps").btn.getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(getGroup("bootcamps").sub.hidden).toBe(true);

    // 3. Expand all / Collapse all buttons
    doc.getElementById("sidebar-expand-all").click();
    for (const id of [
      "system",
      "auth",
      "bootcamps",
      "courses",
      "reviews",
      "users",
    ]) {
      expect(getGroup(id).sub.hidden).toBe(false);
    }
    doc.getElementById("sidebar-collapse-all").click();
    for (const id of [
      "system",
      "auth",
      "bootcamps",
      "courses",
      "reviews",
      "users",
    ]) {
      expect(getGroup(id).sub.hidden).toBe(true);
    }

    // 4. Search auto-expands matching category temporarily and restores saved state on clear
    const search = doc.getElementById("search-input");
    search.value = "photo";
    search.dispatch("input");
    expect(getGroup("bootcamps").wrap.hidden).toBe(false);
    expect(getGroup("bootcamps").sub.hidden).toBe(false);
    expect(getGroup("users").wrap.hidden).toBe(true);

    search.value = "";
    search.dispatch("input");
    expect(getGroup("bootcamps").sub.hidden).toBe(true);
    expect(getGroup("users").wrap.hidden).toBe(false);

    // 5. Checklist Jump link opens both sidebar category and endpoint card
    const jumpToBcCreate = doc
      .getElementById("checklist-items")
      .querySelectorAll('a[href="#ep-bc-create"]')[0];
    jumpToBcCreate.click();
    expect(getGroup("bootcamps").sub.hidden).toBe(false);
    expect(doc.getElementById("ep-bc-create").classList.contains("open")).toBe(
      true,
    );

    // 6. Responses table is hidden by default inside endpoint cards and toggles on click
    const respToggle = doc.querySelectorAll(
      '[data-resp-toggle="bc-create"]',
    )[0];
    const respPanel = doc.getElementById("resp-details-bc-create");
    expect(respToggle.getAttribute("aria-expanded")).toBe("false");
    expect(respPanel.hidden).toBe(true);
    expect(respToggle.textContent).toContain("Show details");

    respToggle.click();
    expect(respToggle.getAttribute("aria-expanded")).toBe("true");
    expect(respToggle.classList.contains("open")).toBe(true);
    expect(respPanel.hidden).toBe(false);
    expect(respToggle.textContent).toContain("Hide details");

    respToggle.click();
    expect(respToggle.getAttribute("aria-expanded")).toBe("false");
    expect(respPanel.hidden).toBe(true);
    expect(respToggle.textContent).toContain("Show details");
  });
});
