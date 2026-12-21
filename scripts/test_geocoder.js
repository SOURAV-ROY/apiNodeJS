const chalk = require("chalk");
const dotenv = require("dotenv");
const path = require("path");

// Load env vars BEFORE requiring geocoder
dotenv.config({ path: path.join(__dirname, "../.env"), quiet: true });

const geocoder = require("../src/infrastructure/geocoder");

// const address = "New York, NY";
const address = "Dhaka, Bangladesh";

console.log(`Testing geocoder with provider: ${process.env.GEOCODER_PROVIDER}`);
const apiKey = process.env.GEOCODER_API_KEY;
console.log(`API Key is ${apiKey ? "configured" : "not configured"}`);

async function testGeocoder() {
  try {
    const loc = await geocoder.geocode(address);
    console.log("Raw location result:", JSON.stringify(loc, null, 2));
    if (!loc || loc.length === 0) {
      console.log(chalk.yellow.inverse("Geocoding returned empty results."));
      process.exit(1);
    }
    console.log(chalk.green.inverse("Geocoding Success:"));
    console.log(loc);
    process.exit(0);
  } catch (err) {
    console.log(chalk.red.inverse("Geocoding Failed:"));
    console.error("Error details:", JSON.stringify(err, null, 2));
    console.error("Error message:", err.message);
    process.exit(1);
  }
}

testGeocoder();
