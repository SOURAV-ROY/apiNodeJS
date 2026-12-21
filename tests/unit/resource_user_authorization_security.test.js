const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Course: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    create: vi.fn(),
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

describe("Resource Ownership Authorization Security (Optional Chaining)", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: {
        id: "60d5ec49f1b2c80015f8e001",
        bootcampId: "60d5ec49f1b2c80015f8e002",
      },
      user: { id: "user123", role: "publisher" },
      body: { name: "Test Resource" },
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

  it("should prevent server crash and return 403 in addCourse when bootcamp user is undefined", async () => {
    Bootcamp.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e002",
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

  it("should prevent server crash and return 403 in updateCourse when course user is undefined", async () => {
    Course.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e001",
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

  it("should prevent server crash and return 403 in deleteCourse when course user is undefined", async () => {
    Course.findById.mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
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

  it("should prevent server crash and return 403 in updateReview when review user is undefined", async () => {
    Review.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e001",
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

  it("should prevent server crash and return 403 in deleteReview when review user is undefined", async () => {
    Review.findById.mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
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
