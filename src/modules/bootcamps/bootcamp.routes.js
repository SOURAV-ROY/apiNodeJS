const express = require("express");
const {
  getBootcamps,
  getBootcamp,
  createBootcamp,
  updateBootcamp,
  deleteBootcamp,
  getBootcampsInRadius,
  bootcampPhotoUpload,
} = require("./bootcamp.controller");

const { Bootcamp } = require("../models");
const {
  advancedResults,
  protect,
  authorize,
  validate,
} = require("../../shared/middleware");

// Include other resource routers ****************************************
const courseRouter = require("../courses/course.routes");
const reviewRouter = require("../reviews/review.routes");

const router = express.Router();

// Validation Middleware **************************************************
const { bootcampSchema } = require("./bootcamp.validator");
const {
  idSchema,
  querySchema,
  radiusParamsSchema,
} = require("../../shared/validators");

// Re-route into other resource routers ***********************************
router.use("/:bootcampId/courses", courseRouter);
router.use("/:bootcampId/reviews", reviewRouter);

router.get(
  "/radius/:zipcode/:distance",
  validate(radiusParamsSchema, "params"),
  validate(querySchema, "query"),
  getBootcampsInRadius,
);

const BOOTCAMP_SORT_FIELDS = [
  "name",
  "averageCost",
  "averageRating",
  "createdAt",
  "updatedAt",
  "housing",
  "jobAssistance",
  "jobGuarantee",
  "acceptGi",
];

router.get(
  "/",
  validate(querySchema, "query"),
  advancedResults(Bootcamp, "courses", {
    allowedSortFields: BOOTCAMP_SORT_FIELDS,
  }),
  getBootcamps,
);

router.post(
  "/",
  protect,
  authorize("admin", "publisher"),
  validate(bootcampSchema),
  createBootcamp,
);

router.get("/:id", validate(idSchema, "params"), getBootcamp);

router.put(
  "/:id",
  protect,
  authorize("admin", "publisher"),
  validate(idSchema, "params"),
  validate(bootcampSchema),
  updateBootcamp,
);

router.delete(
  "/:id",
  protect,
  authorize("admin", "publisher"),
  validate(idSchema, "params"),
  deleteBootcamp,
);

router.put(
  "/:id/photo",
  protect,
  authorize("admin", "publisher"),
  validate(idSchema, "params"),
  bootcampPhotoUpload,
);

module.exports = router;
