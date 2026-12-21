const bootcampRoutes = require("./bootcamp.routes");
const bootcampController = require("./bootcamp.controller");
const bootcampValidator = require("./bootcamp.validator");
const Bootcamp = require("./bootcamp.model");

module.exports = {
  bootcampRoutes,
  bootcampController,
  bootcampValidator,
  Bootcamp,
};
