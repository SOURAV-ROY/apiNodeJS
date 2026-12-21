const reviewRoutes = require("./review.routes");
const reviewController = require("./review.controller");
const reviewValidator = require("./review.validator");
const Review = require("./review.model");

module.exports = {
  reviewRoutes,
  reviewController,
  reviewValidator,
  Review,
};
