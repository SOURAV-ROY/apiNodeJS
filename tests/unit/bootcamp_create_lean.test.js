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

describe("creteBootcamp Optimization", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      user: { id: "user123", role: "publisher" },
      body: { name: "Test Bootcamp" },
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
    vi.clearAllMocks();
  });

  it("should chain .select('_id') and .lean() on Bootcamp.findOne", async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(null),
    };
    Bootcamp.findOne.mockReturnValue(mockQuery);
    Bootcamp.create.mockResolvedValue({
      _id: "bootcamp123",
      name: "Test Bootcamp",
    });

    await new Promise((resolve) => {
      res.json.mockImplementation(() => resolve());
      next.mockImplementation((err) => resolve(err));
      creteBootcamp(req, res, next);
    });

    expect(Bootcamp.findOne).toHaveBeenCalledWith({ user: "user123" });
    expect(mockQuery.select).toHaveBeenCalledWith("_id");
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(Bootcamp.create).toHaveBeenCalledWith({
      name: "Test Bootcamp",
      user: "user123",
      publisherLock: "user123",
    });
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
