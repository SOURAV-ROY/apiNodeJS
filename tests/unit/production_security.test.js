const { mockCjs, resetCjsConsumers } = require("../helpers/cjsMock");
const EventEmitter = require("events");
const request = require("supertest");
const express = require("express");
const requestLogger = require("../../src/shared/middleware/requestLogger");
const errorHandler = require("../../src/shared/middleware/error");
const advancedResults = require("../../src/shared/middleware/advancedResults");

mockCjs(__filename, "../../src/infrastructure/db", () =>
  vi.fn().mockResolvedValue(true),
);

describe("Production Security & Middleware Hardening", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe("Health endpoint & JSON 404 handler", () => {
    const app = require("../../index");

    it("GET /health returns 200 with status ok and db state without leaking secrets", async () => {
      const res = await request(app).get("/health");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(
        expect.objectContaining({
          success: true,
          status: "ok",
          db: expect.any(String),
        }),
      );
      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toMatch(/JWT_SECRET|SESSION_SECRET|MONGO_URI/i);
    });

    it("returns JSON 404 for unmatched routes", async () => {
      const res = await request(app).get("/api/v1/does-not-exist");
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        success: false,
        error: "Route not found",
      });
    });

    it("returns 400 JSON error on malformed JSON body without stack trace", async () => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .set("Content-Type", "application/json")
        .send("{bad json");

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe("Invalid JSON payload");
      expect(res.body.stack).toBeUndefined();
    });
  });

  describe("CORS_ORIGIN allowlist", () => {
    const loadAppWithEnv = (envOverrides) => {
      const mockStore = {
        get: vi.fn((sid, cb) => cb && cb(null, null)),
        set: vi.fn((sid, sess, cb) => cb && cb(null)),
        destroy: vi.fn((sid, cb) => cb && cb(null)),
        touch: vi.fn((sid, sess, cb) => cb && cb(null)),
        on: vi.fn(),
        close: vi.fn(),
      };
      const mockCreate = vi.fn().mockReturnValue(mockStore);
      mockCjs(__filename, "connect-mongo", () => ({
        create: mockCreate,
        MongoStore: { create: mockCreate },
        default: { create: mockCreate },
      }));
      resetCjsConsumers();

      process.env = {
        ...originalEnv,
        NODE_ENV: "production",
        SESSION_SECRET: "production_session_secret_32_characters_long!",
        JWT_SECRET: "production_jwt_secret_32_characters_long!",
        MONGO_URI: "mongodb://127.0.0.1:27017/bnodeapi_test",
        ...envOverrides,
      };
      return require("../../index");
    };

    it("allows configured origin, blocks unlisted origin, and allows no-Origin requests", async () => {
      const app = loadAppWithEnv({
        CORS_ORIGIN: "https://app.example.com, https://admin.example.com",
      });

      const allowed = await request(app)
        .get("/health")
        .set("Origin", "https://app.example.com");
      expect(allowed.status).toBe(200);
      expect(allowed.headers["access-control-allow-origin"]).toBe(
        "https://app.example.com",
      );
      expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

      const blocked = await request(app)
        .get("/health")
        .set("Origin", "https://evil.example.com");
      expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();

      const noOrigin = await request(app).get("/health");
      expect(noOrigin.status).toBe(200);
    });

    it("denies cross-origin browser requests in production when CORS_ORIGIN is unset", async () => {
      const app = loadAppWithEnv({ CORS_ORIGIN: "" });

      const crossOrigin = await request(app)
        .get("/health")
        .set("Origin", "https://random.example.com");
      expect(
        crossOrigin.headers["access-control-allow-origin"],
      ).toBeUndefined();
    });
  });

  describe("express-rate-limit v8 & trust proxy spoofing protection", () => {
    it("emits no ERR_ERL_* or WRN_ERL_* warnings and resists spoofed X-Forwarded-For leftmost IP", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      process.env = { ...originalEnv, NODE_ENV: "test" };
      resetCjsConsumers();
      const app = require("../../index");
      expect(app.get("trust proxy")).toBe(1);

      const agent = request.agent(app);
      const tokenRes = await agent.get("/api/v1/auth/csrf-token");
      const csrfToken = tokenRes.body.csrfToken;

      // With trust proxy: 1, Express uses the rightmost proxy-appended IP (203.0.113.10),
      // so rotating the leftmost spoofed IP must not bypass the 5-request forgotpassword limit.
      for (let i = 0; i < 5; i++) {
        await agent
          .post("/api/v1/auth/forgotpassword")
          .set("x-csrf-token", csrfToken)
          .set("X-Forwarded-For", `10.0.0.${i + 1}, 203.0.113.10`)
          .send({ email: "invalid-email-to-avoid-db" });
      }

      const sixth = await agent
        .post("/api/v1/auth/forgotpassword")
        .set("x-csrf-token", csrfToken)
        .set("X-Forwarded-For", "10.0.0.99, 203.0.113.10")
        .send({ email: "invalid-email-to-avoid-db" });

      expect(sixth.status).toBe(429);

      const combinedLogs = [...errorSpy.mock.calls, ...warnSpy.mock.calls]
        .flat()
        .map(String)
        .join("\n");
      expect(combinedLogs).not.toMatch(/ERR_ERL_|WRN_ERL_/);

      errorSpy.mockRestore();
      warnSpy.mockRestore();
    });
  });

  describe("requestLogger", () => {
    it("emits a single JSON line when finish and close both fire, and redacts sensitive fields", () => {
      process.env.NODE_ENV = "production";
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      const req = {
        method: "POST",
        originalUrl: "/api/v1/auth/login?token=query-secret",
        ip: "127.0.0.1",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer super-secret-jwt",
          cookie: "connect.sid=secret-cookie",
          "x-csrf-token": "secret-csrf",
        },
        params: {},
        query: { token: "query-secret" },
        body: {
          email: "alice@example.com",
          password: "SuperSecretPassword!",
          token: "body-token",
        },
        get: (name) =>
          name.toLowerCase() === "user-agent" ? "jest-agent/1.0" : undefined,
      };
      const res = new EventEmitter();
      res.statusCode = 200;
      const next = vi.fn();

      requestLogger(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);

      res.emit("finish");
      res.emit("close");

      expect(logSpy).toHaveBeenCalledTimes(1);
      const entry = JSON.parse(logSpy.mock.calls[0][0]);
      expect(entry.method).toBe("POST");
      expect(entry.statusCode).toBe(200);
      expect(entry.body.password).toBe("[REDACTED]");
      expect(entry.body.token).toBe("[REDACTED]");
      expect(entry.body.email).toBe("alice@example.com");
      expect(entry.query.token).toBe("[REDACTED]");
      expect(entry.headers.authorization).toBe("[REDACTED]");
      expect(entry.headers.cookie).toBe("[REDACTED]");
      expect(entry.headers["x-csrf-token"]).toBe("[REDACTED]");

      logSpy.mockRestore();
    });
  });

  describe("errorHandler", () => {
    const invokeError = (err) => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const req = {
        originalUrl: "/api/v1/test",
        method: "POST",
        ip: "127.0.0.1",
      };
      const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      };
      errorHandler(err, req, res, vi.fn());
      errorSpy.mockRestore();
      return {
        status: res.status.mock.calls[0][0],
        body: res.json.mock.calls[0][0],
      };
    };

    it("maps CastError to 404 without stack", () => {
      const { status, body } = invokeError({
        name: "CastError",
        message: "Cast failed",
        stack: "secret stack",
      });
      expect(status).toBe(404);
      expect(body).toEqual({ success: false, error: "Resource Not Found" });
      expect(body.stack).toBeUndefined();
    });

    it("maps duplicate key 11000 to 400", () => {
      const { status, body } = invokeError({
        code: 11000,
        message: "E11000 duplicate key",
      });
      expect(status).toBe(400);
      expect(body).toEqual({
        success: false,
        error: "Duplicate field value entered",
      });
    });

    it("maps Mongoose ValidationError to 400", () => {
      const { status, body } = invokeError({
        name: "ValidationError",
        errors: {
          name: { message: "Name is required" },
          email: { message: "Email is invalid" },
        },
        message: "Validation failed",
      });
      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error).toContain("Name is required");
      expect(body.error).toContain("Email is invalid");
    });

    it("maps JSON SyntaxError to 400", () => {
      const syntaxErr = new SyntaxError("Unexpected token");
      syntaxErr.status = 400;
      syntaxErr.body = "{bad";
      const { status, body } = invokeError(syntaxErr);
      expect(status).toBe(400);
      expect(body).toEqual({ success: false, error: "Invalid JSON payload" });
    });

    it("maps 413 payload too large error to 413", () => {
      const { status, body } = invokeError({
        status: 413,
        type: "entity.too.large",
        message: "request entity too large",
        stack: "internal stack",
      });
      expect(status).toBe(413);
      expect(body).toEqual({ success: false, error: "Payload too large" });
      expect(body.stack).toBeUndefined();
    });

    it("returns 413 from express-fileupload when upload exceeds MAX_FILE_UPLOAD", async () => {
      const app = express();
      const fileUpload = require("express-fileupload");
      app.use(
        fileUpload({
          limits: { fileSize: 10 },
          abortOnLimit: true,
          useTempFiles: false,
          limitHandler: (req, res) => {
            res.status(413).json({
              success: false,
              error: "Please upload an image less than 10 bytes",
            });
          },
        }),
      );
      app.post("/upload", (req, res) =>
        res.status(200).json({ success: true }),
      );

      const res = await request(app)
        .post("/upload")
        .attach("file", Buffer.alloc(64, "a"), "big.png");

      expect(res.status).toBe(413);
      expect(res.body.success).toBe(false);
    });
  });

  describe("advancedResults hardening", () => {
    const createMockModel = (total = 12, results = [{ _id: "1" }]) => {
      const model = {
        find: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        populate: vi.fn().mockReturnThis(),
        lean: vi.fn().mockReturnThis(),
        countDocuments: vi.fn().mockResolvedValue(total),
      };
      model.then = (resolve) => resolve(results);
      return model;
    };

    it("does NOT rewrite operator words inside string values while converting nested operator keys", async () => {
      const model = createMockModel();
      const req = {
        query: {
          description: "find a great in depth course",
          title: "gt lt gte lte in",
          tuition: { lte: "10000" },
        },
      };
      const res = {};
      const next = vi.fn();

      await advancedResults(model)(req, res, next);

      expect(model.find).toHaveBeenCalledWith({
        description: "find a great in depth course",
        title: "gt lt gte lte in",
        tuition: { $lte: "10000" },
      });
      expect(next).toHaveBeenCalled();
    });

    it("blocks +password and select:false fields from projection", async () => {
      const model = createMockModel();
      const req = {
        query: {
          select:
            "name,+password,password,resetPasswordToken,+resetPasswordExpire",
        },
      };
      const res = {};
      await advancedResults(model)(req, res, vi.fn());
      expect(model.select).toHaveBeenCalledWith("name");

      const modelOnlyBlocked = createMockModel();
      await advancedResults(modelOnlyBlocked)(
        { query: { select: "+password" } },
        {},
        vi.fn(),
      );
      expect(modelOnlyBlocked.select).not.toHaveBeenCalled();
    });

    it("clamps limit between 1 and 50, handles pagination next/prev, and populates", async () => {
      const model = createMockModel(120, [{ _id: "1" }]);
      const res = {};
      await advancedResults(model, "courses")(
        { query: { page: "2", limit: "999" } },
        res,
        vi.fn(),
      );

      expect(model.skip).toHaveBeenCalledWith(50);
      expect(model.limit).toHaveBeenCalledWith(50);
      expect(model.populate).toHaveBeenCalledWith("courses");
      expect(res.advancedResults.pagination).toEqual({
        next: { page: 3, limit: 50 },
        prev: { page: 1, limit: 50 },
      });
      expect(res.advancedResults.totalPages).toBe(3);

      const lowModel = createMockModel(10, []);
      await advancedResults(lowModel)(
        { query: { page: "-3", limit: "0" } },
        {},
        vi.fn(),
      );
      expect(lowModel.skip).toHaveBeenCalledWith(0);
      expect(lowModel.limit).toHaveBeenCalledWith(5);
    });
  });
});
