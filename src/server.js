const mongoose = require("mongoose");
const chalk = require("chalk");
const app = require("./app");

const PORT = Number(process.env.PORT) || 5000;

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
      console.error(chalk.bgRed.bold(`MongoDB close error: ${dbErr.message}`));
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

module.exports = server;
