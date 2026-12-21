const express = require("express");

const {
  getUsers,
  getUser,
  createUser,
  updateUser,
  deleteUser,
} = require("./user.controller");

const { User } = require("../models");

const router = express.Router({ mergeParams: true });

const {
  protect,
  authorize,
  advancedResults,
  validate,
} = require("../../shared/middleware");

const { createUserSchema, updateUserSchema } = require("./user.validator");
const { idSchema, querySchema } = require("../../shared/validators");

router.use(protect);
router.use(authorize("admin"));

const USER_SORT_FIELDS = ["name", "email", "role", "createdAt", "updatedAt"];

router
  .route("/")
  .get(
    validate(querySchema, "query"),
    advancedResults(User, null, { allowedSortFields: USER_SORT_FIELDS }),
    getUsers,
  )
  .post(validate(createUserSchema), createUser);

router
  .route("/:id")
  .get(validate(idSchema, "params"), getUser)
  .put(validate(idSchema, "params"), validate(updateUserSchema), updateUser)
  .delete(validate(idSchema, "params"), deleteUser);

module.exports = router;
