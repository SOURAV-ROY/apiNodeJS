const { EventEmitter } = require("events");
const request = require("supertest");
const { SignJWT } = require("jose");
const bcrypt = require("bcryptjs");
const { mockCjs, resetCjsConsumers } = require("../helpers/cjsMock");

mockCjs(__filename, "../../src/infrastructure/db", () =>
  vi.fn().mockResolvedValue(true),
);

describe("Production Optimization Suite", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      JWT_SECRET: "test-jwt-secret-key-at-least-32-bytes-long",
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("GET /ready returns 503 when MongoDB is disconnected while /health returns 200", async () => {
    const app = require("../../index");
    const health = await request(app).get("/health");
    const ready = await request(app).get("/ready");

    expect(health.status).toBe(200);
    expect(ready.status).toBe(503);
    expect(ready.body).toEqual({
      success: false,
      status: "not_ready",
      db: "disconnected",
    });
  });

  it("pickAllowedFields returns only defined whitelisted properties", () => {
    const { pickAllowedFields } = require("../../src/shared/utils");
    expect(pickAllowedFields(null, ["a"])).toEqual({});
    expect(
      pickAllowedFields({ a: 1, b: undefined, c: "secret" }, ["a", "b"]),
    ).toEqual({ a: 1 });
  });

  it("createBootcamp alias matches creteBootcamp and publisherLock is set only for non-admins", async () => {
    const {
      createBootcamp,
      creteBootcamp,
    } = require("../../src/modules/bootcamps/bootcamp.controller");
    const { Bootcamp } = require("../../src/modules/models");

    expect(createBootcamp).toBe(creteBootcamp);

    const findOneSpy = vi.spyOn(Bootcamp, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(null),
      }),
    });
    const createSpy = vi
      .spyOn(Bootcamp, "create")
      .mockResolvedValue({ _id: "b1" });

    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();

    await createBootcamp(
      { user: { id: "admin1", role: "admin" }, body: { name: "Admin Camp" } },
      res,
      next,
    );
    expect(createSpy.mock.calls[0][0].publisherLock).toBeUndefined();

    await createBootcamp(
      { user: { id: "pub1", role: "publisher" }, body: { name: "Pub Camp" } },
      res,
      next,
    );
    expect(createSpy.mock.calls[1][0].publisherLock).toBe("pub1");

    findOneSpy.mockRestore();
    createSpy.mockRestore();
  });

  it("protect rejects tokens revoked via tokenVersion bump and allows current version", async () => {
    resetCjsConsumers();
    const { protect } = require("../../src/shared/middleware/auth");
    const { User } = require("../../src/modules/models");
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);

    const staleToken = await new SignJWT({ id: "u1", tv: 0 })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    const currentToken = await new SignJWT({ id: "u1", tv: 2 })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    const legacyToken = await new SignJWT({ id: "u1" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    const findSpy = vi.spyOn(User, "findById").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: { toString: () => "u1" },
          role: "user",
          tokenVersion: 2,
        }),
      }),
    });

    const nextStale = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${staleToken}` }, cookies: {} },
      {},
      nextStale,
    );
    expect(nextStale.mock.calls[0][0].statusCode).toBe(401);

    const nextLegacy = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${legacyToken}` }, cookies: {} },
      {},
      nextLegacy,
    );
    expect(nextLegacy.mock.calls[0][0].statusCode).toBe(401);

    const nextOk = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${currentToken}` }, cookies: {} },
      {},
      nextOk,
    );
    expect(nextOk).toHaveBeenCalledWith();

    findSpy.mockRestore();
  });

  it("login runs dummy bcrypt comparison when user is absent and returns unified error casing", async () => {
    const { login } = require("../../src/modules/auth/auth.controller");
    const { User } = require("../../src/modules/models");
    const findOneSpy = vi.spyOn(User, "findOne").mockReturnValue({
      select: vi.fn().mockResolvedValue(null),
    });
    const compareSpy = vi.spyOn(bcrypt, "compare").mockResolvedValue(false);
    const next = vi.fn();

    await login(
      { body: { email: "MISSING@Example.COM ", password: "Password123!" } },
      {},
      next,
    );

    expect(findOneSpy).toHaveBeenCalledWith({ email: "missing@example.com" });
    expect(compareSpy).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0].statusCode).toBe(401);
    expect(next.mock.calls[0][0].message).toBe("Invalid credentials");

    findOneSpy.mockRestore();
    compareSpy.mockRestore();
  });

  it("updateCourse recalculates averageCost when tuition changes and skips when unchanged", async () => {
    const {
      updateCourse,
    } = require("../../src/modules/courses/course.controller");
    const { Course } = require("../../src/modules/models");

    const findByIdSpy = vi.spyOn(Course, "findById").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({ _id: "c1", user: "u1" }),
      }),
    });
    const updateSpy = vi
      .spyOn(Course, "findByIdAndUpdate")
      .mockResolvedValue({ _id: "c1", bootcamp: "b1", tuition: 9000 });
    const avgSpy = vi.spyOn(Course, "getAverageCost").mockResolvedValue();

    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await updateCourse(
      {
        params: { id: "c1" },
        user: { id: "u1", role: "publisher" },
        body: { title: "Only Title" },
      },
      res,
      vi.fn(),
    );
    expect(avgSpy).not.toHaveBeenCalled();

    await updateCourse(
      {
        params: { id: "c1" },
        user: { id: "u1", role: "publisher" },
        body: { tuition: 9000 },
      },
      res,
      vi.fn(),
    );
    expect(avgSpy).toHaveBeenCalledWith("b1");

    findByIdSpy.mockRestore();
    updateSpy.mockRestore();
    avgSpy.mockRestore();
  });

  it("updateReview recalculates averageRating when rating changes", async () => {
    const {
      updateReview,
    } = require("../../src/modules/reviews/review.controller");
    const { Review } = require("../../src/modules/models");

    const findByIdSpy = vi.spyOn(Review, "findById").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({ _id: "r1", user: "u1" }),
      }),
    });
    const updateSpy = vi
      .spyOn(Review, "findByIdAndUpdate")
      .mockResolvedValue({ _id: "r1", bootcamp: "b1", rating: 9 });
    const avgSpy = vi.spyOn(Review, "getAverageRating").mockResolvedValue();

    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await updateReview(
      {
        params: { id: "r1" },
        user: { id: "u1", role: "user" },
        body: { rating: 9 },
      },
      res,
      vi.fn(),
    );
    expect(avgSpy).toHaveBeenCalledWith("b1");

    findByIdSpy.mockRestore();
    updateSpy.mockRestore();
    avgSpy.mockRestore();
  });

  it("bootcampPhotoUpload rejects spoofed image magic bytes", async () => {
    const {
      bootcampPhotoUpload,
    } = require("../../src/modules/bootcamps/bootcamp.controller");
    const { Bootcamp } = require("../../src/modules/models");

    const findSpy = vi.spyOn(Bootcamp, "findById").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e001",
          user: { toString: () => "u1" },
        }),
      }),
    });

    const next = vi.fn();
    await bootcampPhotoUpload(
      {
        params: { id: "60d5ec49f1b2c80015f8e001" },
        user: { id: "u1", role: "publisher", name: "Pub" },
        files: {
          file: {
            name: "evil.png",
            mimetype: "image/png",
            size: 32,
            data: Buffer.from("<script>alert(1)</script>"),
            mv: vi.fn(),
          },
        },
      },
      { status: vi.fn().mockReturnThis(), json: vi.fn() },
      next,
    );

    expect(next.mock.calls[0][0].statusCode).toBe(400);
    expect(next.mock.calls[0][0].message).toMatch(/not a valid image/i);
    findSpy.mockRestore();
  });

  it("requestLogger sets X-Request-Id header and redacts x-api-key and set-cookie", () => {
    process.env.NODE_ENV = "production";
    const requestLogger = require("../../src/shared/middleware/requestLogger");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const res = new EventEmitter();
    res.statusCode = 200;
    res.setHeader = vi.fn();

    requestLogger(
      {
        method: "GET",
        originalUrl: "/api/v1/bootcamps",
        headers: { "x-api-key": "secret-key", "set-cookie": "sid=xyz" },
        params: {},
        query: {},
        body: {},
        get: () => "vitest",
      },
      res,
      () => {},
    );
    res.emit("finish");

    expect(res.setHeader).toHaveBeenCalledWith(
      "X-Request-Id",
      expect.any(String),
    );
    const parsed = JSON.parse(logSpy.mock.calls[0][0]);
    expect(parsed.headers["x-api-key"]).toBe("[REDACTED]");
    expect(parsed.headers["set-cookie"]).toBe("[REDACTED]");
    logSpy.mockRestore();
  });

  it("advancedResults uses estimatedDocumentCount for empty filters and enforces allowedSortFields", async () => {
    const advancedResults = require("../../src/shared/middleware/advancedResults");
    const sortSpy = vi.fn().mockReturnThis();
    const mockModel = {
      find: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      sort: sortSpy,
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      populate: vi.fn().mockReturnThis(),
      lean: vi.fn().mockReturnThis(),
      estimatedDocumentCount: vi.fn().mockResolvedValue(42),
      countDocuments: vi.fn().mockResolvedValue(1),
      then: (resolve) => resolve([]),
    };

    const res = {};
    await advancedResults(mockModel, null, {
      allowedSortFields: ["name", "createdAt"],
    })({ query: { sort: "-password,name" } }, res, vi.fn());

    expect(mockModel.estimatedDocumentCount).toHaveBeenCalledTimes(1);
    expect(mockModel.countDocuments).not.toHaveBeenCalled();
    expect(sortSpy).toHaveBeenCalledWith("name");
    expect(res.advancedResults.total).toBe(42);
  });

  it("resetTokenParamsSchema accepts 40-hex tokens and rejects malformed values", () => {
    const {
      resetTokenParamsSchema,
    } = require("../../src/modules/auth/auth.validator");
    expect(
      resetTokenParamsSchema.safeParse({ resettoken: "a".repeat(40) }).success,
    ).toBe(true);
    expect(
      resetTokenParamsSchema.safeParse({ resettoken: "short" }).success,
    ).toBe(false);
  });
});
