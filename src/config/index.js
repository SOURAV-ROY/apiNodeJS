const config = require("./config.json");
const { loadEnv, REQUIRED_PROD_ENV } = require("./env");

module.exports = {
  config,
  loadEnv,
  REQUIRED_PROD_ENV,
};
