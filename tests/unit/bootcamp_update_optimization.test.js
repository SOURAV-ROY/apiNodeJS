const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/shared/middleware", () => ({
  asyncHandler: (fn) => (req, res, next) => fn(req, res, next),
}));

const {
  updateBootcamp,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { Bootcamp } = require("../../src/modules/models");

describe("updateBootcamp Optimization & Security", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should chain .select('user').lean() on Bootcamp.findById when updating a bootcamp", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "b1", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });

    const updatedBootcamp = {
      _id: "b1",
      name: "Updated Name",
      user: "user123",
    };
    vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue(updatedBootcamp);

    const req = {
      params: { id: "b1" },
      user: { id: "user123", role: "publisher" },
      body: { name: "Updated Name", user: "attackerId" },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await updateBootcamp(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("b1");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(req.body.user).toBeUndefined();
    expect(Bootcamp.findByIdAndUpdate).toHaveBeenCalledWith(
      "b1",
      { name: "Updated Name", slug: "updated-name" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: updatedBootcamp,
    });
  });
});
