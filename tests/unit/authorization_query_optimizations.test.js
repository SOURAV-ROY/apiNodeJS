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

describe("Pre-Update Authorization Query Optimizations (.select('user').lean())", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should chain .select('user').lean() when checking authorization in updateBootcamp", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "b1", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({
      _id: "b1",
      name: "Updated Bootcamp",
    });

    const req = {
      user: { id: "user123", role: "publisher" },
      params: { id: "b1" },
      body: { name: "Updated Bootcamp" },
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
    expect(Bootcamp.findByIdAndUpdate).toHaveBeenCalledWith(
      "b1",
      { name: "Updated Bootcamp", slug: "updated-bootcamp" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() when checking authorization in bootcampPhotoUpload", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "b1", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({
      _id: "b1",
      photo: "photo_b1.jpg",
    });

    const mockFile = {
      name: "test.jpg",
      mimetype: "image/jpeg",
      size: 1000,
      mv: vi.fn().mockResolvedValue(undefined),
    };

    const req = {
      user: { id: "user123", role: "publisher", name: "Test User" },
      params: { id: "b1" },
      files: { file: mockFile },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await bootcampPhotoUpload(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("b1");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() when checking authorization in updateCourse", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "c1", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Course, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Course, "findByIdAndUpdate").mockResolvedValue({
      _id: "c1",
      title: "Updated Course",
    });

    const req = {
      user: { id: "user123", role: "publisher" },
      params: { id: "c1" },
      body: { title: "Updated Course" },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await updateCourse(req, res, next);

    expect(Course.findById).toHaveBeenCalledWith("c1");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(Course.findByIdAndUpdate).toHaveBeenCalledWith(
      "c1",
      { title: "Updated Course" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() when checking authorization in updateReview", async () => {
    const mockLean = vi.fn().mockResolvedValue({ _id: "r1", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    vi.spyOn(Review, "findById").mockReturnValue({ select: mockSelect });
    vi.spyOn(Review, "findByIdAndUpdate").mockResolvedValue({
      _id: "r1",
      title: "Updated Review",
    });

    const req = {
      user: { id: "user123", role: "user" },
      params: { id: "r1" },
      body: { title: "Updated Review" },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await updateReview(req, res, next);

    expect(Review.findById).toHaveBeenCalledWith("r1");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(Review.findByIdAndUpdate).toHaveBeenCalledWith(
      "r1",
      { title: "Updated Review" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
