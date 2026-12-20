const advancedResults = require("./advancedResults");
const asyncHandler = require("./async");
const { protect, authorize } = require("./auth");
const errorHandler = require("./error");
const logger = require("./logger");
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
  logger,
  createRateLimiter,
  globalLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  resetPasswordLimiter,
  requestLogger,
  validate,
};
