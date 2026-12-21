const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/shared/middleware", () => ({
  asyncHandler: (fn) => (req, res, next) => fn(req, res, next),
}));

const {
  creteBootcamp,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { addCourse } = require("../../src/modules/courses/course.controller");
const { addReview } = require("../../src/modules/reviews/review.controller");
const { Bootcamp, Course, Review } = require("../../src/modules/models");

describe("Bootcamp Existence Query Optimizations", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should chain .select('_id').lean() when checking for published bootcamp in creteBootcamp", async () => {
    const mockLean = vi.fn().mockResolvedValue(null);
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findOne").mockReturnValue({ select: mockSelect });
    vi.spyOn(Bootcamp, "create").mockResolvedValue({
      _id: "b1",
      name: "New Bootcamp",
    });

    const req = {
      user: { id: "user123", role: "publisher" },
      body: { name: "New Bootcamp" },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await creteBootcamp(req, res, next);

    expect(Bootcamp.findOne).toHaveBeenCalledWith({ user: "user123" });
    expect(mockSelect).toHaveBeenCalledWith("_id");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("should chain .select('user').lean() when checking bootcamp in addCourse", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "b1", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Course, "create").mockResolvedValue({
      _id: "c1",
      title: "New Course",
    });

    const req = {
      user: { id: "user123", role: "publisher" },
      params: { bootcampId: "b1" },
      body: { title: "New Course" },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await addCourse(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("b1");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("should chain .select('_id').lean() when checking bootcamp in addReview", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "b1" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Review, "create").mockResolvedValue({
      _id: "r1",
      title: "New Review",
    });

    const req = {
      user: { id: "user123", role: "user" },
      params: { bootcampId: "b1" },
      body: { title: "New Review" },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await addReview(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("b1");
    expect(mockSelect).toHaveBeenCalledWith("_id");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
