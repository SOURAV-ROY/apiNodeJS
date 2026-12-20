const { ErrorResponse } = require("../utils");
const { asyncHandler } = require("../middleware");
const { Review, Bootcamp } = require("../models");

const REVIEW_MUTABLE_FIELDS = ["title", "text", "rating"];

const pickAllowedFields = (source, allowedFields) => {
  const result = {};
  if (!source || typeof source !== "object") {
    return result;
  }
  for (const field of allowedFields) {
    if (source[field] !== undefined) {
      result[field] = source[field];
    }
  }
  return result;
};

// @description     Get Reviews
// @route           GET /api/v1/reviews
// @route           GET /api/v1/bootcamps/:bootcampId/reviews
// @access          Public
exports.getReviews = asyncHandler(async (req, res, next) => {
  if (req.params.bootcampId) {
    const reviews = await Review.find({
      bootcamp: req.params.bootcampId,
    }).lean();

    return res.status(200).json({
      success: true,
      count: reviews.length,
      data: reviews,
    });
  }

  res.status(200).json(res.advancedResults);
});

// @description     Get Single Review
// @route           GET /api/v1/reviews/:id
// @access          Public
exports.getReview = asyncHandler(async (req, res, next) => {
  const review = await Review.findById(req.params.id)
    .populate({
      path: "bootcamp",
      select: "name description",
    })
    .lean();

  if (!review) {
    return next(
      new ErrorResponse(`No Review Found With The ID Of ${req.params.id}`, 404),
    );
  }

  res.status(200).json({
    success: true,
    data: review,
  });
});

// @description     Add Review
// @route           POST /api/v1/bootcamps/:bootcampId/reviews
// @access          Private
exports.addReview = asyncHandler(async (req, res, next) => {
  if (!req.params.bootcampId) {
    return next(new ErrorResponse("Bootcamp ID is required", 400));
  }

  // Chain .select("_id").lean() to bypass document hydration when checking bootcamp existence
  const bootcampQuery = Bootcamp.findById(req.params.bootcampId);
  const bootcamp =
    typeof bootcampQuery?.select === "function"
      ? await bootcampQuery.select("_id").lean()
      : await bootcampQuery;

  if (!bootcamp) {
    return next(
      new ErrorResponse(
        `No Bootcamp Found With The ID Of ${req.params.bootcampId}`,
        404,
      ),
    );
  }

  // Prevent mass assignment: whitelist editable fields and enforce route bootcamp & authenticated user
  const reviewData = pickAllowedFields(req.body, REVIEW_MUTABLE_FIELDS);
  reviewData.bootcamp = req.params.bootcampId;
  reviewData.user = req.user.id;

  const review = await Review.create(reviewData);

  res.status(201).json({
    success: true,
    data: review,
  });
});

// @description     Update Review
// @route           PUT /api/v1/reviews/:id
// @access          Private
exports.updateReview = asyncHandler(async (req, res, next) => {
  const reviewQuery = Review.findById(req.params.id);
  let review =
    typeof reviewQuery?.select === "function"
      ? await reviewQuery.select("user").lean()
      : await reviewQuery;

  if (!review) {
    return next(
      new ErrorResponse(`No Review Found With The ID Of ${req.params.id}`, 404),
    );
  }

  // Make sure review belongs to user or admin
  if (review.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(new ErrorResponse("Not Authorized To Update Review", 403));
  }

  // Prevent mass assignment: protect review ownership and bootcamp association
  if (req.body && typeof req.body === "object") {
    delete req.body.user;
    delete req.body.bootcamp;
  }
  const fieldsToUpdate = pickAllowedFields(req.body, REVIEW_MUTABLE_FIELDS);

  review = await Review.findByIdAndUpdate(req.params.id, fieldsToUpdate, {
    new: true,
    runValidators: true,
  });

  if (!review) {
    return next(
      new ErrorResponse(`No Review Found With The ID Of ${req.params.id}`, 404),
    );
  }

  res.status(200).json({
    success: true,
    data: review,
  });
});

// @description     Delete Review
// @route           DELETE /api/v1/reviews/:id
// @access          Private
exports.deleteReview = asyncHandler(async (req, res, next) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    return next(
      new ErrorResponse(`No Review Found With The ID Of ${req.params.id}`, 404),
    );
  }

  // Make sure review belongs to user or admin
  if (review.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(new ErrorResponse("Not Authorized To Delete The Review", 403));
  }

  await review.deleteOne();

  res.status(200).json({
    success: true,
    data: {},
  });
});
