const ErrorResponse = require("../utils/ErrorResponse");

const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;

  // Log for Elastic APM / Grafana (stack stays server-side only)
  const logEntry = {
    timestamp: new Date().toISOString(),
    level: "error",
    message: err.message,
    name: err.name,
    code: err.code,
    stack: err.stack,
    path: req.originalUrl,
    method: req.method,
    ip: req.ip,
    source: err.source || "unknown",
    validationErrors: err.errors || null,
  };

  console.error(JSON.stringify(logEntry));

  if (err.name === "CastError") {
    error = new ErrorResponse("Resource Not Found", 404);
  }

  // Mongoose Duplicate Key Error ****************************************
  if (err.code === 11000) {
    error = new ErrorResponse("Duplicate field value entered", 400);
  }

  // Mongoose Validation Error *******************************************
  if (err.name === "ValidationError") {
    const message = Object.values(err.errors).map((val) => val.message);
    error = new ErrorResponse(message, 400);
  }

  // Malformed JSON request body
  if (
    err instanceof SyntaxError &&
    (err.status === 400 || err.statusCode === 400) &&
    "body" in err
  ) {
    error = new ErrorResponse("Invalid JSON payload", 400);
  }

  // Payload too large (body-parser or express-fileupload)
  if (
    err.status === 413 ||
    err.statusCode === 413 ||
    err.type === "entity.too.large"
  ) {
    error = new ErrorResponse("Payload too large", 413);
  }

  const response = {
    success: false,
    error: error.errors || error.message || "Server error",
  };
  if (error.source !== null && error.source !== undefined) {
    response.source = error.source;
  }

  res.status(error.statusCode || 500).json(response);
};

module.exports = errorHandler;
