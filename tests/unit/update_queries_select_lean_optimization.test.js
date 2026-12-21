const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/shared/middleware", () => ({
  asyncHandler: (fn) => (req, res, next) => fn(req, res, next),
}));

const {
  updateBootcamp,
  bootcampPhotoUpload,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { updateCourse } = require("../../src/modules/courses/course.controller");
const { updateReview } = require("../../src/modules/reviews/review.controller");
const { Bootcamp, Course, Review } = require("../../src/modules/models");

describe("Pre-Update Authorization Query Optimizations", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "res123" },
      user: { id: "user123", role: "publisher" },
      body: { name: "Updated Name" },
      files: {
        file: {
          name: "photo.jpg",
          mimetype: "image/jpeg",
          size: 1000,
          mv: vi.fn().mockResolvedValue(undefined),
        },
      },
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
    vi.restoreAllMocks();
  });

  it("should chain .select('user').lean() when querying bootcamp in updateBootcamp", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "res123", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({
      _id: "res123",
      name: "Updated Name",
    });

    await updateBootcamp(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("res123");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() when querying bootcamp in bootcampPhotoUpload", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "res123", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({
      _id: "res123",
      photo: "photo_res123.jpg",
    });

    await bootcampPhotoUpload(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("res123");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() when querying course in updateCourse", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "res123", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Course, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Course, "findByIdAndUpdate").mockResolvedValue({
      _id: "res123",
      title: "Updated Course",
    });

    await updateCourse(req, res, next);

    expect(Course.findById).toHaveBeenCalledWith("res123");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() when querying review in updateReview", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "res123", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Review, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Review, "findByIdAndUpdate").mockResolvedValue({
      _id: "res123",
      title: "Updated Review",
    });

    await updateReview(req, res, next);

    expect(Review.findById).toHaveBeenCalledWith("res123");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
