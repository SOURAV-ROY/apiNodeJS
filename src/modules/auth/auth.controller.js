const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { StatusCodes } = require("http-status-codes");
const { ErrorResponse } = require("../../shared/errors");
const sendMail = require("../../infrastructure/mail");
const { asyncHandler } = require("../../shared/middleware");
const { User } = require("../models");
const config = require("../../config/config.json");

// Valid cost-10 bcrypt hash used to equalize login latency when the user is absent
const DUMMY_PASSWORD_HASH =
  "$2b$10$CwTycUXWue0Thq9StjUM0uJ8uY1e8f9nV/8g7qC6e9z9n2m9e9q9S";

const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : email;

// @description     Register User
// @route           POST /api/v1/auth/register
// @access          Public
exports.register = asyncHandler(async (req, res, next) => {
  const name =
    typeof req.body.name === "string" ? req.body.name.trim() : req.body.name;
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;

  // Public registration strictly defaults role to "user" to prevent privilege escalation
  const user = await User.create({
    name,
    email,
    password,
  });

  await sendTokenResponse(user, StatusCodes.OK, res);
});

// @description     Login User
// @route           POST /api/v1/auth/login
// @access          Public
exports.login = asyncHandler(async (req, res, next) => {
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;

  // Validate Email & Password **************************************************
  if (!email || !password) {
    return next(
      new ErrorResponse(
        "Please provide an email and password",
        StatusCodes.BAD_REQUEST,
      ),
    );
  }

  // Check For User *************************************************************
  const user = await User.findOne({ email }).select("+password");
  if (!user) {
    // Perform dummy comparison to resist timing-based email enumeration
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    return next(
      new ErrorResponse("Invalid credentials", StatusCodes.UNAUTHORIZED),
    );
  }

  // Check if password matches ***************************************************
  const isMatch = await user.matchPassword(password);
  if (!isMatch) {
    return next(
      new ErrorResponse("Invalid credentials", StatusCodes.UNAUTHORIZED),
    );
  }

  await sendTokenResponse(user, StatusCodes.OK, res);
});

// @description     Logout User / Clear Cookie
// @route           GET /api/v1/auth/logout
// @access          Private
exports.logout = asyncHandler(async (req, res, next) => {
  // Clear authentication token with secure cookie configuration matching creation options
  const options = {
    expires: new Date(Date.now() + 10 * 1000),
    httpOnly: true,
    sameSite: "strict",
    path: "/",
  };

  if (process.env.NODE_ENV === "production") {
    options.secure = true;
  }

  res.cookie("token", "none", options);

  res.status(StatusCodes.OK).json({
    success: true,
    data: {},
  });
});

