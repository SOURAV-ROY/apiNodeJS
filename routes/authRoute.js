const express = require("express");
const { rateLimit } = require("express-rate-limit");
const {
  register,
  login,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
  updateDetails,
  updatePassword,
  getCsrfToken,
} = require("../controllers/authController");

const router = express.Router();

// Specific rate limiter for sensitive authentication endpoints (e.g. login & forgot password)
const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5, // Limit each IP to 5 requests per windowMs to prevent email bombing / enumeration
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      "Too many password reset requests from this IP, please try again after 15 minutes",
  },
});

// Rate limiter for login endpoint to mitigate brute-force and credential stuffing attacks
const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  limit: 10, // Limit each IP to 10 login requests per 10 minutes
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      "Too many login attempts from this IP, please try again after 10 minutes",
  },
});

// Rate limiter for registration endpoint to mitigate automated account creation spam / DoS
const registerLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  limit: 10, // Limit each IP to 10 registration requests per 10 minutes
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      "Too many registration attempts from this IP, please try again after 10 minutes",
  },
});

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // Limit each IP to 10 requests per windowMs to prevent reset token brute-forcing
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      "Too many password reset attempts from this IP, please try again after 15 minutes",
  },
});

// Protect Middleware ****************************************
const { protect, validate } = require("../middleware");

// Validation Middleware *************************************
const {
  authValidator: {
    registerSchema,
    loginSchema,
    resetPasswordSchema,
    forgotPasswordSchema,
    updateDetailsSchema,
    updatePasswordSchema,
  },
} = require("../utils/validators");

router.post("/register", registerLimiter, validate(registerSchema), register);
router.post("/login", loginLimiter, validate(loginSchema), login);
router.get("/logout", logout);
router.get("/csrf-token", getCsrfToken);
router.get("/me", protect, getMe);

router.put(
  "/updatedetails",
  protect,
  validate(updateDetailsSchema),
  updateDetails,
);
router.put(
  "/updatepassword",
  protect,
  validate(updatePasswordSchema),
  updatePassword,
);

router.post(
  "/forgotpassword",
  forgotPasswordLimiter,
  validate(forgotPasswordSchema),
  forgotPassword,
);
router.put(
  "/resetpassword/:resettoken",
  resetPasswordLimiter,
  validate(resetPasswordSchema),
  resetPassword,
);

module.exports = router;
