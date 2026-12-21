const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const mongoSanitize = require("express-mongo-sanitize");
const helmet = require("helmet");
const compression = require("compression");
const hpp = require("hpp");
const cors = require("cors");
const lusca = require("lusca");
const session = require("express-session");
const connectMongo = require("connect-mongo");
const MongoStore =
  connectMongo.default || connectMongo.MongoStore || connectMongo;
const chalk = require("chalk");
const cookieParser = require("cookie-parser");
const fileUpload = require("express-fileupload");
const { StatusCodes } = require("http-status-codes");

// Internal Imports *****************************************************
const { globalLimiter, requestLogger, errorHandler } = require("./middleware");
const connectDB = require("./db");
const { createHomeDocsHandlers } = require("./utils/homeAssets");
const {
  bootcampsRoute,
  coursesRoute,
  authRoute,
  usersRoute,
  reviewsRoute,
} = require("./routes");

// Load env vars ********************************************************
dotenv.config({ quiet: true });

// Consolidated environment secret validation & non-production fallbacks
const REQUIRED_PROD_ENV = ["SESSION_SECRET", "JWT_SECRET", "MONGO_URI"];
const isProduction = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";

if (isProduction) {
  const missing = REQUIRED_PROD_ENV.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(
      `CRITICAL SECURITY ERROR: Missing required production environment variables: ${missing.join(", ")}`,
    );
  }
  if (process.env.SESSION_SECRET.length < 32) {
    console.warn(
      chalk.yellow.bold(
        "SECURITY WARNING: SESSION_SECRET is shorter than 32 characters in production mode; rotate to a 32+ character secret.",
      ),
    );
  }
  if (process.env.JWT_SECRET.length < 32) {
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

// Start a single cached DB connection promise outside tests (reused by MongoStore & serverless warm invocations)
const dbConnectPromise = !isTest ? connectDB() : null;
if (dbConnectPromise) {
  dbConnectPromise
    .then(() => {
      console.log(chalk.bgGreen.bold("Connected to MongoDB"));
    })
    .catch((err) => {
      console.error(
        chalk.bgRed.bold(`MongoDB startup connection error: ${err.message}`),
      );
    });
}

const app = express();

// Trust one reverse proxy hop (safe for Vercel / reverse proxy deployments)
app.set("trust proxy", 1);

// Set Security Headers & Response Compression **************************
app.use(helmet());
app.use(compression());

// Configurable CORS Allowlist ******************************************
const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  : [];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser / same-origin requests with no Origin header (curl, Supertest, server-to-server)
    if (!origin) return callback(null, true);
    if (corsOrigins.length > 0) {
      return callback(null, corsOrigins.includes(origin));
    }
    if (!isProduction) return callback(null, true);
    // Deny cross-origin browser requests in production when CORS_ORIGIN is unset
    return callback(null, false);
  },
  credentials: true,
  optionsSuccessStatus: StatusCodes.OK,
};
app.use(cors(corsOptions));

// Liveness & Readiness Probes (bypass rate limit, logger, and session) *
const DB_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

app.get("/health", (req, res) => {
  res.status(StatusCodes.OK).json({
    success: true,
    status: "ok",
    db: DB_STATES[mongoose.connection.readyState] || "unknown",
  });
});

app.get("/ready", (req, res) => {
  const readyState = mongoose.connection.readyState;
  const db = DB_STATES[readyState] || "unknown";
  const isReady = readyState === 1;
  res.status(isReady ? StatusCodes.OK : StatusCodes.SERVICE_UNAVAILABLE).json({
    success: isReady,
    status: isReady ? "ready" : "not_ready",
    db,
  });
});

// Pre-compressed, content-hashed home docs portal & static assets (bypass rate limit, sanitizer, logger, session, and CSRF)
const { homeHandler, assetHandler } = createHomeDocsHandlers({ isProduction });
app.get("/", homeHandler);
app.use("/docs-assets", assetHandler);
app.use(
  express.static(path.join(__dirname, "public"), {
    maxAge: isProduction ? "1d" : 0,
  }),
);

// Body Parser (explicit payload limit) *********************************
app.use(express.json({ limit: "100kb" }));

// Cookie Parser ********************************************************
app.use(cookieParser());

// Structured Request Logger (skips NODE_ENV === "test") ****************
app.use(requestLogger);

// Dev HTTP access log (lazy-loaded so production cold starts skip morgan)
if (process.env.NODE_ENV === "development") {
  const morgan = require("morgan");
  app.use(morgan("short"));
}

