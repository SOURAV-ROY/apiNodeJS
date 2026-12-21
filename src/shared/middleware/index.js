const advancedResults = require("./advancedResults");
const asyncHandler = require("./async");
const { protect, authorize } = require("./auth");
const errorHandler = require("./error");
const requestLogger = require("./requestLogger");
const validate = require("./validate");
const {
  createRateLimiter,
  globalLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  resetPasswordLimiter,
} = require("./rateLimiter");

module.exports = {
  advancedResults,
  asyncHandler,
  protect,
  authorize,
  errorHandler,
  requestLogger,
  validate,
  createRateLimiter,
  globalLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  resetPasswordLimiter,
};
