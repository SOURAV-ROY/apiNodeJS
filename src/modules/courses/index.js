const courseRoutes = require("./course.routes");
const courseController = require("./course.controller");
const courseValidator = require("./course.validator");
const Course = require("./course.model");

module.exports = {
  courseRoutes,
  courseController,
  courseValidator,
  Course,
};
