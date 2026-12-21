const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Bootcamp: {
    findOne: vi.fn(),
    create: vi.fn(),
  },
}));

const {
  creteBootcamp,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { Bootcamp } = require("../../src/modules/models");

describe("Bootcamp Controller - Mass Assignment Security on Creation", () => {
  it("should force req.body.user to req.user.id to prevent ownership spoofing during bootcamp creation", async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(null),
    };
    Bootcamp.findOne.mockReturnValue(mockQuery);

    const authenticatedUserId = "user_123_authenticated";
    const attackerSpoofedUserId = "user_999_attacker";

    Bootcamp.create.mockResolvedValue({
      _id: "bootcamp_1",
      name: "Security Bootcamp",
      user: authenticatedUserId,
    });

    const req = {
      user: { id: authenticatedUserId, role: "publisher" },
      body: {
        name: "Security Bootcamp",
        description: "Learn AppSec",
        user: attackerSpoofedUserId,
      },
    };

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await new Promise((resolve) => {
      res.json.mockImplementation(() => resolve());
      next.mockImplementation((err) => resolve(err));
      creteBootcamp(req, res, next);
    });

    // Implementation whitelists fields into a new object without mutating req.body
    expect(Bootcamp.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user: authenticatedUserId,
      }),
    );
    expect(Bootcamp.create.mock.calls[0][0].user).not.toBe(
      attackerSpoofedUserId,
    );
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
