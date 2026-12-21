const { z } = require("zod");

const httpUrlSchema = z
  .url("Please use a valid URL with HTTP or HTTPS")
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "URL must use http or https protocol");

const bootcampSchema = z.looseObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(500),
  website: httpUrlSchema.optional(),
  phone: z.string().max(20).optional(),
  email: z.email("Please provide a valid email").optional(),
  address: z.string().trim().min(1),
  careers: z
    .array(
      z.enum([
        "Web Development",
        "Mobile Development",
        "UI/UX",
        "Data Science",
        "Business",
        "Other",
      ]),
    )
    .min(1, "Please select at least one career"),
  housing: z.boolean().optional(),
  jobAssistance: z.boolean().optional(),
  jobGuarantee: z.boolean().optional(),
  acceptGi: z.boolean().optional(),
});

module.exports = {
  bootcampSchema,
};
