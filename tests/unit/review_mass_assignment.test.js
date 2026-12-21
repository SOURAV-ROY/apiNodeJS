const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Review: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    create: vi.fn(),
  },
  Bootcamp: {
    findById: vi.fn(),
  },
}));

const {
  addReview,
  updateReview,
} = require("../../src/modules/reviews/review.controller");
const { Review, Bootcamp } = require("../../src/modules/models");

describe("Review Controller - Mass Assignment Security", () => {
  it("should strip user and bootcamp fields from req.body when updating a review", async () => {
    const mockReview = {
      _id: "review123",
      user: "user123",
      bootcamp: "bootcamp123",
      title: "Old Review Title",
      text: "Old Review Text",
      rating: 9,
    };

    Review.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(mockReview),
      }),
    });
    Review.findByIdAndUpdate.mockResolvedValue({
      ...mockReview,
      title: "Updated Review Title",
    });

    const req = {
      params: { id: "review123" },
      user: { id: "user123", role: "user" },
      body: {
        title: "Updated Review Title",
        user: "attacker456", // Attempted ownership transfer
        bootcamp: "attackerBootcamp789", // Attempted bootcamp association change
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
      updateReview(req, res, next);
    });

    expect(Review.findByIdAndUpdate).toHaveBeenCalledWith(
      "review123",
      { title: "Updated Review Title" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should force req.body.user to req.user.id and req.body.bootcamp to req.params.bootcampId when creating a review", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "bootcamp123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Bootcamp.findById.mockReturnValue({ select: mockSelect });
    Review.create.mockResolvedValue({
      _id: "review123",
      title: "New Review",
      text: "Great course",
      rating: 8,
      bootcamp: "bootcamp123",
      user: "user123",
    });

    const req = {
      params: { bootcampId: "bootcamp123" },
      user: { id: "user123", role: "user" },
      body: {
        title: "New Review",
        text: "Great course",
        rating: 8,
        user: "attacker456", // Attempted spoofing
        bootcamp: "attackerBootcamp789", // Attempted spoofing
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
      addReview(req, res, next);
    });

    expect(Review.create).toHaveBeenCalledWith({
      title: "New Review",
      text: "Great course",
      rating: 8,
      user: "user123",
      bootcamp: "bootcamp123",
    });
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
