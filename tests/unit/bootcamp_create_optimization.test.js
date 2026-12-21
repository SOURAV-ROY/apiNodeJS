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

describe("Bootcamp Controller - Optimization", () => {
  it("should chain .select('_id').lean() when checking for published bootcamp in creteBootcamp", async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(null),
    };
    Bootcamp.findOne.mockReturnValue(mockQuery);
    Bootcamp.create.mockResolvedValue({
      _id: "bootcamp123",
      name: "New Bootcamp",
    });

    const req = {
      user: { id: "user123", role: "publisher" },
      body: { name: "New Bootcamp", address: "123 Main St" },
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

    expect(Bootcamp.findOne).toHaveBeenCalledWith({ user: "user123" });
    expect(mockQuery.select).toHaveBeenCalledWith("_id");
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(Bootcamp.create).toHaveBeenCalledWith({
      name: "New Bootcamp",
      address: "123 Main St",
      user: "user123",
      publisherLock: "user123",
    });
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
