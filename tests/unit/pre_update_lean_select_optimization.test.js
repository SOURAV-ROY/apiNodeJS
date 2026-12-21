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

describe("Pre-Update Authorization Query Optimization (.select('user').lean())", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "60d5ec49f1b2c80015f8e001" },
      user: { id: "user123", role: "publisher", name: "Test User" },
      body: { name: "Updated Name" },
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
    vi.clearAllMocks();
  });

  describe("updateBootcamp", () => {
    it("should chain .select('user').lean() when querying bootcamp for ownership check", async () => {
      const mockLean = vi.fn().mockResolvedValue({
        _id: "60d5ec49f1b2c80015f8e001",
        user: "user123",
      });
      const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
      Bootcamp.findById.mockReturnValue({ select: mockSelect });
      Bootcamp.findByIdAndUpdate.mockResolvedValue({
        _id: "60d5ec49f1b2c80015f8e001",
        name: "Updated Name",
      });

      updateBootcamp(req, res, next);
      await new Promise(setImmediate);

      expect(Bootcamp.findById).toHaveBeenCalledWith(
        "60d5ec49f1b2c80015f8e001",
      );
      expect(mockSelect).toHaveBeenCalledWith("user");
      expect(mockLean).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("bootcampPhotoUpload", () => {
    it("should chain .select('user').lean() when querying bootcamp for ownership check", async () => {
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
          mv: vi.fn().mockResolvedValue(undefined),
        },
      };

      bootcampPhotoUpload(req, res, next);
      await new Promise(setImmediate);

      expect(Bootcamp.findById).toHaveBeenCalledWith(
        "60d5ec49f1b2c80015f8e001",
      );
      expect(mockSelect).toHaveBeenCalledWith("user");
      expect(mockLean).toHaveBeenCalled();
    });
  });

  describe("updateCourse", () => {
    it("should chain .select('user').lean() when querying course for ownership check", async () => {
      const mockLean = vi.fn().mockResolvedValue({
        _id: "course123",
        user: "user123",
      });
      const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
      Course.findById.mockReturnValue({ select: mockSelect });
      Course.findByIdAndUpdate.mockResolvedValue({
        _id: "course123",
        title: "Updated Course",
      });

      updateCourse(req, res, next);
      await new Promise(setImmediate);

      expect(Course.findById).toHaveBeenCalledWith("60d5ec49f1b2c80015f8e001");
      expect(mockSelect).toHaveBeenCalledWith("user");
      expect(mockLean).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("updateReview", () => {
    it("should chain .select('user').lean() when querying review for ownership check", async () => {
      const mockLean = vi.fn().mockResolvedValue({
        _id: "review123",
        user: "user123",
      });
      const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
      Review.findById.mockReturnValue({ select: mockSelect });
      Review.findByIdAndUpdate.mockResolvedValue({
        _id: "review123",
        title: "Updated Review",
      });

      updateReview(req, res, next);
      await new Promise(setImmediate);

      expect(Review.findById).toHaveBeenCalledWith("60d5ec49f1b2c80015f8e001");
      expect(mockSelect).toHaveBeenCalledWith("user");
      expect(mockLean).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });
});
