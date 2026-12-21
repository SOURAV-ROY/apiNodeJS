const { StatusCodes } = require("http-status-codes");
const ErrorResponse = require("../errors/ErrorResponse");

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
    error = new ErrorResponse("Resource Not Found", StatusCodes.NOT_FOUND);
  }

  // Mongoose Duplicate Key Error ****************************************
  if (err.code === 11000) {
    error = new ErrorResponse(
      "Duplicate field value entered",
      StatusCodes.BAD_REQUEST,
    );
  }

  // Mongoose Validation Error *******************************************
  if (err.name === "ValidationError") {
    const message = Object.values(err.errors).map((val) => val.message);
    error = new ErrorResponse(message, StatusCodes.BAD_REQUEST);
  }

  // Malformed JSON request body
  if (
    err instanceof SyntaxError &&
    (err.status === StatusCodes.BAD_REQUEST ||
      err.statusCode === StatusCodes.BAD_REQUEST) &&
    "body" in err
  ) {
    error = new ErrorResponse("Invalid JSON payload", StatusCodes.BAD_REQUEST);
  }

  // Payload too large (body-parser or express-file upload)
  if (
    err.status === StatusCodes.REQUEST_TOO_LONG ||
    err.statusCode === StatusCodes.REQUEST_TOO_LONG ||
    err.type === "entity.too.large"
  ) {
    error = new ErrorResponse(
      "Payload too large",
      StatusCodes.REQUEST_TOO_LONG,
    );
  }

  const response = {
    success: false,
    error: error.errors || error.message || "Server error",
  };
  if (error.source !== null && error.source !== undefined) {
    response.source = error.source;
  }

  res
    .status(error.statusCode || StatusCodes.INTERNAL_SERVER_ERROR)
    .json(response);
};

module.exports = errorHandler;
