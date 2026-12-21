const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  User: {
    findById: vi.fn(),
  },
}));

const { getMe } = require("../../src/modules/auth/auth.controller");
const { User } = require("../../src/modules/models");

describe("authController.getMe .lean() optimization", () => {
  it("should chain .lean() when fetching user profile in getMe", async () => {
    const mockUser = {
      _id: "user123",
      name: "John Doe",
      email: "john@example.com",
    };

    const mockLean = vi.fn().mockResolvedValue(mockUser);
    User.findById.mockReturnValue({
      lean: mockLean,
    });

    const req = { user: { id: "user123" } };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await getMe(req, res, next);

    expect(User.findById).toHaveBeenCalledWith("user123");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: mockUser,
    });
  });

  it("should return 404 ErrorResponse when user document is not found", async () => {
    User.findById.mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    });

    const req = { user: { id: "user123" } };
    const res = {};
    const next = vi.fn();

    await getMe(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const errorPassed = next.mock.calls[0][0];
    expect(errorPassed.statusCode).toBe(404);
  });
});
