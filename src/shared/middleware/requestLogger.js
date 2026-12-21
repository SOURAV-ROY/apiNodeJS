const crypto = require("crypto");
const { StatusCodes } = require("http-status-codes");

// Structured request logger — emits JSON similar to error logger
const SENSITIVE =
  /(password|passwd|pwd|token|access_token|secret|ssn|card|cvc|cvv|authorization|cookie|csrf|api[_-]?key)/i;

const redact = (obj) => {
  if (!obj || typeof obj !== "object") return obj;

  const out = Array.isArray(obj) ? [] : {};

  Object.keys(obj).forEach((k) => {
    try {
      const v = obj[k];
      if (SENSITIVE.test(k)) {
        out[k] = "[REDACTED]";
        return;
      }

      if (typeof v === "string") {
        // Truncate very large strings
        out[k] = v.length > 2000 ? v.slice(0, 2000) + "...[TRUNCATED]" : v;
        return;
      }

      // Shallow copy for simple nested objects/arrays
      if (typeof v === "object" && v !== null) {
        out[k] = Array.isArray(v) ? v.slice(0, 20) : "[OBJECT]";
        return;
      }

      out[k] = v;
    } catch (e) {
      out[k] = "[UNSERIALIZABLE]";
    }
  });

  return out;
};

const requestLogger = (req, res, next) => {
  if (process.env.NODE_ENV === "test") return next();

  const start = process.hrtime.bigint();
  const reqHeaders = req.headers || {};
  const requestId =
    reqHeaders["x-request-id"] ||
    (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "unknown");
  if (typeof res.setHeader === "function") {
    res.setHeader("X-Request-Id", requestId);
  }
  let logged = false;

  const onFinish = () => {
    // Prevent duplicate log emission when both 'finish' and 'close' fire
    if (logged) return;
    logged = true;
    res.removeListener("finish", onFinish);
    res.removeListener("close", onFinish);

    try {
      const end = process.hrtime.bigint();
      const durationMs = Number(end - start) / 1e6;

      const statusCode = res.statusCode || 0;
      let level = "info";
      if (statusCode >= StatusCodes.INTERNAL_SERVER_ERROR) level = "error";
      else if (statusCode >= StatusCodes.BAD_REQUEST) level = "warn";

      const reqHeaders = req.headers || {};
      const contentType = (reqHeaders["content-type"] || "").toLowerCase();
      const isMultipart =
        contentType.includes("multipart/form-data") ||
        contentType.includes("application/octet-stream");

      const logEntry = {
        timestamp: new Date().toISOString(),
        level,
        message: `${req.method} ${req.originalUrl}`,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        responseTimeMs: Number(durationMs.toFixed(3)),
        ip:
          req.ip ||
          reqHeaders["x-forwarded-for"] ||
          (req.connection && req.connection.remoteAddress) ||
          null,
        userAgent: req.get && req.get("user-agent"),
        source: requestId,
        params: redact(req.params || {}),
        query: redact(req.query || {}),
        body: isMultipart
          ? "[multipart/form-data or binary]"
          : redact(req.body || {}),
      };

      // Redact sensitive request headers
      const headers = { ...reqHeaders };
      if (headers.authorization) headers.authorization = "[REDACTED]";
      if (headers.cookie) headers.cookie = "[REDACTED]";
      if (headers["set-cookie"]) headers["set-cookie"] = "[REDACTED]";
      if (headers["x-csrf-token"]) headers["x-csrf-token"] = "[REDACTED]";
      if (headers["x-api-key"]) headers["x-api-key"] = "[REDACTED]";
      logEntry.headers = headers;

      // Emit as JSON so ingestion systems can parse it
      if (level === "error") console.error(JSON.stringify(logEntry));
      else console.log(JSON.stringify(logEntry));
    } catch (e) {
      // Avoid throwing from logger
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: "error",
          message: "requestLogger failure",
          error: e.message,
        }),
      );
    }
  };

  res.on("finish", onFinish);
  res.on("close", onFinish);

  next();
};

module.exports = requestLogger;
