const { mockCjs } = require("./helpers/cjsMock");
mockCjs(__filename, "../models", () => ({
  User: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

const { getMe, updateDetails } = require("../controllers/authController");
const { User } = require("../models");
const ErrorResponse = require("../utils/ErrorResponse");

describe("authController - Missing User Security Checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getMe", () => {
    it("should return a 404 ErrorResponse when user is not found in getMe", async () => {
      const mockQuery = {
        lean: vi.fn().mockResolvedValue(null),
      };
      User.findById.mockReturnValue(mockQuery);

      const req = { user: { id: "missinguser123" } };
      const res = {};
      const next = vi.fn();

      await getMe(req, res, next);

      expect(User.findById).toHaveBeenCalledWith("missinguser123");
      expect(mockQuery.lean).toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.any(ErrorResponse));

      const err = next.mock.calls[0][0];
      expect(err.statusCode).toBe(404);
      expect(err.message).toBe("User not found with id of missinguser123");
    });
  });

  describe("updateDetails", () => {
    it("should return a 404 ErrorResponse when user is not found in updateDetails", async () => {
      User.findByIdAndUpdate.mockResolvedValue(null);

      const req = {
        user: { id: "missinguser123" },
        body: { name: "New Name" },
      };
      const res = {};
      const next = vi.fn();

      await updateDetails(req, res, next);

      expect(User.findByIdAndUpdate).toHaveBeenCalledWith(
        "missinguser123",
        { name: "New Name" },
        { returnDocument: "after", runValidators: true },
      );
      expect(next).toHaveBeenCalledWith(expect.any(ErrorResponse));

      const err = next.mock.calls[0][0];
      expect(err.statusCode).toBe(404);
      expect(err.message).toBe("User not found with id of missinguser123");
    });
  });
});
