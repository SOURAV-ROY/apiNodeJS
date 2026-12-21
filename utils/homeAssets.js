const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const { StatusCodes } = require("http-status-codes");

const HOME_DIR = path.join(__dirname, "..", "views", "home");

const MIME_TYPES = {
  "styles.css": "text/css; charset=utf-8",
  "api-spec.js": "text/javascript; charset=utf-8",
  "app.js": "text/javascript; charset=utf-8",
};

const hash8 = (buf) =>
  crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);

const makeEtag = (buf) =>
  `"${crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16)}"`;

const compressVariants = (raw, contentType) => ({
  raw,
  gzip: zlib.gzipSync(raw, { level: 9 }),
  br: zlib.brotliCompressSync(raw, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
    },
  }),
  etag: makeEtag(raw),
  hash: hash8(raw),
  contentType,
});

const loadHomeBundle = () => {
  const assets = new Map();
  const assetHashes = {};

  for (const [name, contentType] of Object.entries(MIME_TYPES)) {
    const raw = fs.readFileSync(path.join(HOME_DIR, name));
    const entry = compressVariants(raw, contentType);
    assets.set(name, entry);
    assetHashes[name] = entry.hash;
  }

  let html = fs.readFileSync(path.join(HOME_DIR, "index.html"), "utf8");
  for (const [name, hash] of Object.entries(assetHashes)) {
    html = html.replace(
      `/docs-assets/${name}`,
      `/docs-assets/${name}?v=${hash}`,
    );
  }
  const indexEntry = compressVariants(
    Buffer.from(html, "utf8"),
    "text/html; charset=utf-8",
  );

  return { indexEntry, assets };
};

const pickEncoding = (acceptEncoding = "") => {
  if (/\bbr\b/i.test(acceptEncoding)) return "br";
  if (/\bgzip\b/i.test(acceptEncoding)) return "gzip";
  return null;
};

const sendCachedEntry = (req, res, entry, cacheControl) => {
  res.setHeader("Cache-Control", cacheControl);
  res.setHeader("ETag", entry.etag);
  res.setHeader("Vary", "Accept-Encoding");
  res.setHeader("Content-Type", entry.contentType);

  const ifNoneMatch = req.headers["if-none-match"];
  if (
    typeof ifNoneMatch === "string" &&
    ifNoneMatch
      .split(",")
      .map((s) => s.trim())
      .includes(entry.etag)
  ) {
    return res.status(StatusCodes.NOT_MODIFIED).end();
  }

  const encoding = pickEncoding(req.headers["accept-encoding"]);
  if (encoding) {
    res.setHeader("Content-Encoding", encoding);
    const body = entry[encoding];
    res.setHeader("Content-Length", body.length);
    return res.status(StatusCodes.OK).send(body);
  }

  res.setHeader("Content-Length", entry.raw.length);
  return res.status(StatusCodes.OK).send(entry.raw);
};

// Build once at module load (warm invocations serve straight from memory with zero disk I/O)
const createHomeDocsHandlers = ({ isProduction = false } = {}) => {
  const bundle = loadHomeBundle();

  const homeHandler = (req, res) => {
    const cacheControl = isProduction
      ? "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400"
      : "no-cache";
    return sendCachedEntry(req, res, bundle.indexEntry, cacheControl);
  };

  const assetHandler = (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return next();
    }
    const assetName = req.path.replace(/^\/+/, "");
    const entry = bundle.assets.get(assetName);
    if (!entry) {
      return next();
    }

    const versionedMatch =
      typeof req.query?.v === "string" && req.query.v === entry.hash;
    const cacheControl =
      isProduction && versionedMatch
        ? "public, max-age=31536000, immutable"
        : isProduction
          ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
          : "no-cache";

    return sendCachedEntry(req, res, entry, cacheControl);
  };

  return { homeHandler, assetHandler, bundle };
};

module.exports = {
  createHomeDocsHandlers,
};
