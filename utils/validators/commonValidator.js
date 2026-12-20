const { z } = require("zod");

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const idSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid ObjectId"),
});

const querySchema = z.looseObject({
  select: z.string().optional(),
  sort: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).optional(),
});

const radiusParamsSchema = z.object({
  zipcode: z.string().trim().min(1, "Zipcode is required").max(20),
  distance: z.coerce
    .number()
    .finite("Distance must be a finite number")
    .positive("Distance must be greater than 0")
    .max(12500, "Distance cannot exceed 12500 miles"),
});

module.exports = {
  idSchema,
  querySchema,
  radiusParamsSchema,
};
