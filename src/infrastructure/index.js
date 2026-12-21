const connectDB = require("./db");
const geocoder = require("./geocoder");
const sendMail = require("./mail");

module.exports = {
  connectDB,
  geocoder,
  sendMail,
};
