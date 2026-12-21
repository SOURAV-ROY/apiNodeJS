const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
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

const { loadEnv } = require("./config");
const connectDB = require("./infrastructure/db");
const {
  globalLimiter,
  requestLogger,
  errorHandler,
} = require("./shared/middleware");
const { createHomeDocsHandlers } = require("./web/home/homeAssets");
const { healthRoutes } = require("./modules/health");
const { authRoutes } = require("./modules/auth");
const { bootcampRoutes } = require("./modules/bootcamps");
const { courseRoutes } = require("./modules/courses");
const { reviewRoutes } = require("./modules/reviews");
const { userRoutes } = require("./modules/users");

// Load & validate environment configuration
const env = loadEnv();
const { isProduction, isTest, isDevelopment, maxFileUpload, corsOrigins } = env;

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
app.use(healthRoutes);

// Pre-compressed, content-hashed home docs portal & static assets (bypass rate limit, sanitizer, logger, session, and CSRF)
const { homeHandler, assetHandler } = createHomeDocsHandlers({ isProduction });
app.get("/", homeHandler);
app.use("/docs-assets", assetHandler);
app.use(
  express.static(path.join(__dirname, "..", "public"), {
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
if (isDevelopment) {
  const morgan = require("morgan");
  app.use(morgan("short"));
}

// Bounded File Uploading ***********************************************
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

// Global Rate Limiting *************************************************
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
if (!isDevelopment) {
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

// Mount Feature Module Routers *****************************************
app.use("/api/v1/bootcamps", requireDb, bootcampRoutes);
app.use("/api/v1/courses", requireDb, courseRoutes);
app.use("/api/v1/auth", requireDb, authRoutes);
app.use("/api/v1/users", requireDb, userRoutes);
app.use("/api/v1/reviews", requireDb, reviewRoutes);

// JSON 404 Handler for unmatched routes ********************************
app.use((req, res) => {
  res.status(StatusCodes.NOT_FOUND).json({
    success: false,
    error: "Route not found",
  });
});

// Error Handler (must remain last) *************************************
app.use(errorHandler);

module.exports = app;
