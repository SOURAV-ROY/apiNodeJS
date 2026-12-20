const { z } = require("zod");

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createReviewSchema = z.looseObject({
  title: z.string().trim().min(1).max(100),
  text: z.string().trim().min(1),
  rating: z.number().min(1).max(10),
  bootcamp: z.string().regex(objectIdRegex, "Invalid ObjectId"),
});

const updateReviewSchema = z.looseObject({
  title: z.string().trim().min(1).max(100).optional(),
  text: z.string().trim().min(1).optional(),
  rating: z.number().min(1).max(10).optional(),
});

module.exports = {
  createReviewSchema,
  updateReviewSchema,
};
