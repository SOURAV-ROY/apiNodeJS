const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Course: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
  Bootcamp: {
    findById: vi.fn(),
  },
  Review: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

const { Course, Bootcamp, Review } = require("../../src/modules/models");

const {
  addCourse,
  updateCourse,
  deleteCourse,
} = require("../../src/modules/courses/course.controller");
const {
  updateReview,
  deleteReview,
} = require("../../src/modules/reviews/review.controller");

describe("Course and Review Ownership Authorization Safety", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "course123", bootcampId: "bootcamp123" },
      user: { id: "user123", role: "publisher", name: "Test User" },
      body: { title: "Updated Title" },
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

  describe("addCourse", () => {
    it("should return 403 when bootcamp user is undefined", async () => {
      Bootcamp.findById.mockReturnValue({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({
            _id: "bootcamp123",
            user: undefined,
          }),
        }),
      });

      addCourse(req, res, next);
      await new Promise(setImmediate);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });
  });

  describe("updateCourse", () => {
    it("should return 403 when course user is undefined", async () => {
      Course.findById.mockReturnValue({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({
            _id: "course123",
            user: undefined,
          }),
        }),
      });

      updateCourse(req, res, next);
      await new Promise(setImmediate);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });
  });

  describe("deleteCourse", () => {
    it("should return 403 when course user is undefined", async () => {
      Course.findById.mockResolvedValue({
        _id: "course123",
        user: undefined,
      });

      deleteCourse(req, res, next);
      await new Promise(setImmediate);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });
  });

  describe("updateReview", () => {
    it("should return 403 when review user is undefined", async () => {
      Review.findById.mockReturnValue({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({
            _id: "review123",
            user: undefined,
          }),
        }),
      });

      updateReview(req, res, next);
      await new Promise(setImmediate);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });
  });

  describe("deleteReview", () => {
    it("should return 403 when review user is undefined", async () => {
      Review.findById.mockResolvedValue({
        _id: "review123",
        user: undefined,
      });

      deleteReview(req, res, next);
      await new Promise(setImmediate);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });
  });
});
