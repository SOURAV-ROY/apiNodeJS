const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  User: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

const {
  getMe,
  updateDetails,
} = require("../../src/modules/auth/auth.controller");
const { User } = require("../../src/modules/models");
const ErrorResponse = require("../../src/shared/errors/ErrorResponse");

describe("authController User Existence Checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getMe should pass a 404 ErrorResponse to next when user is not found", async () => {
    User.findById.mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    });

    const req = { user: { id: "nonexistent_user_id" } };
    const res = {};
    const next = vi.fn();

    await getMe(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ErrorResponse));
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.message).toContain("User not found");
  });

  it("updateDetails should pass a 404 ErrorResponse to next when user is not found", async () => {
    User.findByIdAndUpdate.mockResolvedValue(null);

    const req = {
      user: { id: "nonexistent_user_id" },
      body: { name: "Updated Name" },
    };
    const res = {};
    const next = vi.fn();

    await updateDetails(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ErrorResponse));
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.message).toContain("User not found");
  });
});
