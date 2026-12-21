const { jwtVerify } = require("jose");
const { StatusCodes } = require("http-status-codes");
const asyncHandler = require("./async");
const ErrorResponse = require("../errors/ErrorResponse");
const User = require("../../modules/users/user.model");

const getJwtSecret = () => new TextEncoder().encode(process.env.JWT_SECRET);

// Protect Routes ************************************
exports.protect = asyncHandler(async (req, res, next) => {
  let token;

  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    // Set Token from Bearer token In Header ****************
    token = authHeader.split(" ")[1]?.trim();
  } else if (req.cookies?.token) {
    // Set Token From Cookie ********************************
    token = req.cookies.token;
  }

  // Make sure token exists ***********************************************
  if (!token || !process.env.JWT_SECRET) {
    return next(
      new ErrorResponse(
        "Not Authorized to access this route",
        StatusCodes.UNAUTHORIZED,
      ),
    );
  }

  try {
    // Verify Token using HS256 pinning ************************************
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ["HS256"],
    });

    if (!payload || !payload.id) {
      return next(
        new ErrorResponse(
          "Not Authorized to access this route",
          StatusCodes.UNAUTHORIZED,
        ),
      );
    }

    // Chain .select(...) and .lean() to minimize payload and bypass hydration
    const userQuery = User.findById(payload.id);
    const projectedQuery =
      typeof userQuery?.select === "function"
        ? userQuery.select("_id name email role tokenVersion")
        : userQuery;
    req.user =
      typeof projectedQuery?.lean === "function"
        ? await projectedQuery.lean()
        : await projectedQuery;

    // Defense in Depth: Ensure user account exists in database after JWT signature verification.
    // Prevents JWT Session Orphaning if a user account is deleted while token remains valid.
    if (!req.user) {
      return next(
        new ErrorResponse(
          "Not Authorized to access this route",
          StatusCodes.UNAUTHORIZED,
        ),
      );
    }

    // Revocation check: reject tokens issued before the latest tokenVersion bump
    const currentTokenVersion = req.user.tokenVersion || 0;
    if (
      (payload.tv !== undefined && payload.tv !== currentTokenVersion) ||
      (payload.tv === undefined && currentTokenVersion > 0)
    ) {
      return next(
        new ErrorResponse(
          "Not Authorized to access this route",
          StatusCodes.UNAUTHORIZED,
        ),
      );
    }

    // Defensive assignment with optional chaining to prevent TypeError if _id is undefined
    if (req.user._id) {
      req.user.id = req.user._id?.toString() || req.user.id;
    }

    next();
  } catch (errors) {
    return next(
      new ErrorResponse(
        "Not Authorized to access this route",
        StatusCodes.UNAUTHORIZED,
      ),
    );
  }
});

// Grant Access to specific roles **************************************************
exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(
        new ErrorResponse(
          `User Role ${req.user?.role} is Not Authorized to access this route`,
          StatusCodes.FORBIDDEN,
        ),
      );
    }
    next();
  };
};
