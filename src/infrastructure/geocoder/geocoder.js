const chalk = require("chalk");
const NodeGeocoder = require("node-geocoder");
const { StatusCodes } = require("http-status-codes");

const options = {
  provider: process.env.GEOCODER_PROVIDER,
  httpAdapter: "https",
  apiKey: process.env.GEOCODER_API_KEY,
  formatter: null,
};

if (process.env.NODE_ENV !== "test") {
  console.log(`Geocoder initialized with provider: ${options.provider}`);
}

const geocoder = NodeGeocoder(options);

// Providers such as LocationIQ rate limit aggressively, which makes a burst of
// geocode calls (e.g. seeding) return zero results. Serialize calls and retry.
const REQUEST_GAP_MS = 600;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 5000;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const CACHE_MAX_ENTRIES = 500;

// Failures worth retrying: rate limits, timeouts, gateway/server errors and
// transient socket/DNS problems. Anything else is permanent.
// Note: 425 (Too Early) is not exported by http-status-codes@2.3.0
const TRANSIENT_STATUS = new Set([
  StatusCodes.REQUEST_TIMEOUT,
  425,
  StatusCodes.TOO_MANY_REQUESTS,
  StatusCodes.INTERNAL_SERVER_ERROR,
  StatusCodes.BAD_GATEWAY,
  StatusCodes.SERVICE_UNAVAILABLE,
  StatusCodes.GATEWAY_TIMEOUT,
]);
const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "ENETUNREACH",
]);

let queue = Promise.resolve();
const geocodeCache = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const retryDelay = (attempt) =>
  Math.min(REQUEST_GAP_MS * attempt, MAX_RETRY_DELAY_MS);

const withTimeout = (promise, ms) => {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Geocode request timed out after ${ms}ms`);
      err.code = "ETIMEDOUT";
      reject(err);
    }, ms);
    if (typeof timer.unref === "function") timer.unref();
  });
  return Promise.race([promise, timeoutPromise]).finally(() =>
    clearTimeout(timer),
  );
};

const getCached = (key) => {
  const entry = geocodeCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    geocodeCache.delete(key);
    return null;
  }
  // Refresh insertion order for simple LRU behavior
  geocodeCache.delete(key);
  geocodeCache.set(key, entry);
  return entry.value;
};

const setCached = (key, value) => {
  if (geocodeCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = geocodeCache.keys().next().value;
    geocodeCache.delete(oldestKey);
  }
  geocodeCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
};

const isTransient = (error) => {
  if (!error) return false;

  const status =
    error.status ??
    error.statusCode ??
    (error.response && error.response.status);
  if (typeof status === "number") return TRANSIENT_STATUS.has(status);

  return typeof error.code === "string" && TRANSIENT_CODES.has(error.code);
};

const geocode = (address) => {
  const normalizedKey =
    typeof address === "string" ? address.trim().toLowerCase() : "";

  if (normalizedKey) {
    const cached = getCached(normalizedKey);
    if (cached) {
      return Promise.resolve(cached);
    }
  }

  const task = queue.then(async () => {
    // Re-check cache in case an earlier queued call populated the same key
    if (normalizedKey) {
      const cached = getCached(normalizedKey);
      if (cached) return cached;
    }

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let results;

      try {
        results = await withTimeout(
          geocoder.geocode(address),
          REQUEST_TIMEOUT_MS,
        );
      } catch (error) {
        // Permanent errors (and exhausted transient retries) are surfaced as
        // distinct failures instead of being turned into an empty result.
        if (!isTransient(error) || attempt >= MAX_ATTEMPTS) {
          throw error;
        }

        console.warn(
          chalk.yellow(
            `Geocode attempt ${attempt}/${MAX_ATTEMPTS} failed (${
              error.code || error.status || error.message
            }) for "${address}" -> retrying`,
          ),
        );
        await sleep(retryDelay(attempt));
        continue;
      }

      if (results && results.length) {
        if (normalizedKey) {
          setCached(normalizedKey, results);
        }
        // Hold the gap before releasing the queue so the next queued request
        // cannot start sooner than REQUEST_GAP_MS after this one.
        await sleep(REQUEST_GAP_MS);
        return results;
      }

      if (attempt < MAX_ATTEMPTS) {
        console.warn(
          chalk.yellow(
            `Geocode attempt ${attempt}/${MAX_ATTEMPTS} returned no result for "${address}"`,
          ),
        );
        await sleep(retryDelay(attempt));
      }
    }

    return [];
  });

  queue = task.catch(() => {});
  return task;
};

const clearGeocodeCache = () => {
  geocodeCache.clear();
};

module.exports = { geocode, clearGeocodeCache };
