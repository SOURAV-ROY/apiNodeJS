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
    cached.promise = mongoose.connect(dbURL).then((connect) => {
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
