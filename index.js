// Thin root compatibility shim for Vercel (@vercel/node), tests, and external imports
const app = require("./src/app");

if (require.main === module) {
  require("./src/server");
}

module.exports = app;
