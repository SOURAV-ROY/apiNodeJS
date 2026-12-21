const dotenv = require("dotenv");
const chalk = require("chalk");

const REQUIRED_PROD_ENV = ["SESSION_SECRET", "JWT_SECRET", "MONGO_URI"];

let loaded = false;

const loadEnv = () => {
  dotenv.config({ quiet: true });

  const isProduction = process.env.NODE_ENV === "production";
  const isTest = process.env.NODE_ENV === "test";

  if (isProduction) {
    const missing = REQUIRED_PROD_ENV.filter((key) => !process.env[key]);
    if (missing.length > 0) {
      throw new Error(
        `CRITICAL SECURITY ERROR: Missing required production environment variables: ${missing.join(", ")}`,
      );
    }
    if (!loaded && process.env.SESSION_SECRET.length < 32) {
      console.warn(
        chalk.yellow.bold(
          "SECURITY WARNING: SESSION_SECRET is shorter than 32 characters in production mode; rotate to a 32+ character secret.",
        ),
      );
    }
    if (!loaded && process.env.JWT_SECRET.length < 32) {
      console.warn(
        chalk.yellow.bold(
          "SECURITY WARNING: JWT_SECRET is shorter than 32 characters in production mode; rotate to a 32+ character secret.",
        ),
      );
    }
  } else {
    process.env.SESSION_SECRET =
      process.env.SESSION_SECRET ||
      "dev-session-secret-placeholder-for-testing-only-12345";
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      "dev-jwt-secret-placeholder-for-testing-only-12345";
    process.env.JWT_EXPIRE = process.env.JWT_EXPIRE || "30d";
    process.env.JWT_COOKIE_EXPIRE = process.env.JWT_COOKIE_EXPIRE || "30";
  }

  loaded = true;

  return {
    isProduction,
    isTest,
    isDevelopment: process.env.NODE_ENV === "development",
    port: Number(process.env.PORT) || 5000,
    maxFileUpload: Number(process.env.MAX_FILE_UPLOAD) || 1_000_000,
    corsOrigins: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(",")
          .map((origin) => origin.trim())
          .filter(Boolean)
      : [],
  };
};

module.exports = {
  loadEnv,
  REQUIRED_PROD_ENV,
};
