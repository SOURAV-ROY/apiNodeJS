const { SignJWT, generateKeyPair, jwtVerify } = require("jose");
const User = require("../../src/modules/users/user.model");
const { protect } = require("../../src/shared/middleware/auth");
const {
  registerSchema,
  loginSchema,
  resetPasswordSchema,
  forgotPasswordSchema,
  updateDetailsSchema,
  updatePasswordSchema,
} = require("../../src/modules/auth/auth.validator");
const {
  bootcampSchema,
} = require("../../src/modules/bootcamps/bootcamp.validator");
const {
  createCourseSchema,
  updateCourseSchema,
} = require("../../src/modules/courses/course.validator");
const {
  createReviewSchema,
  updateReviewSchema,
} = require("../../src/modules/reviews/review.validator");
const {
  createUserSchema,
  updateUserSchema,
} = require("../../src/modules/users/user.validator");
const {
  idSchema,
  querySchema,
  radiusParamsSchema,
} = require("../../src/shared/validators/common.validator");

describe("jose HS256 JWT round-trip & protect middleware", () => {
  const secret = "test-jwt-secret-at-least-32-characters-long!";
  const originalSecret = process.env.JWT_SECRET;
  const originalExpire = process.env.JWT_EXPIRE;

  beforeEach(() => {
    process.env.JWT_SECRET = secret;
    process.env.JWT_EXPIRE = "1h";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(() => {
    process.env.JWT_SECRET = originalSecret;
    process.env.JWT_EXPIRE = originalExpire;
  });

  it("signs with User.getSignedJwtToken() and verifies through protect middleware", async () => {
    const userId = "507f1f77bcf86cd799439011";
    const userDoc = new User({
      _id: userId,
      name: "Alice Doe",
      email: "alice.doe@company.io",
      password: "Password123!",
    });

    const token = await userDoc.getSignedJwtToken();
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(secret),
      { algorithms: ["HS256"] },
    );
    expect(payload.id).toBe(userId);
    expect(payload.name).toBe("Alice Doe");

    vi.spyOn(User, "findById").mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: userId,
        name: "Alice Doe",
        role: "user",
      }),
    });

    const req = { headers: { authorization: `Bearer ${token}` }, cookies: {} };
    const next = vi.fn();
    await protect(req, {}, next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user.id).toBe(userId);
  });

  it("rejects expired tokens with 401", async () => {
    const expiredToken = await new SignJWT({ id: "507f1f77bcf86cd799439011" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(secret));

    const next = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${expiredToken}` }, cookies: {} },
      {},
      next,
    );
    expect(next.mock.calls[0][0].statusCode).toBe(401);
  });

  it("rejects tampered tokens with 401", async () => {
    const valid = await new SignJWT({ id: "507f1f77bcf86cd799439011" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));

    const parts = valid.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ id: "000000000000000000000000" }),
    ).toString("base64url");
    const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    const next = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${tampered}` }, cookies: {} },
      {},
      next,
    );
    expect(next.mock.calls[0][0].statusCode).toBe(401);
  });

  it("rejects alg=none and RS256 tokens with 401", async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: "none", typ: "JWT" }),
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ id: "507f1f77bcf86cd799439011" }),
    ).toString("base64url");
    const noneToken = `${header}.${payload}.`;

    const nextNone = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${noneToken}` }, cookies: {} },
      {},
      nextNone,
    );
    expect(nextNone.mock.calls[0][0].statusCode).toBe(401);

    const { privateKey } = await generateKeyPair("RS256");
    const rsToken = await new SignJWT({ id: "507f1f77bcf86cd799439011" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(privateKey);

    const nextRs = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${rsToken}` }, cookies: {} },
      {},
      nextRs,
    );
    expect(nextRs.mock.calls[0][0].statusCode).toBe(401);
  });

  it("rejects deleted-user orphan JWT with 401", async () => {
    const valid = await new SignJWT({ id: "507f1f77bcf86cd799439099" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));

    vi.spyOn(User, "findById").mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    });

    const next = vi.fn();
    await protect(
      { headers: { authorization: `Bearer ${valid}` }, cookies: {} },
      {},
      next,
    );
    expect(next.mock.calls[0][0].statusCode).toBe(401);
  });
});

