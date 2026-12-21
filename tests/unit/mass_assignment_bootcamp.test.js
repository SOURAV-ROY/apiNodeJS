const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Bootcamp: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

const {
  updateBootcamp,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { Bootcamp } = require("../../src/modules/models");

describe("Bootcamp Controller - Mass Assignment Security", () => {
  it("should strip user field from req.body when updating a bootcamp", async () => {
    const mockBootcamp = {
      _id: "bootcamp123",
      user: "user123",
      name: "Old Bootcamp Name",
    };

    Bootcamp.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(mockBootcamp),
      }),
    });
    Bootcamp.findByIdAndUpdate.mockResolvedValue({
      ...mockBootcamp,
      name: "Updated Bootcamp Name",
    });

    const req = {
      params: { id: "bootcamp123" },
      user: { id: "user123", role: "publisher" },
      body: {
        name: "Updated Bootcamp Name",
        user: "attacker456", // Attempted ownership transfer / mass assignment
      },
    };

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    // Call updateBootcamp and await the inner Promise returned by asyncHandler
    await new Promise((resolve) => {
      res.json.mockImplementation(() => resolve());
      next.mockImplementation((err) => resolve(err));
      updateBootcamp(req, res, next);
    });

    expect(Bootcamp.findByIdAndUpdate).toHaveBeenCalledWith(
      "bootcamp123",
      { name: "Updated Bootcamp Name", slug: "updated-bootcamp-name" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
