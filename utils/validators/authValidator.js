const { z } = require("zod");

// Security control: Password complexity regex requiring at least 1 uppercase, 1 lowercase, 1 number, and 1 special character
const passwordRegex =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&_#^()\-+=\[\]{}|:<>,.~]).{6,}$/;
const passwordErrorMessage =
  "Password must be at least 6 characters long and include at least one uppercase letter, one lowercase letter, one number, and one special character";

const registerSchema = z.looseObject({
  name: z.string().trim().min(1, "Name is required"),
  email: z.email("Please provide a valid email"),
  password: z.string().regex(passwordRegex, passwordErrorMessage),
  role: z.enum(["user", "publisher"]).optional(),
});

const loginSchema = z.looseObject({
  email: z.email("Please provide a valid email"),
  password: z.string().min(1, "Password is required"),
});

const resetPasswordSchema = z.looseObject({
  password: z.string().regex(passwordRegex, passwordErrorMessage),
});

const forgotPasswordSchema = z.looseObject({
  email: z.email("Please provide a valid email"),
});

const updateDetailsSchema = z.looseObject({
  name: z.string().trim().min(1, "Name cannot be empty").optional(),
  email: z.email("Please provide a valid email").optional(),
});

const updatePasswordSchema = z.looseObject({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().regex(passwordRegex, passwordErrorMessage),
});

const resetTokenParamsSchema = z.object({
  resettoken: z
    .string()
    .regex(/^[0-9a-fA-F]{40}$/, "Invalid reset token format"),
});

module.exports = {
  registerSchema,
  loginSchema,
  resetPasswordSchema,
  resetTokenParamsSchema,
  forgotPasswordSchema,
  updateDetailsSchema,
  updatePasswordSchema,
};
