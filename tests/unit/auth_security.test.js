const jose = require("jose");
const User = require("../../src/modules/users/user.model");
const jwtVerifySpy = vi.spyOn(jose, "jwtVerify");
const { protect } = require("../../src/shared/middleware/auth");

describe("Protect Middleware - Security Checks", () => {
  let req;
  let res;
  let next;

  beforeEach(() => {
    req = {
      headers: {},
      cookies: {},
    };
    res = {};
    next = vi.fn();
    vi.clearAllMocks();
    process.env.JWT_SECRET = "testsecret";
  });

  test("should return 401 when no token is present in headers or cookies", async () => {
    await protect(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toBe("Not Authorized to access this route");
  });

  test("should return 401 when token verification fails (invalid token)", async () => {
    req.headers.authorization = "Bearer invalidtoken";
    jwtVerifySpy.mockRejectedValue(new Error("jwt malformed"));

    await protect(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toBe("Not Authorized to access this route");
  });

  test("should return 401 when user in decoded JWT payload is not found in database (session orphaning / deleted user)", async () => {
    req.headers.authorization = "Bearer validtoken";
    jwtVerifySpy.mockResolvedValue({ payload: { id: "user123" } });
    vi.spyOn(User, "findById").mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    });

    await protect(req, res, next);

    expect(User.findById).toHaveBeenCalledWith("user123");
    expect(next).toHaveBeenCalledTimes(1);
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toBe("Not Authorized to access this route");
  });

  test("should call next with no error when token is valid and user exists in database", async () => {
    req.headers.authorization = "Bearer validtoken";
    const mockUser = {
      _id: { toString: () => "user123" },
      role: "user",
    };
    jwtVerifySpy.mockResolvedValue({ payload: { id: "user123" } });
    vi.spyOn(User, "findById").mockReturnValue({
      lean: vi.fn().mockResolvedValue(mockUser),
    });

    await protect(req, res, next);

    expect(req.user.id).toBe("user123");
    expect(next).toHaveBeenCalledWith();
  });
});

const { updatePassword } = require("../../src/modules/auth/auth.controller");

describe("updatePassword - Security Checks", () => {
  let req;
  let res;
  let next;

  beforeEach(() => {
    req = {
      user: { id: "nonexistent_user_123" },
      body: {
        currentPassword: "Password123!",
        newPassword: "NewPassword123!",
      },
    };
    res = {};
    next = vi.fn();
    vi.clearAllMocks();
  });

  test("should return 404 ErrorResponse when user is not found in database", async () => {
    const mockQuery = {
      select: vi.fn().mockResolvedValue(null),
    };
    vi.spyOn(User, "findById").mockReturnValue(mockQuery);

    await updatePassword(req, res, next);

    expect(User.findById).toHaveBeenCalledWith("nonexistent_user_123");
    expect(mockQuery.select).toHaveBeenCalledWith("+password");
    expect(next).toHaveBeenCalledTimes(1);
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.message).toBe(
      "User not found with id of nonexistent_user_123",
    );
  });
});
