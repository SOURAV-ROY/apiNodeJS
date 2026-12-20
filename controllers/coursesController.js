const { ErrorResponse, pickAllowedFields } = require("../utils");
const { asyncHandler } = require("../middleware");
const { Course, Bootcamp } = require("../models");

const COURSE_MUTABLE_FIELDS = [
  "title",
  "description",
  "weeks",
  "tuition",
  "minimumSkill",
  "scholarshipsAvailable",
];

// @description     Get all courses
// @route           GET /api/v1/courses
// @route           GET /api/v1/bootcamps/:bootcampId/courses
// @access          Public
exports.getCourses = asyncHandler(async (req, res, next) => {
  if (req.params.bootcampId) {
    const parsedPage = parseInt(req.query?.page, 10);
    const page =
      Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
    const parsedLimit = parseInt(req.query?.limit, 10);
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit >= 1
        ? Math.min(parsedLimit, 50)
        : 50;

    let coursesQuery = Course.find({
      bootcamp: req.params.bootcampId,
    });
    if (typeof coursesQuery?.skip === "function") {
      coursesQuery = coursesQuery.skip((page - 1) * limit).limit(limit);
    }
    const courses = await coursesQuery.lean();

    return res.status(200).json({
      success: true,
      count: courses.length,
      data: courses,
    });
  }

  res.status(200).json(res.advancedResults);
});

// @description     Get a single course
// @route           GET /api/v1/courses/:id
// @access          Public
exports.getCourse = asyncHandler(async (req, res, next) => {
  const course = await Course.findById(req.params.id)
    .populate({
      path: "bootcamp",
      select: "name description",
    })
    .lean();

  if (!course) {
    return next(
      new ErrorResponse(`No Course found with id ${req.params.id}`, 404),
    );
  }

  res.status(200).json({
    success: true,
    data: course,
  });
});

// @description     Create new course
// @route           POST /api/v1/bootcamps/:bootcampId/courses
// @access          Private
exports.addCourse = asyncHandler(async (req, res, next) => {
  if (!req.params.bootcampId) {
    return next(new ErrorResponse("Bootcamp ID is required", 400));
  }

  // Chain .select("user").lean() to bypass document hydration and retrieve only required user field
  const bootcampQuery = Bootcamp.findById(req.params.bootcampId);
  const bootcamp =
    typeof bootcampQuery?.select === "function"
      ? await bootcampQuery.select("user").lean()
      : await bootcampQuery;

  if (!bootcamp) {
    return next(
      new ErrorResponse(
        `No Bootcamp found with id ${req.params.bootcampId}`,
        404,
      ),
    );
  }

  // Make sure user is bootcamp owner or admin
  if (bootcamp.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} Is Not Authorized to Add A Course to Bootcamp ${bootcamp._id}`,
        403,
      ),
    );
  }

  // Prevent mass assignment: whitelist editable fields and enforce route bootcamp & authenticated user
  const courseData = pickAllowedFields(req.body, COURSE_MUTABLE_FIELDS);
  courseData.bootcamp = req.params.bootcampId;
  courseData.user = req.user.id;

  const course = await Course.create(courseData);

  res.status(201).json({
    success: true,
    data: course,
  });
});

// @description     Update course
// @route           PUT /api/v1/courses/:id
// @access          Private
exports.updateCourse = asyncHandler(async (req, res, next) => {
  const courseQuery = Course.findById(req.params.id);
  let course =
    typeof courseQuery?.select === "function"
      ? await courseQuery.select("user").lean()
      : await courseQuery;

  if (!course) {
    return next(
      new ErrorResponse(`No Course found with id ${req.params.id}`, 404),
    );
  }

  // Make sure user is course owner or admin
  if (course.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} Is Not Authorized to Update Course ${course._id}`,
        403,
      ),
    );
  }

  // Prevent mass assignment: protect course ownership and bootcamp association
  if (req.body && typeof req.body === "object") {
    delete req.body.user;
    delete req.body.bootcamp;
  }
  const fieldsToUpdate = pickAllowedFields(req.body, COURSE_MUTABLE_FIELDS);

  course = await Course.findByIdAndUpdate(req.params.id, fieldsToUpdate, {
    returnDocument: "after",
    runValidators: true,
  });

  if (!course) {
    return next(
      new ErrorResponse(`No Course found with id ${req.params.id}`, 404),
    );
  }

  // findByIdAndUpdate bypasses post("save"), so recalculate averageCost when tuition changes
  if (
    fieldsToUpdate.tuition !== undefined &&
    course.bootcamp &&
    typeof Course.getAverageCost === "function"
  ) {
    await Course.getAverageCost(course.bootcamp);
  }

  res.status(200).json({
    success: true,
    data: course,
  });
});

// @description     Delete course
// @route           DELETE /api/v1/courses/:id
// @access          Private
exports.deleteCourse = asyncHandler(async (req, res, next) => {
  const course = await Course.findById(req.params.id);

  if (!course) {
    return next(
      new ErrorResponse(`No Course found with id ${req.params.id}`, 404),
    );
  }

  // Make sure user is course owner or admin
  if (course.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} Is Not Authorized to Delete Course ${course._id}`,
        403,
      ),
    );
  }

  await course.deleteOne();

  res.status(200).json({
    success: true,
    data: {},
  });
});
