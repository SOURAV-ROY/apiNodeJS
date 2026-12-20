const { jwtVerify } = require("jose");
const asyncHandler = require("./async");
const ErrorResponse = require("../utils/ErrorResponse");
const User = require("../models/UserModel");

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
    return next(new ErrorResponse("Not Authorized to access this route", 401));
  }

  try {
    // Verify Token using HS256 pinning ************************************
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ["HS256"],
    });

    if (!payload || !payload.id) {
      return next(
        new ErrorResponse("Not Authorized to access this route", 401),
      );
    }

    // Chain .lean() to bypass Mongoose document hydration
    // for authentication lookup, reducing memory and CPU overhead.
    const userQuery = User.findById(payload.id);
    req.user =
      typeof userQuery?.lean === "function"
        ? await userQuery.lean()
        : await userQuery;

    // Defense in Depth: Ensure user account exists in database after JWT signature verification.
    // Prevents JWT Session Orphaning if a user account is deleted while token remains valid.
    if (!req.user) {
      return next(
        new ErrorResponse("Not Authorized to access this route", 401),
      );
    }

    // Defensive assignment with optional chaining to prevent TypeError if _id is undefined
    if (req.user._id) {
      req.user.id = req.user._id?.toString() || req.user.id;
    }

    next();
  } catch (errors) {
    return next(new ErrorResponse("Not Authorized to access this route", 401));
  }
});

// Grant Access to specific roles **************************************************
exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(
        new ErrorResponse(
          `User Role ${req.user?.role} is Not Authorized to access this route`,
          403,
        ),
      );
    }
    next();
  };
};
