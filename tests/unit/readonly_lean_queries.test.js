const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Course: {
    find: vi.fn(),
    findById: vi.fn(),
  },
  Review: {
    find: vi.fn(),
    findById: vi.fn(),
  },
  Bootcamp: {
    find: vi.fn(),
    findById: vi.fn(),
  },
  User: {
    findById: vi.fn(),
  },
}));

const {
  getCourses,
  getCourse,
} = require("../../src/modules/courses/course.controller");
const {
  getReviews,
  getReview,
} = require("../../src/modules/reviews/review.controller");
const {
  getBootcamp,
  getBootcampsInRadius,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { getUser } = require("../../src/modules/users/user.controller");
const { getMe } = require("../../src/modules/auth/auth.controller");
const { Course, Review, Bootcamp, User } = require("../../src/modules/models");
const geocoder = require("../../src/infrastructure/geocoder");

describe("Read-only controller queries - .lean() optimization", () => {
  let req, res, next;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: {}, user: {} };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
  });

  it("getCourses with bootcampId should chain .lean()", async () => {
    const mockQuery = {
      lean: vi.fn().mockResolvedValue([{ _id: "c1", title: "Course 1" }]),
    };
    Course.find.mockReturnValue(mockQuery);

    req.params.bootcampId = "b123";
    await getCourses(req, res, next);

    expect(Course.find).toHaveBeenCalledWith({ bootcamp: "b123" });
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      count: 1,
      data: [{ _id: "c1", title: "Course 1" }],
    });
  });

  it("getCourse should chain .lean()", async () => {
    const mockQuery = {
      populate: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({ _id: "c1", title: "Course 1" }),
    };
    Course.findById.mockReturnValue(mockQuery);

    req.params.id = "c1";
    await getCourse(req, res, next);

    expect(Course.findById).toHaveBeenCalledWith("c1");
    expect(mockQuery.populate).toHaveBeenCalledWith({
      path: "bootcamp",
      select: "name description",
    });
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getBootcampsInRadius should return 404 ErrorResponse when geocoder returns no results (prevents DoS)", async () => {
    vi.spyOn(geocoder, "geocode").mockResolvedValue([]);

    req.params = { zipcode: "invalidzip", distance: "10" };
    await getBootcampsInRadius(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(404);
    expect(err.message).toContain(
      "No location found for provided zipcode invalidzip",
    );
  });

  it("getReviews with bootcampId should chain .lean()", async () => {
    const mockQuery = {
      lean: vi.fn().mockResolvedValue([{ _id: "r1", title: "Review 1" }]),
    };
    Review.find.mockReturnValue(mockQuery);

    req.params.bootcampId = "b123";
    await getReviews(req, res, next);

    expect(Review.find).toHaveBeenCalledWith({ bootcamp: "b123" });
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getReview should chain .lean()", async () => {
    const mockQuery = {
      populate: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({ _id: "r1", title: "Review 1" }),
    };
    Review.findById.mockReturnValue(mockQuery);

    req.params.id = "r1";
    await getReview(req, res, next);

    expect(Review.findById).toHaveBeenCalledWith("r1");
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getBootcamp should chain .lean()", async () => {
    const mockQuery = {
      lean: vi.fn().mockResolvedValue({ _id: "b1", name: "Bootcamp 1" }),
    };
    Bootcamp.findById.mockReturnValue(mockQuery);

    req.params.id = "b1";
    await getBootcamp(req, res, next);

    expect(Bootcamp.findById).toHaveBeenCalledWith("b1");
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getBootcampsInRadius should chain .lean()", async () => {
    vi.spyOn(geocoder, "geocode").mockResolvedValue([
      { latitude: 10, longitude: 20 },
    ]);

    const mockQuery = {
      lean: vi.fn().mockResolvedValue([{ _id: "b1", name: "Bootcamp 1" }]),
    };
    Bootcamp.find.mockReturnValue(mockQuery);

    req.params = { zipcode: "02118", distance: "10" };
    await new Promise((resolve) => {
      res.json.mockImplementation(() => resolve());
      next.mockImplementation(() => resolve());
      getBootcampsInRadius(req, res, next);
    });

    expect(Bootcamp.find).toHaveBeenCalled();
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getUser should chain .lean()", async () => {
    const mockQuery = {
      lean: vi.fn().mockResolvedValue({ _id: "u1", name: "User 1" }),
    };
    User.findById.mockReturnValue(mockQuery);

    req.params.id = "u1";
    await getUser(req, res, next);

    expect(User.findById).toHaveBeenCalledWith("u1");
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("getMe should chain .lean()", async () => {
    const mockQuery = {
      lean: vi.fn().mockResolvedValue({ _id: "u1", name: "User 1" }),
    };
    User.findById.mockReturnValue(mockQuery);

    req.user.id = "u1";
    await getMe(req, res, next);

    expect(User.findById).toHaveBeenCalledWith("u1");
    expect(mockQuery.lean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
