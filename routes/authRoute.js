const express = require("express");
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

// Middleware ************************************************
const {
  protect,
  validate,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  resetPasswordLimiter,
} = require("../middleware");

// Validation Middleware *************************************
const {
  authValidator: {
    registerSchema,
    loginSchema,
    resetPasswordSchema,
    resetTokenParamsSchema,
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
  validate(resetTokenParamsSchema, "params"),
  validate(resetPasswordSchema),
  resetPassword,
);

module.exports = router;
