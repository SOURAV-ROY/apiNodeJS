const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "../..");
const CONSUMER_PATTERN =
  /[\\/]src[\\/](app|server)\.js$|[\\/]src[\\/]config[\\/]|[\\/]src[\\/]modules[\\/].*\.(controller|routes|validator)\.js$|[\\/]src[\\/]modules[\\/][^\\/]+[\\/]index\.js$|[\\/]src[\\/]shared[\\/]|[\\/]src[\\/]infrastructure[\\/]|[\\/]src[\\/]web[\\/]home[\\/]homeAssets\.js$|[\\/]scripts[\\/]seeder\.js$|[\\/]index\.js$/;

const originals = new Map();
let teardownRegistered = false;

const invalidateConsumers = (skipActiveMocks = true) => {
  for (const key of Object.keys(require.cache)) {
    if (skipActiveMocks && originals.has(key)) continue;
    if (!key.startsWith(REPO_ROOT)) continue;
    if (key.includes(`${path.sep}node_modules${path.sep}`)) continue;
    if (key.includes(`${path.sep}tests${path.sep}`)) continue;
    if (/\.model\.js$/i.test(key)) continue;
    if (CONSUMER_PATTERN.test(key)) {
      delete require.cache[key];
    }
  }
};

const restoreCjsMocks = () => {
  for (const [key, prev] of originals.entries()) {
    if (prev === undefined) {
      delete require.cache[key];
    } else {
      require.cache[key] = prev;
    }
  }
  originals.clear();
  invalidateConsumers();
  teardownRegistered = false;
};

const mockCjs = (callerFilename, request, factory) => {
  const callerDir = path.dirname(callerFilename);
  const resolved = require.resolve(request, { paths: [callerDir] });

  if (!originals.has(resolved)) {
    originals.set(resolved, require.cache[resolved]);
  }

  const getActual = () => {
    const prev = originals.get(resolved);
    if (prev) return prev.exports;
    const saved = require.cache[resolved];
    delete require.cache[resolved];
    try {
      return require(resolved);
    } finally {
      if (saved) require.cache[resolved] = saved;
    }
  };

  const mockedExports =
    typeof factory === "function" ? factory(getActual) : factory;

  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports: mockedExports,
  };

  // Force consumers under src/, scripts/seeder.js, and index.js to re-bind against the mock
  invalidateConsumers(true);

  if (!teardownRegistered && typeof afterAll === "function") {
    teardownRegistered = true;
    afterAll(restoreCjsMocks);
  }

  return mockedExports;
};

const resetCjsConsumers = () => {
  invalidateConsumers();
};

module.exports = { mockCjs, restoreCjsMocks, resetCjsConsumers };
