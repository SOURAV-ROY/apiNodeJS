const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => {
  const mockSelect = vi.fn();
  const mockLean = vi.fn();
  const mockFindOne = vi.fn(() => ({
    select: mockSelect,
  }));
  mockSelect.mockReturnValue({ lean: mockLean });
  mockLean.mockResolvedValue(null);

  return {
    Bootcamp: {
      findOne: mockFindOne,
      create: vi.fn().mockResolvedValue({ _id: "bootcamp123" }),
    },
  };
});

const { Bootcamp } = require("../../src/modules/models");
const {
  creteBootcamp,
} = require("../../src/modules/bootcamps/bootcamp.controller");

describe("creteBootcamp published check optimization", () => {
  it("should select only _id and chain .lean() on Bootcamp.findOne", async () => {
    const req = {
      user: { id: "user123", role: "publisher" },
      body: { name: "Test Bootcamp" },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await creteBootcamp(req, res, next);

    expect(Bootcamp.findOne).toHaveBeenCalledWith({ user: "user123" });
    const selectQuery = Bootcamp.findOne.mock.results[0].value;
    expect(selectQuery.select).toHaveBeenCalledWith("_id");
    const leanQuery = selectQuery.select.mock.results[0].value;
    expect(leanQuery.lean).toHaveBeenCalled();
  });
});
