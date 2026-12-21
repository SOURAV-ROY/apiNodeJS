const {
  registerSchema,
  resetPasswordSchema,
  updatePasswordSchema,
} = require("../../src/modules/auth/auth.validator");

describe("Password Complexity Validation", () => {
  const validUser = {
    name: "John Doe",
    email: "john@example.com",
  };

  it("should accept strong passwords with uppercase, lowercase, digit, and special char", () => {
    const validPasswords = [
      "P@ssword123",
      "S3cur3!Pass",
      "Complex#1Pass",
      "Strong$9Key",
    ];

    validPasswords.forEach((password) => {
      const regResult = registerSchema.safeParse({
        ...validUser,
        password,
      });
      expect(regResult.success).toBe(true);

      const resetResult = resetPasswordSchema.safeParse({ password });
      expect(resetResult.success).toBe(true);

      const updateResult = updatePasswordSchema.safeParse({
        currentPassword: "OldPassword123!",
        newPassword: password,
      });
      expect(updateResult.success).toBe(true);
    });
  });

  it("should reject passwords that lack uppercase, lowercase, digit, or special char", () => {
    const weakPasswords = [
      "password123!", // Missing uppercase
      "PASSWORD123!", // Missing lowercase
      "Password!", // Missing digit
      "Password123", // Missing special character
      "P1!", // Too short (< 6 chars)
    ];

    weakPasswords.forEach((password) => {
      const regResult = registerSchema.safeParse({
        ...validUser,
        password,
      });
      expect(regResult.success).toBe(false);

      const resetResult = resetPasswordSchema.safeParse({ password });
      expect(resetResult.success).toBe(false);

      const updateResult = updatePasswordSchema.safeParse({
        currentPassword: "OldPassword123!",
        newPassword: password,
      });
      expect(updateResult.success).toBe(false);
    });
  });
});
