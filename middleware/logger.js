const chalk = require("chalk");

// @description  -->> Logs Request Console
const logger = (req, res, next) => {
  console.log(
    `${chalk.bgMagenta.bold(req.method)} ${chalk.green(req.protocol)}://${chalk.blueBright(req.get("host") || "")}${chalk.magentaBright(req.originalUrl)}`,
  );
  next();
};

module.exports = logger;
