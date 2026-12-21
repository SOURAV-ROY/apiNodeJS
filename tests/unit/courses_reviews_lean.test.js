const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => {
  const mockCourseChain = {
    populate: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue({ _id: "course123", title: "Test Course" }),
  };

  const mockReviewChain = {
    populate: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue({ _id: "review123", title: "Test Review" }),
  };

  return {
    Course: {
      find: vi.fn().mockReturnValue({
        lean: vi
          .fn()
          .mockResolvedValue([{ _id: "course123", title: "Test Course" }]),
      }),
      findById: vi.fn().mockReturnValue(mockCourseChain),
    },
    Review: {
      find: vi.fn().mockReturnValue({
        lean: vi
          .fn()
          .mockResolvedValue([{ _id: "review123", title: "Test Review" }]),
      }),
      findById: vi.fn().mockReturnValue(mockReviewChain),
    },
  };
});

const {
  getCourses,
  getCourse,
} = require("../../src/modules/courses/course.controller");
const {
  getReviews,
  getReview,
} = require("../../src/modules/reviews/review.controller");
const { Course, Review } = require("../../src/modules/models");

describe("Courses & Reviews Controllers - Lean Query Performance", () => {
  let req, res, next;

  beforeEach(() => {
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
  });

  it("getCourses with bootcampId should execute find().lean()", async () => {
    req = { params: { bootcampId: "bootcamp123" } };
    await getCourses(req, res, next);

    expect(Course.find).toHaveBeenCalledWith({ bootcamp: "bootcamp123" });
    const findQuery = Course.find.mock.results[0].value;
    expect(findQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getCourse should execute findById().populate().lean()", async () => {
    req = { params: { id: "course123" } };
    await getCourse(req, res, next);

    expect(Course.findById).toHaveBeenCalledWith("course123");
    const findByIdQuery = Course.findById.mock.results[0].value;
    expect(findByIdQuery.populate).toHaveBeenCalledWith({
      path: "bootcamp",
      select: "name description",
    });
    expect(findByIdQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getReviews with bootcampId should execute find().lean()", async () => {
    req = { params: { bootcampId: "bootcamp123" } };
    await getReviews(req, res, next);

    expect(Review.find).toHaveBeenCalledWith({ bootcamp: "bootcamp123" });
    const findQuery = Review.find.mock.results[0].value;
    expect(findQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getReview should execute findById().populate().lean()", async () => {
    req = { params: { id: "review123" } };
    await getReview(req, res, next);

    expect(Review.findById).toHaveBeenCalledWith("review123");
    const findByIdQuery = Review.findById.mock.results[0].value;
    expect(findByIdQuery.populate).toHaveBeenCalledWith({
      path: "bootcamp",
      select: "name description",
    });
    expect(findByIdQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
