const advancedResults = require("./advancedResults");
const asyncHandler = require("./async");
const { protect, authorize } = require("./auth");
const errorHandler = require("./error");
const {
  createRateLimiter,
  globalLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  resetPasswordLimiter,
} = require("./rateLimiter");
const requestLogger = require("./requestLogger");
const validate = require("./validate");

module.exports = {
  advancedResults,
  asyncHandler,
  protect,
  authorize,
  errorHandler,
  createRateLimiter,
  globalLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  resetPasswordLimiter,
  requestLogger,
  validate,
};
