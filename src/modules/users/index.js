const userRoutes = require("./user.routes");
const userController = require("./user.controller");
const userValidator = require("./user.validator");
const User = require("./user.model");

module.exports = {
  userRoutes,
  userController,
  userValidator,
  User,
};