// Bounded File Uploading ***********************************************
const maxFileUpload = Number(process.env.MAX_FILE_UPLOAD) || 1_000_000;
app.use(
  fileUpload({
    limits: { fileSize: maxFileUpload },
    abortOnLimit: true,
    useTempFiles: false,
    limitHandler: (req, res) => {
      res.status(StatusCodes.REQUEST_TOO_LONG).json({
        success: false,
        error: `Please upload an image less than ${maxFileUpload} bytes`,
      });
    },
  }),
);

// Sanitize Data (Express 5 compatible in-place NoSQL injection protection)
app.use((req, res, next) => {
  if (req.body) mongoSanitize.sanitize(req.body);
  if (req.params) mongoSanitize.sanitize(req.params);
  if (req.query) mongoSanitize.sanitize(req.query);
  next();
});

// Global Rate Limiting (centralized in middleware/rateLimiter.js) ******
app.use(globalLimiter);

// Prevent HTTP param pollution *****************************************
app.use(hpp());

// Session configuration (reuses Mongoose client pool outside test)
const sessionSecret = process.env.SESSION_SECRET;
const sessionOptions = {
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  proxy: true,
  cookie: {
    secure: isProduction,
    httpOnly: true,
    maxAge: 14 * 24 * 60 * 60 * 1000, // 14 days
  },
};

if (
  (!isTest || process.env.TEST_USE_MONGO_STORE === "true") &&
  process.env.MONGO_URI
) {
  const baseConnectPromise = dbConnectPromise || connectDB();
  const clientPromise = baseConnectPromise.then((conn) =>
    conn && conn.connection && typeof conn.connection.getClient === "function"
      ? conn.connection.getClient()
      : null,
  );
  // Avoid unhandled rejection warnings if initial DB connection fails before session use
  clientPromise.catch(() => {});

  sessionOptions.store = MongoStore.create({
    clientPromise,
    collectionName: "sessions",
    ttl: 14 * 24 * 60 * 60, // 14 days
    autoRemove: "native",
    crypto: {
      secret: sessionSecret,
    },
  });
}

app.use(session(sessionOptions));

// CSRF Protection ******************************************************
if (process.env.NODE_ENV !== "development") {
  app.use(lusca.csrf());
}

// Ensure cached DB connection is ready on API routes in serverless cold starts
const requireDb = (req, res, next) => {
  if (
    isTest ||
    !process.env.MONGO_URI ||
    mongoose.connection.readyState === 1 ||
    (req.baseUrl === "/api/v1/auth" && req.path === "/csrf-token")
  ) {
    return next();
  }
  connectDB()
    .then(() => next())
    .catch(next);
};

// Mount Routers ********************************************************
app.use("/api/v1/bootcamps", requireDb, bootcampsRoute);
app.use("/api/v1/courses", requireDb, coursesRoute);
app.use("/api/v1/auth", requireDb, authRoute);
app.use("/api/v1/users", requireDb, usersRoute);
app.use("/api/v1/reviews", requireDb, reviewsRoute);

// JSON 404 Handler for unmatched routes ********************************
app.use((req, res) => {
  res.status(StatusCodes.NOT_FOUND).json({
    success: false,
    error: "Route not found",
  });
});

// Error Handler (must remain last) *************************************
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(
      chalk.green.bold.inverse(
        `Server Running in ${process.env.NODE_ENV} Mode on Port ${PORT}`,
      ),
    );
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(
      chalk.yellow(`${signal} received. Starting graceful shutdown...`),
    );

    const forceTimer = setTimeout(() => {
      console.error(chalk.bgRed.bold("Forcefully shutting down after timeout"));
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    server.close(async (err) => {
      if (err) {
        console.error(chalk.bgRed.bold(`Server close error: ${err.message}`));
        process.exit(1);
      }

      try {
        if (mongoose.connection.readyState !== 0) {
          await mongoose.connection.close(false);
        }
        process.exit(exitCode);
      } catch (dbErr) {
        console.error(
          chalk.bgRed.bold(`MongoDB close error: ${dbErr.message}`),
        );
        process.exit(1);
      }
    });
  };

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM", 0));
  process.on("SIGINT", () => gracefulShutdown("SIGINT", 0));
  process.on("unhandledRejection", (error) => {
    console.error(
      chalk.bgRed.bold(`Unhandled Rejection: ${error?.message || error}`),
    );
    gracefulShutdown("unhandledRejection", 1);
  });
}

module.exports = app;
