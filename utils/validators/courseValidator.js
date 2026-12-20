const { z } = require("zod");

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createCourseSchema = z.looseObject({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  weeks: z.string().trim().min(1),
  tuition: z.number(),
  minimumSkill: z.enum(["beginner", "intermediate", "advanced"]),
  scholarshipsAvailable: z.boolean().optional(),
  bootcamp: z.string().regex(objectIdRegex, "Invalid ObjectId"),
});

const updateCourseSchema = z.looseObject({
  title: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1).optional(),
  weeks: z.string().trim().min(1).optional(),
  tuition: z.number().optional(),
  minimumSkill: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  scholarshipsAvailable: z.boolean().optional(),
});

module.exports = {
  createCourseSchema,
  updateCourseSchema,
};
