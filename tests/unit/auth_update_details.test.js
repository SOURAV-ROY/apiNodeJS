const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  User: {
    findByIdAndUpdate: vi.fn(),
  },
}));

const { updateDetails } = require("../../src/modules/auth/auth.controller");
const { User } = require("../../src/modules/models");

describe("Auth Controller - updateDetails Security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should only pass defined permitted fields (name and email) to findByIdAndUpdate", async () => {
    User.findByIdAndUpdate.mockResolvedValue({
      _id: "user123",
      name: "Existing Name",
      email: "newemail@example.com",
    });

    const req = {
      user: { id: "user123" },
      body: {
        email: "newemail@example.com",
        role: "admin", // Attempted privilege escalation / mass assignment
        password: "newpassword123", // Attempted unauthorized password override
      },
    };

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await updateDetails(req, res, next);

    expect(User.findByIdAndUpdate).toHaveBeenCalledWith(
      "user123",
      { email: "newemail@example.com" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should not include undefined properties when updating only name", async () => {
    User.findByIdAndUpdate.mockResolvedValue({
      _id: "user123",
      name: "New Name",
      email: "existing@example.com",
    });

    const req = {
      user: { id: "user123" },
      body: {
        name: "New Name",
      },
    };

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await updateDetails(req, res, next);

    expect(User.findByIdAndUpdate).toHaveBeenCalledWith(
      "user123",
      { name: "New Name" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should return 404 ErrorResponse when user is not found during updateDetails", async () => {
    User.findByIdAndUpdate.mockResolvedValue(null);

    const req = {
      user: { id: "user123" },
      body: { name: "New Name" },
    };
    const res = {};
    const next = vi.fn();

    await updateDetails(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const errorPassed = next.mock.calls[0][0];
    expect(errorPassed.statusCode).toBe(404);
  });
});
