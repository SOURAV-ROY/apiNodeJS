const { rateLimit } = require("express-rate-limit");

const DEFAULT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_LIMIT = 100;

/**
 * Shared factory for creating rate limiters with consistent headers and error envelope.
 */
const createRateLimiter = ({
  windowMs = DEFAULT_WINDOW_MS,
  limit = DEFAULT_LIMIT,
  message = "Too many requests from this IP, please try again later",
  ...options
} = {}) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message:
      typeof message === "string"
        ? { success: false, error: message }
        : message,
    ...options,
  });

// Global API limiter (100 requests per 10 minutes per IP)
const globalLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 100,
  message: "Too many requests from this IP, please try again after 10 minutes",
});

// Auth endpoint limiters
const forgotPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message:
    "Too many password reset requests from this IP, please try again after 15 minutes",
});

const loginLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  message:
    "Too many login attempts from this IP, please try again after 10 minutes",
});

const registerLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  message:
    "Too many registration attempts from this IP, please try again after 10 minutes",
});

const resetPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message:
    "Too many password reset attempts from this IP, please try again after 15 minutes",
});

module.exports = {
  createRateLimiter,
  globalLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  resetPasswordLimiter,
};
