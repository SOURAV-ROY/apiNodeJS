const jose = require("jose");
const User = require("../../src/modules/users/user.model");

const jwtVerifySpy = vi.spyOn(jose, "jwtVerify");
const { protect } = require("../../src/shared/middleware/auth");

describe("Protect Middleware Optimization", () => {
  const originalSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = "test-jwt-secret-32-characters-long!";
  });

  afterEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = originalSecret;
  });

  it("should chain .lean() when querying user and set req.user.id property", async () => {
    const mockUser = {
      _id: "507f1f77bcf86cd799439011",
      name: "John Doe",
      email: "john@example.com",
      role: "user",
    };

    jwtVerifySpy.mockResolvedValue({
      payload: { id: "507f1f77bcf86cd799439011" },
    });

    const mockLean = vi.fn().mockResolvedValue(mockUser);
    vi.spyOn(User, "findById").mockReturnValue({ lean: mockLean });

    const req = {
      headers: { authorization: "Bearer validtoken" },
      cookies: {},
    };
    const res = {};
    const next = vi.fn();

    await protect(req, res, next);

    expect(User.findById).toHaveBeenCalledWith("507f1f77bcf86cd799439011");
    expect(mockLean).toHaveBeenCalled();
    expect(req.user).toEqual({
      ...mockUser,
      id: "507f1f77bcf86cd799439011",
    });
    expect(next).toHaveBeenCalledWith();
  });
});
