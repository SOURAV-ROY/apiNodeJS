const express = require("express");
const {
  getBootcamps,
  getBootcamp,
  createBootcamp,
  updateBootcamp,
  deleteBootcamp,
  getBootcampsInRadius,
  bootcampPhotoUpload,
} = require("../controllers/bootcampsController");

const { Bootcamp } = require("../models");
const {
  advancedResults,
  protect,
  authorize,
  validate,
} = require("../middleware");

// Include other resource routers ****************************************
const courseRouter = require("./coursesRoute");
const reviewRouter = require("./reviewsRoute");

const router = express.Router();

// Validation Middleware **************************************************
const {
  bootcampValidator: { bootcampSchema },
  commonValidator: { idSchema, querySchema, radiusParamsSchema },
} = require("../utils/validators");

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
