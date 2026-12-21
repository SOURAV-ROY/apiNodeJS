const { StatusCodes } = require("http-status-codes");
const { ErrorResponse } = require("../../shared/errors");
const { asyncHandler } = require("../../shared/middleware");
const { User, Bootcamp, Course, Review } = require("../models");

const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : email;

const stripSensitiveUserFields = (user) => {
  const userObj =
    typeof user.toObject === "function" ? user.toObject() : { ...user };
  delete userObj.password;
  delete userObj.resetPasswordToken;
  delete userObj.resetPasswordExpire;
  return userObj;
};

// @description     Get All Users
// @route           GET /api/v1/users
// @access          Private/Admin
exports.getUsers = asyncHandler(async (req, res, next) => {
  res.status(StatusCodes.OK).json(res.advancedResults);
});

// @description     Get Single User
// @route           GET /api/v1/users/:id
// @access          Private/Admin
exports.getUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id).lean();

  if (!user) {
    return next(
      new ErrorResponse(
        `User not found with id of ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  res.status(StatusCodes.OK).json({
    success: true,
    data: user,
  });
});

// @description     Create user
// @route           POST /api/v1/users
// @access          Private/Admin
exports.createUser = asyncHandler(async (req, res, next) => {
  // Prevent mass assignment: explicitly allow only permitted fields
  const fieldsToCreate = {
    name:
      typeof req.body.name === "string" ? req.body.name.trim() : req.body.name,
    email: normalizeEmail(req.body.email),
    password: req.body.password,
  };
  if (req.body.role !== undefined) {
    fieldsToCreate.role = req.body.role;
  }

  const user = await User.create(fieldsToCreate);

  // Mongoose returns select: false fields on .create(); strip them from the HTTP response
  res.status(StatusCodes.CREATED).json({
    success: true,
    data: stripSensitiveUserFields(user),
  });
});

// @description     Update user
// @route           PUT /api/v1/users/:id
// @access          Private/Admin
exports.updateUser = asyncHandler(async (req, res, next) => {
  // Security control: Prevent admin from self-demoting via user management route
  if (
    req.params.id === req.user.id &&
    req.body.role &&
    req.body.role !== "admin"
  ) {
    return next(
      new ErrorResponse(
        "Admin cannot demote their own account role",
        StatusCodes.BAD_REQUEST,
      ),
    );
  }

  // Prevent mass assignment: explicitly allow only permitted fields
  const fieldsToUpdate = {};
  if (req.body.name !== undefined) {
    fieldsToUpdate.name =
      typeof req.body.name === "string" ? req.body.name.trim() : req.body.name;
  }
  if (req.body.email !== undefined) {
    fieldsToUpdate.email = normalizeEmail(req.body.email);
  }
  if (req.body.role !== undefined) {
    fieldsToUpdate.role = req.body.role;
  }

  const user = await User.findByIdAndUpdate(req.params.id, fieldsToUpdate, {
    returnDocument: "after",
    runValidators: true,
  });

  if (!user) {
    return next(
      new ErrorResponse(
        `User not found with id of ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  res.status(StatusCodes.OK).json({
    success: true,
    data: user,
  });
});

// @description     Delete user
// @route           DELETE /api/v1/users/:id
// @access          Private/Admin
exports.deleteUser = asyncHandler(async (req, res, next) => {
  // Security control: Prevent admin from self-deleting via user management route
  if (req.params.id === req.user.id) {
    return next(
      new ErrorResponse(
        "Admin cannot delete their own account via user management",
        StatusCodes.BAD_REQUEST,
      ),
    );
  }

  const user = await User.findByIdAndDelete(req.params.id);

  if (!user) {
    return next(
      new ErrorResponse(
        `User not found with id of ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // Cascade-delete user's owned resources (bootcamps first so their courses/reviews clear)
  const ownedBootcamps = await Bootcamp.find({ user: req.params.id });
  for (const bootcamp of ownedBootcamps) {
    await bootcamp.deleteOne();
  }
  const [remainingCourses, remainingReviews] = await Promise.all([
    Course.find({ user: req.params.id }),
    Review.find({ user: req.params.id }),
  ]);
  await Promise.all([
    ...remainingCourses.map((course) => course.deleteOne()),
    ...remainingReviews.map((review) => review.deleteOne()),
  ]);

  res.status(StatusCodes.OK).json({
    success: true,
    data: {},
  });
});
