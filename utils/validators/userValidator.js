const { z } = require("zod");

const createUserSchema = z.looseObject({
  name: z.string().trim().min(1),
  email: z.email("Please provide a valid email"),
  password: z.string().min(6),
  role: z.enum(["user", "publisher", "admin"]),
});

const updateUserSchema = z.looseObject({
  name: z.string().trim().min(1).optional(),
  email: z.email("Please provide a valid email").optional(),
  role: z.enum(["user", "publisher", "admin"]).optional(),
});

module.exports = {
  createUserSchema,
  updateUserSchema,
};
