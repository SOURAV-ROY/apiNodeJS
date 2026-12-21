const mongoose = require("mongoose");
const chalk = require("chalk");

mongoose.set("strictQuery", false);
mongoose.set("strictPopulate", false);

// Cache connection state across Vercel serverless warm invocations
const cached = global.__mongooseConn || {
  conn: null,
  promise: null,
  url: null,
};
global.__mongooseConn = cached;

const connectDB = async () => {
  let dbURL = process.env.MONGO_URI;

  if (process.env.NODE_ENV === "test") {
    dbURL =
      process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017/bnodeapi_test";
    console.log(chalk.yellow.bold(`Using Test Database: ${dbURL}`));
  }

  if (!dbURL) {
    throw new Error("MongoDB connection URI is not defined");
  }

  // Reuse active connection if already connected to the same URI
  if (
    cached.conn &&
    cached.url === dbURL &&
    mongoose.connection.readyState === 1
  ) {
    return cached.conn;
  }

  // Clear stale cache entries after a disconnect or URI switch
  if (mongoose.connection.readyState === 0 || cached.url !== dbURL) {
    cached.conn = null;
    cached.promise = null;
    cached.url = dbURL;
  }

  if (!cached.promise) {
    const isProd = process.env.NODE_ENV === "production";
    cached.promise = mongoose
      .connect(dbURL, {
        // Serverless-friendly pooling & fast-fail timeouts; disable autoIndex in prod to cut cold-start latency
        maxPoolSize: 10,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
        autoIndex: !isProd,
      })
      .then((connect) => {
        console.log(
          chalk.blue.underline.bold(
            `MongoDB Connected : ${connect.connection.host}/${connect.connection.name}`,
          ),
        );
        return connect;
      });
  }

  try {
    cached.conn = await cached.promise;
    return cached.conn;
  } catch (error) {
    cached.promise = null;
    cached.conn = null;
    console.error("Connection error:", error);
    throw error;
  }
};

module.exports = connectDB;
