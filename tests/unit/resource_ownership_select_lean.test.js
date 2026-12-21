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

const {
  updateBootcamp,
  bootcampPhotoUpload,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { updateCourse } = require("../../src/modules/courses/course.controller");
const { updateReview } = require("../../src/modules/reviews/review.controller");
const { Bootcamp, Course, Review } = require("../../src/modules/models");

describe("Pre-update ownership check optimization (.select('user').lean())", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "123456789012345678901234" },
      body: { name: "Updated Name" },
      user: { id: "user123", role: "publisher" },
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
    vi.clearAllMocks();
  });

  it("should chain .select('user').lean() in updateBootcamp", async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({
        _id: "123456789012345678901234",
        user: "user123",
      }),
    };
    Bootcamp.findById.mockReturnValue(mockQuery);

    await updateBootcamp(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockQuery.select).toHaveBeenCalledWith("user");
    expect(mockQuery.lean).toHaveBeenCalled();
  });

  it("should chain .select('user').lean() in bootcampPhotoUpload", async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({
        _id: "123456789012345678901234",
        user: "user123",
      }),
    };
    Bootcamp.findById.mockReturnValue(mockQuery);
    req.files = {
      file: {
        name: "test.jpg",
        mimetype: "image/jpeg",
        size: 100,
        mv: vi.fn().mockResolvedValue(undefined),
      },
    };

    await bootcampPhotoUpload(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockQuery.select).toHaveBeenCalledWith("user");
    expect(mockQuery.lean).toHaveBeenCalled();
  });

  it("should chain .select('user').lean() in updateCourse", async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({
        _id: "123456789012345678901234",
        user: "user123",
      }),
    };
    Course.findById.mockReturnValue(mockQuery);

    await updateCourse(req, res, next);

    expect(Course.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockQuery.select).toHaveBeenCalledWith("user");
    expect(mockQuery.lean).toHaveBeenCalled();
  });

  it("should chain .select('user').lean() in updateReview", async () => {
    const mockQuery = {
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({
        _id: "123456789012345678901234",
        user: "user123",
      }),
    };
    Review.findById.mockReturnValue(mockQuery);

    await updateReview(req, res, next);

    expect(Review.findById).toHaveBeenCalledWith("123456789012345678901234");
    expect(mockQuery.select).toHaveBeenCalledWith("user");
    expect(mockQuery.lean).toHaveBeenCalled();
  });
});
