const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Bootcamp: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
  Course: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
  Review: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

const { Bootcamp, Course, Review } = require("../../src/modules/models");

const {
  updateBootcamp,
  bootcampPhotoUpload,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { updateCourse } = require("../../src/modules/courses/course.controller");
const { updateReview } = require("../../src/modules/reviews/review.controller");

describe("Pre-update authorization query optimization", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "123456789012345678901234" },
      user: { id: "user123", role: "publisher", name: "Test User" },
      body: { name: "Updated Name" },
      files: {
        file: {
          name: "test.jpg",
          mimetype: "image/jpeg",
          size: 100,
          mv: vi.fn(),
        },
      },
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
    vi.clearAllMocks();
  });

  it("should chain .select('user').lean() on Bootcamp.findById in updateBootcamp", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "123456789012345678901234", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Bootcamp.findById.mockReturnValue({ select: mockSelect });
    Bootcamp.findByIdAndUpdate.mockResolvedValue({
      _id: "123456789012345678901234",
      name: "Updated Name",
    });

    updateBootcamp(req, res, next);
    await new Promise(setImmediate);

    expect(Bootcamp.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() on Bootcamp.findById in bootcampPhotoUpload", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "123456789012345678901234", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Bootcamp.findById.mockReturnValue({ select: mockSelect });

    bootcampPhotoUpload(req, res, next);
    await new Promise(setImmediate);

    expect(Bootcamp.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
  });

  it("should chain .select('user').lean() on Course.findById in updateCourse", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "123456789012345678901234", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Course.findById.mockReturnValue({ select: mockSelect });
    Course.findByIdAndUpdate.mockResolvedValue({
      _id: "123456789012345678901234",
      title: "Updated Course Title",
    });

    updateCourse(req, res, next);
    await new Promise(setImmediate);

    expect(Course.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() on Review.findById in updateReview", async () => {
    const mockLean = vi
      .fn()
      .mockResolvedValue({ _id: "123456789012345678901234", user: "user123" });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Review.findById.mockReturnValue({ select: mockSelect });
    Review.findByIdAndUpdate.mockResolvedValue({
      _id: "123456789012345678901234",
      title: "Updated Review Title",
    });

    updateReview(req, res, next);
    await new Promise(setImmediate);

    expect(Review.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
