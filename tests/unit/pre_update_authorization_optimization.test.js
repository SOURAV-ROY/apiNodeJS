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

describe("Pre-Update Authorization Query Optimizations (.select('user').lean())", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "60d5ec49f1b2c80015f8e001" },
      user: { id: "user123", role: "publisher", name: "Test User" },
      body: { name: "Updated Title" },
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should chain .select('user').lean() in updateBootcamp", async () => {
    const mockLean = vi.fn().mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      user: "user123",
    });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Bootcamp.findById.mockReturnValue({ select: mockSelect });
    Bootcamp.findByIdAndUpdate.mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      name: "Updated Title",
    });

    updateBootcamp(req, res, next);
    await new Promise(setImmediate);

    expect(Bootcamp.findById).toHaveBeenCalledWith("60d5ec49f1b2c80015f8e001");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() in bootcampPhotoUpload", async () => {
    const mockLean = vi.fn().mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      user: "user123",
    });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Bootcamp.findById.mockReturnValue({ select: mockSelect });

    req.files = {
      file: {
        name: "test.jpg",
        mimetype: "image/jpeg",
        size: 1000,
        mv: vi.fn(),
      },
    };

    bootcampPhotoUpload(req, res, next);
    await new Promise(setImmediate);

    expect(Bootcamp.findById).toHaveBeenCalledWith("60d5ec49f1b2c80015f8e001");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
  });

  it("should chain .select('user').lean() in updateCourse", async () => {
    const mockLean = vi.fn().mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      user: "user123",
    });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Course.findById.mockReturnValue({ select: mockSelect });
    Course.findByIdAndUpdate.mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      title: "Updated Title",
    });

    updateCourse(req, res, next);
    await new Promise(setImmediate);

    expect(Course.findById).toHaveBeenCalledWith("60d5ec49f1b2c80015f8e001");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("should chain .select('user').lean() in updateReview", async () => {
    const mockLean = vi.fn().mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      user: "user123",
    });
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Review.findById.mockReturnValue({ select: mockSelect });
    Review.findByIdAndUpdate.mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      title: "Updated Title",
    });

    updateReview(req, res, next);
    await new Promise(setImmediate);

    expect(Review.findById).toHaveBeenCalledWith("60d5ec49f1b2c80015f8e001");
    expect(mockSelect).toHaveBeenCalledWith("user");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
