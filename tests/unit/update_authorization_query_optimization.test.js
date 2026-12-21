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
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("updateBootcamp", () => {
    it("should chain .select('user').lean() when querying bootcamp prior to update", async () => {
      const mockLean = vi
        .fn()
        .mockResolvedValue({ _id: "b1", user: "user123" });
      const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
      vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });
      vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({
        _id: "b1",
        name: "Updated Bootcamp",
      });

      const req = {
        params: { id: "b1" },
        user: { id: "user123", role: "publisher" },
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
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("bootcampPhotoUpload", () => {
    it("should chain .select('user').lean() when querying bootcamp prior to photo upload", async () => {
      const mockLean = vi
        .fn()
        .mockResolvedValue({ _id: "b1", user: "user123" });
      const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
      vi.spyOn(Bootcamp, "findById").mockReturnValue({ select: mockSelect });

      const req = {
        params: { id: "b1" },
        user: { id: "user123", role: "publisher", name: "Publisher User" },
        files: {
          file: {
            name: "photo.jpg",
            mimetype: "image/jpeg",
            size: 500000,
            mv: vi.fn().mockResolvedValue(undefined),
          },
        },
      };
      const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      };
      const next = vi.fn();
      vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({});

      await bootcampPhotoUpload(req, res, next);

      expect(Bootcamp.findById).toHaveBeenCalledWith("b1");
      expect(mockSelect).toHaveBeenCalledWith("user");
      expect(mockLean).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("updateCourse", () => {
    it("should chain .select('user').lean() when querying course prior to update", async () => {
      const mockLean = vi
        .fn()
        .mockResolvedValue({ _id: "c1", user: "user123" });
      const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
      vi.spyOn(Course, "findById").mockReturnValue({ select: mockSelect });
      vi.spyOn(Course, "findByIdAndUpdate").mockResolvedValue({
        _id: "c1",
        title: "Updated Course",
      });

      const req = {
        params: { id: "c1" },
        user: { id: "user123", role: "publisher" },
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
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("updateReview", () => {
    it("should chain .select('user').lean() when querying review prior to update", async () => {
      const mockLean = vi
        .fn()
        .mockResolvedValue({ _id: "r1", user: "user123" });
      const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
      vi.spyOn(Review, "findById").mockReturnValue({ select: mockSelect });
      vi.spyOn(Review, "findByIdAndUpdate").mockResolvedValue({
        _id: "r1",
        title: "Updated Review",
      });

      const req = {
        params: { id: "r1" },
        user: { id: "user123", role: "user" },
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
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });
});
