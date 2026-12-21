const { StatusCodes } = require("http-status-codes");
const { ErrorResponse } = require("../../shared/errors");
const { pickAllowedFields } = require("../../shared/utils");
const { asyncHandler } = require("../../shared/middleware");
const { Review, Bootcamp } = require("../models");

const REVIEW_MUTABLE_FIELDS = ["title", "text", "rating"];

// @description     Get Reviews
// @route           GET /api/v1/reviews
// @route           GET /api/v1/bootcamps/:bootcampId/reviews
// @access          Public
exports.getReviews = asyncHandler(async (req, res, next) => {
  if (req.params.bootcampId) {
    const parsedPage = parseInt(req.query?.page, 10);
    const page =
      Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
    const parsedLimit = parseInt(req.query?.limit, 10);
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit >= 1
        ? Math.min(parsedLimit, 50)
        : 50;

    let reviewsQuery = Review.find({
      bootcamp: req.params.bootcampId,
    });
    if (typeof reviewsQuery?.skip === "function") {
      reviewsQuery = reviewsQuery.skip((page - 1) * limit).limit(limit);
    }
    const reviews = await reviewsQuery.lean();

    return res.status(StatusCodes.OK).json({
      success: true,
      count: reviews.length,
      data: reviews,
    });
  }

  res.status(StatusCodes.OK).json(res.advancedResults);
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
      new ErrorResponse(
        `No Review Found With The ID Of ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  res.status(StatusCodes.OK).json({
    success: true,
    data: review,
  });
});

// @description     Add Review
// @route           POST /api/v1/bootcamps/:bootcampId/reviews
// @access          Private
exports.addReview = asyncHandler(async (req, res, next) => {
  if (!req.params.bootcampId) {
    return next(
      new ErrorResponse("Bootcamp ID is required", StatusCodes.BAD_REQUEST),
    );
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
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // Prevent mass assignment: whitelist editable fields and enforce route bootcamp & authenticated user
  const reviewData = pickAllowedFields(req.body, REVIEW_MUTABLE_FIELDS);
  reviewData.bootcamp = req.params.bootcampId;
  reviewData.user = req.user.id;

  const review = await Review.create(reviewData);

  res.status(StatusCodes.CREATED).json({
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
      new ErrorResponse(
        `No Review Found With The ID Of ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // Make sure review belongs to user or admin
  if (review.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        "Not Authorized To Update Review",
        StatusCodes.FORBIDDEN,
      ),
    );
  }

  // Prevent mass assignment: protect review ownership and bootcamp association
  if (req.body && typeof req.body === "object") {
    delete req.body.user;
    delete req.body.bootcamp;
  }
  const fieldsToUpdate = pickAllowedFields(req.body, REVIEW_MUTABLE_FIELDS);

  review = await Review.findByIdAndUpdate(req.params.id, fieldsToUpdate, {
    returnDocument: "after",
    runValidators: true,
  });

  if (!review) {
    return next(
      new ErrorResponse(
        `No Review Found With The ID Of ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // findByIdAndUpdate bypasses post("save"), so recalculate averageRating when rating changes
  if (
    fieldsToUpdate.rating !== undefined &&
    review.bootcamp &&
    typeof Review.getAverageRating === "function"
  ) {
    await Review.getAverageRating(review.bootcamp);
  }

  res.status(StatusCodes.OK).json({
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
      new ErrorResponse(
        `No Review Found With The ID Of ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // Make sure review belongs to user or admin
  if (review.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        "Not Authorized To Delete The Review",
        StatusCodes.FORBIDDEN,
      ),
    );
  }

  await review.deleteOne();

  res.status(StatusCodes.OK).json({
    success: true,
    data: {},
  });
});