// @description     Get User
// @route           GET /api/v1/auth/me
// @access          Private
exports.getMe = asyncHandler(async (req, res, next) => {
  // Bolt Optimization: Chain .lean() to bypass document hydration for read-only query
  let user = await User.findById(req.user.id).lean();

  // Prevent Denial of Service / TypeError if user document is not found
  if (!user) {
    return next(
      new ErrorResponse(
        `User not found with id of ${req.user.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  res.status(StatusCodes.OK).json({
    success: true,
    data: user,
  });
});

// @description     Update User details
// @route           PUT /api/v1/auth/updatedetails
// @access          Private
exports.updateDetails = asyncHandler(async (req, res, next) => {
  // Prevent mass assignment and partial payload property unsetting:
  // Whitelist permitted fields and assign only properties explicitly provided in req.body
  const fieldToUpdate = {};
  if (req.body.name !== undefined) {
    fieldToUpdate.name =
      typeof req.body.name === "string" ? req.body.name.trim() : req.body.name;
  }
  if (req.body.email !== undefined) {
    fieldToUpdate.email = normalizeEmail(req.body.email);
  }

  let user = await User.findByIdAndUpdate(req.user.id, fieldToUpdate, {
    returnDocument: "after",
    runValidators: true,
  });

  // Prevent Denial of Service / TypeError if user document is not found
  if (!user) {
    return next(
      new ErrorResponse(
        `User not found with id of ${req.user.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  res.status(StatusCodes.OK).json({
    success: true,
    data: user,
  });
});

// @description     Update User Password
// @route           PUT /api/v1/auth/updatePassword
// @access          Private
exports.updatePassword = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id).select("+password");

  // Prevent Denial of Service / TypeError if user document is not found
  if (!user) {
    return next(
      new ErrorResponse(
        `User not found with id of ${req.user.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  //Check Current Password **********************************************
  if (!(await user.matchPassword(req.body.currentPassword))) {
    return next(
      new ErrorResponse("Password is Incorrect", StatusCodes.UNAUTHORIZED),
    );
  }

  user.password = req.body.newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await sendTokenResponse(user, StatusCodes.OK, res);
});

// @description     Forgot Password
// @route           POST /api/v1/auth/forgotPassword
// @access          Public
exports.forgotPassword = asyncHandler(async (req, res, next) => {
  const email = normalizeEmail(req.body.email);
  let user = await User.findOne({ email });

  // Prevent email enumeration: return standard success message if user is not found
  if (!user) {
    return res.status(StatusCodes.OK).json({
      success: true,
      data: "Email sent if registered",
    });
  }

  // Get reset token *********************************************************
  const resetToken = user.getResetPasswordToken();
  await user.save({ validateBeforeSave: false });

  // Create reset url without duplicating protocol when config.hostname includes http(s)://
  const baseUrl = process.env.APP_URL
    ? process.env.APP_URL.replace(/\/+$/, "")
    : `${req.protocol}://${String(config.hostname || "")
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "")}`;
  const resetUrl = `${baseUrl}/api/v1/auth/resetpassword/${resetToken}`;
  const message = `You are receiving this email because you (or someone else) has request the reset password 
    please make the put request to: \n ${resetUrl}`;

  try {
    await sendMail({
      email: user.email,
      subject: "Please Reset Token",
      message,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "error",
        message: "Password reset email failed",
        error: err?.message || String(err),
      }),
    );
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;

    await user.save({ validateBeforeSave: false });

    return next(
      new ErrorResponse(
        "Email could not be send",
        StatusCodes.INTERNAL_SERVER_ERROR,
      ),
    );
  }

  // Fail securely: do not expose user document in response
  res.status(StatusCodes.OK).json({
    success: true,
    data: "Email sent if registered",
  });
});

// @description     Reset Password
// @route           PUT /api/v1/auth/resetpassword/:resettoken
// @access          Public
exports.resetPassword = asyncHandler(async (req, res, next) => {
  // Get hashed token ***********************************************
  const resetPasswordToken = crypto
    .createHash("sha256")
    .update(req.params.resettoken)
    .digest("hex");

  const user = await User.findOne({
    resetPasswordToken,
    resetPasswordExpire: { $gt: Date.now() },
  });

  if (!user) {
    return next(new ErrorResponse("Invalid Token", StatusCodes.BAD_REQUEST));
  }

  // Set Password and revoke any previously issued JWTs *******************
  user.password = req.body.password;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  await sendTokenResponse(user, StatusCodes.OK, res);
});

// @description     Get CSRF Token
// @route           GET /api/v1/auth/csrf-token
// @access          Public
exports.getCsrfToken = (req, res, next) => {
  res
    .status(StatusCodes.OK)
    .json({ success: true, csrfToken: res.locals._csrf });
};

// Get token from model, create cookie and send response
const sendTokenResponse = async (user, statusCode, res) => {
  const token = await user.getSignedJwtToken();
  const cookieExpireDays = Number(process.env.JWT_COOKIE_EXPIRE) || 30;

  // Security control: Apply httpOnly, sameSite, path, and conditional secure options to protect against XSS and CSRF
  const options = {
    expires: new Date(Date.now() + cookieExpireDays * 24 * 60 * 60 * 1000),
    httpOnly: true,
    sameSite: "strict",
    path: "/",
  };

  if (process.env.NODE_ENV === "production") {
    options.secure = true;
  }

  res.status(statusCode).cookie("token", token, options).json({
    success: true,
    token,
  });
};