describe("Zod v4 Validator Modules", () => {
  const validId = "507f1f77bcf86cd799439011";

  it("validates authValidator schemas and modern email formats", () => {
    expect(
      registerSchema.safeParse({
        name: "Jane Doe",
        email: "first.last+tag@company.io",
        password: "Password123!",
        role: "publisher",
      }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({
        name: "Jane",
        email: "first.last@company.io",
        password: "Password123!",
        role: "admin",
      }).success,
    ).toBe(false);
    expect(
      loginSchema.safeParse({
        email: "user@sub.domain.dev",
        password: "x",
      }).success,
    ).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "bad-email" }).success).toBe(
      false,
    );
    expect(updateDetailsSchema.safeParse({ name: "Updated" }).success).toBe(
      true,
    );
    expect(
      resetPasswordSchema.safeParse({ password: "Password123!" }).success,
    ).toBe(true);
    expect(
      updatePasswordSchema.safeParse({
        currentPassword: "old",
        newPassword: "Password123!",
      }).success,
    ).toBe(true);
  });

  it("validates bootcampValidator URL protocol restriction (rejects javascript:)", () => {
    const base = {
      name: "Devworks",
      description: "Full-stack bootcamp",
      address: "233 Bay State Rd, Boston, MA",
      careers: ["Web Development"],
      email: "admissions@devworks.io",
    };

    expect(
      bootcampSchema.safeParse({ ...base, website: "https://devworks.io" })
        .success,
    ).toBe(true);
    expect(
      bootcampSchema.safeParse({ ...base, website: "http://devworks.io" })
        .success,
    ).toBe(true);
    expect(
      bootcampSchema.safeParse({ ...base, website: "javascript:alert(1)" })
        .success,
    ).toBe(false);
    expect(
      bootcampSchema.safeParse({ ...base, website: "ftp://devworks.io" })
        .success,
    ).toBe(false);
  });

  it("validates courseValidator using plural scholarshipsAvailable", () => {
    const valid = createCourseSchema.safeParse({
      title: "Node.js API",
      description: "Build REST APIs",
      weeks: "8",
      tuition: 5000,
      minimumSkill: "beginner",
      scholarshipsAvailable: true,
      bootcamp: validId,
    });
    expect(valid.success).toBe(true);

    const badType = updateCourseSchema.safeParse({
      scholarshipsAvailable: "yes",
    });
    expect(badType.success).toBe(false);
  });

  it("validates reviewValidator rating 1..10 and ObjectId", () => {
    expect(
      createReviewSchema.safeParse({
        title: "Great",
        text: "Loved it",
        rating: 10,
        bootcamp: validId,
      }).success,
    ).toBe(true);
    expect(updateReviewSchema.safeParse({ rating: 0 }).success).toBe(false);
    expect(updateReviewSchema.safeParse({ rating: 11 }).success).toBe(false);
    expect(
      createReviewSchema.safeParse({
        title: "Bad ID",
        text: "Oops",
        rating: 5,
        bootcamp: "not-an-id",
      }).success,
    ).toBe(false);
  });

  it("validates userValidator roles", () => {
    expect(
      createUserSchema.safeParse({
        name: "Admin",
        email: "admin@company.io",
        password: "secret",
        role: "admin",
      }).success,
    ).toBe(true);
    expect(updateUserSchema.safeParse({ role: "superadmin" }).success).toBe(
      false,
    );
  });

  it("validates commonValidator idSchema, querySchema coercion, and radiusParamsSchema", () => {
    expect(idSchema.safeParse({ id: validId }).success).toBe(true);
    expect(idSchema.safeParse({ id: "12345" }).success).toBe(false);

    const coerced = querySchema.safeParse({
      page: "2",
      limit: "25",
      sort: "name",
    });
    expect(coerced.success).toBe(true);
    expect(coerced.data.page).toBe(2);
    expect(coerced.data.limit).toBe(25);
    expect(querySchema.safeParse({ page: "0" }).success).toBe(false);

    expect(
      radiusParamsSchema.safeParse({ zipcode: "02118", distance: "50" })
        .success,
    ).toBe(true);
    expect(
      radiusParamsSchema.safeParse({ zipcode: "02118", distance: "-5" })
        .success,
    ).toBe(false);
    expect(
      radiusParamsSchema.safeParse({ zipcode: "02118", distance: "99999" })
        .success,
    ).toBe(false);
  });
});
