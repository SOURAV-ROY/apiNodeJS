const ErrorResponse = require("../utils/ErrorResponse");

const validate =
  (schema, property = "body") =>
  (req, res, next) => {
    const result = schema.safeParse(req[property]);

    if (!result.success) {
      const errors = {};
      for (const issue of result.error.issues) {
        const key = issue.path.length ? issue.path.join(".") : property;
        if (!errors[key]) {
          errors[key] = issue.message;
        }
      }
      return next(new ErrorResponse("Validation Error", 400, errors, property));
    }

    next();
  };

module.exports = validate;
