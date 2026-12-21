const express = require("express");

const {
  getCourses,
  getCourse,
  addCourse,
  updateCourse,
  deleteCourse,
} = require("./course.controller");

const { Course } = require("../models");
const {
  advancedResults,
  protect,
  authorize,
  validate,
} = require("../../shared/middleware");

const router = express.Router({ mergeParams: true });

const {
  createCourseSchema,
  updateCourseSchema,
} = require("./course.validator");
const { idSchema, querySchema } = require("../../shared/validators");

const COURSE_SORT_FIELDS = [
  "title",
  "tuition",
  "weeks",
  "minimumSkill",
  "scholarshipsAvailable",
  "createdAt",
  "updatedAt",
];

router
  .route("/")
  .get(
    validate(querySchema, "query"),
    advancedResults(
      Course,
      {
        path: "bootcamp",
        select: "name description email phone housing",
      },
      { allowedSortFields: COURSE_SORT_FIELDS },
    ),
    getCourses,
  )
  .post(
    protect,
    authorize("admin", "publisher"),
    validate(createCourseSchema),
    addCourse,
  );

router
  .route("/:id")
  .get(validate(idSchema, "params"), getCourse)
  .put(
    protect,
    authorize("admin", "publisher"),
    validate(idSchema, "params"),
    validate(updateCourseSchema),
    updateCourse,
  )
  .delete(
    protect,
    authorize("admin", "publisher"),
    validate(idSchema, "params"),
    deleteCourse,
  );

module.exports = router;
