const mongoSanitize = require("express-mongo-sanitize");

const ALLOWED_OPERATORS = new Set(["gt", "gte", "lt", "lte", "in"]);
const BLOCKED_SELECT_FIELDS = new Set([
  "password",
  "resetPasswordToken",
  "resetPasswordExpire",
]);
const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

// Convert only nested filter operator keys (e.g. tuition[lte]=10000 -> { tuition: { $lte: "10000" } }).
// String values are never rewritten.
const transformFilterOperators = (value, depth = 0) => {
  if (Array.isArray(value)) {
    return value.map((item) => transformFilterOperators(item, depth));
  }

  if (value && typeof value === "object") {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (PROTOTYPE_KEYS.has(key)) continue;
      const nextKey = depth > 0 && ALLOWED_OPERATORS.has(key) ? `$${key}` : key;
      out[nextKey] = transformFilterOperators(val, depth + 1);
    }
    return out;
  }

  return value;
};

const advancedResults =
  (model, populate, options = {}) =>
  async (req, res, next) => {
    const allowedSortFields = Array.isArray(options.allowedSortFields)
      ? new Set(options.allowedSortFields)
      : null;
    const defaultSort = options.defaultSort || "-createdAt";

    let query;

    // Copy req.query ****************************************************
    const reqQuery = { ...req.query };

    // Sanitize reqQuery in-place to remove MongoDB operators (e.g. $where, $gt)
    mongoSanitize.sanitize(reqQuery);

    // Fields to exclude **************************************************
    const removeField = ["select", "sort", "page", "limit"];
    removeField.forEach((param) => delete reqQuery[param]);

    // Transform allowed comparison operator keys without mutating string values
    const parsedQuery = transformFilterOperators(reqQuery);

    // Finding Resource *************************************************
    query = model.find(parsedQuery);

    // Select Fields ****************************************************
    if (req.query.select && typeof req.query.select === "string") {
      const fields = req.query.select
        .split(",")
        .map((field) => field.trim())
        .filter((field) => {
          // Prevent callers from pulling select:false or sensitive fields (e.g. +password, password)
          if (!field || field.startsWith("+")) return false;
          if (field.startsWith("-")) return true;
          return !BLOCKED_SELECT_FIELDS.has(field);
        })
        .join(" ");

      if (fields) {
        query = query.select(fields);
      }
    }

    // Sort Fields (restricted to allowedSortFields when configured) ****
    if (req.query.sort && typeof req.query.sort === "string") {
      const sortTokens = req.query.sort
        .split(",")
        .map((token) => token.trim())
        .filter((token) => {
          if (!token) return false;
          const bare = token.replace(/^-/, "");
          if (BLOCKED_SELECT_FIELDS.has(bare)) return false;
          return allowedSortFields ? allowedSortFields.has(bare) : true;
        });

      query = query.sort(
        sortTokens.length ? sortTokens.join(" ") : defaultSort,
      );
    } else {
      query = query.sort(defaultSort);
    }

    // Pagination (safely clamped: page >= 1, 1 <= limit <= 50) **********
    const parsedPage = parseInt(req.query.page, 10);
    const page =
      Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
    const parsedLimit = parseInt(req.query.limit, 10);
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit >= 1
        ? Math.min(parsedLimit, 50)
        : 5;

    const startIndex = (page - 1) * limit;
    const endIndex = page * limit;

    query = query.skip(startIndex).limit(limit);

    if (populate) {
      query = query.populate(populate);
    }

    // Chain .lean() once to bypass Mongoose document hydration for read-only paginated results
    query = query.lean();

    // Use O(1) estimatedDocumentCount() when no filters are supplied
    const countPromise =
      Object.keys(parsedQuery).length === 0 &&
      typeof model.estimatedDocumentCount === "function"
        ? model.estimatedDocumentCount()
        : model.countDocuments(parsedQuery);

    // Execute total count and main query concurrently via Promise.all
    const [total, results] = await Promise.all([countPromise, query]);

    // Pagination Result ************************************************
    const pagination = {};

    if (endIndex < total) {
      pagination.next = {
        page: page + 1,
        limit,
      };
    }
    if (startIndex > 0) {
      pagination.prev = {
        page: page - 1,
        limit,
      };
    }

    const totalPages = Math.ceil(total / limit);

    res.advancedResults = {
      success: true,
      total,
      totalPages,
      count: results.length,
      pagination,
      data: results,
    };

    next();
  };

module.exports = advancedResults;
