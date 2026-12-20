const fs = require("fs");
const path = require("path");
const slugify = require("slugify");
const { ErrorResponse, geocoder } = require("../utils");
const { asyncHandler } = require("../middleware");
const { Bootcamp } = require("../models");

const BOOTCAMP_MUTABLE_FIELDS = [
  "name",
  "description",
  "website",
  "phone",
  "email",
  "address",
  "careers",
  "housing",
  "jobAssistance",
  "jobGuarantee",
  "acceptGi",
];

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

const ALLOWED_IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
]);

const pickAllowedFields = (source, allowedFields) => {
  const result = {};
  if (!source || typeof source !== "object") {
    return result;
  }
  for (const field of allowedFields) {
    if (source[field] !== undefined) {
      result[field] = source[field];
    }
  }
  return result;
};

const buildLocationFromGeocode = (entry) => ({
  type: "Point",
  coordinates: [entry.longitude, entry.latitude],
  formattedAddress: entry.formattedAddress,
  street: entry.streetName,
  city: entry.city,
  state: entry.stateCode,
  zipcode: entry.zipcode,
  country: entry.countryCode,
});

// @description     Get all bootcamps
// @route           GET /api/v1/bootcamps
// @access          Public
exports.getBootcamps = asyncHandler(async (req, res, next) => {
  res.status(200).json(res.advancedResults);
});

// @description     Get single bootcamp
// @route           GET /api/v1/bootcamps/:id
// @access          Public
exports.getBootcamp = asyncHandler(async (req, res, next) => {
  const bootcampId = req.params.id;
  // Use .lean() on read-only query to bypass Mongoose document hydration
  const bootcamp = await Bootcamp.findById(bootcampId).lean();
  if (!bootcamp) {
    return next(
      new ErrorResponse(`Bootcamp not found with id ${req.params.id}`, 404),
    );
  }
  res.status(200).json({ success: true, data: bootcamp });
});

// @description     Create new bootcamp
// @route           POST /api/v1/bootcamps
// @access          Private
exports.creteBootcamp = asyncHandler(async (req, res, next) => {
  // Select only _id and chain .lean() to check existence without hydrating full document
  const publishedBootcamp = await Bootcamp.findOne({ user: req.user.id })
    .select("_id")
    .lean();

  if (publishedBootcamp && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `The User with ${req.user.id} Already Published a Bootcamp`,
        400,
      ),
    );
  }

  // Prevent mass assignment: whitelist editable fields and force ownership to authenticated user ID
  const bootcampData = pickAllowedFields(req.body, BOOTCAMP_MUTABLE_FIELDS);
  bootcampData.user = req.user.id;

  const bootcamp = await Bootcamp.create(bootcampData);

  res.status(201).json({
    success: true,
    data: bootcamp,
  });
});

// @description     Update bootcamp
// @route           PUT /api/v1/bootcamps/:id
// @access          Private
exports.updateBootcamp = asyncHandler(async (req, res, next) => {
  const bootcampId = req.params.id;
  // Chain .select("user").lean() to retrieve only required user field for ownership check
  let bootcamp = await Bootcamp.findById(bootcampId).select("user").lean();

  if (!bootcamp) {
    return next(
      new ErrorResponse(`Bootcamp not found with id ${req.params.id}`, 404),
    );
  }

  // Make sure user is bootcamp owner or admin
  if (bootcamp.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} Is Not Authorized to Update The Bootcamp`,
        403,
      ),
    );
  }

  // Prevent ownership transfer and mass assignment
  if (req.body && typeof req.body === "object") {
    delete req.body.user;
  }
  const updateData = pickAllowedFields(req.body, BOOTCAMP_MUTABLE_FIELDS);

  // findByIdAndUpdate bypasses pre("save") hooks, so regenerate slug and re-geocode here
  if (typeof updateData.name === "string" && updateData.name.trim()) {
    updateData.name = updateData.name.trim();
    updateData.slug = slugify(updateData.name, { lower: true });
  }

  if (typeof updateData.address === "string" && updateData.address.trim()) {
    const trimmedAddress = updateData.address.trim();
    updateData.address = trimmedAddress;
    try {
      const loc = await geocoder.geocode(trimmedAddress);
      if (loc && loc.length) {
        updateData.location = buildLocationFromGeocode(loc[0]);
        delete updateData.address;
      } else {
        console.warn(`Geocode returned no result for: ${trimmedAddress}`);
      }
    } catch (error) {
      // Fail-open on geocoder outage: keep raw address so update still succeeds
      console.warn(
        `Geocode failed for: ${trimmedAddress}`,
        error?.message || error,
      );
    }
  }

  bootcamp = await Bootcamp.findByIdAndUpdate(bootcampId, updateData, {
    new: true,
    runValidators: true,
  });

  if (!bootcamp) {
    return next(
      new ErrorResponse(`Bootcamp not found with id ${req.params.id}`, 404),
    );
  }

  res.status(200).json({ success: true, data: bootcamp });
});

// @description     Delete bootcamp
// @route           DELETE /api/v1/bootcamps/:id
// @access          Private
exports.deleteBootcamp = asyncHandler(async (req, res, next) => {
  const bootcamp = await Bootcamp.findById(req.params.id);

  if (!bootcamp) {
    return next(
      new ErrorResponse(`Bootcamp not found with id ${req.params.id}`, 404),
    );
  }

  // Make sure user is bootcamp owner or admin
  if (bootcamp.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} -> ${req.user.name} Is Not Authorized to Delete The Bootcamp`,
        403,
      ),
    );
  }

  // Document deleteOne triggers cascade delete for courses and reviews
  await bootcamp.deleteOne();

  res.status(200).json({ success: true, data: {} });
});

// @description     Get bootcamps within a radius
// @route           GET /api/v1/bootcamps/radius/:zipcode/:distance
// @access          Public
exports.getBootcampsInRadius = asyncHandler(async (req, res, next) => {
  const { zipcode, distance } = req.params;

  // Get latitude / longitude from geocoder
  const loc = await geocoder.geocode(zipcode);
  if (!loc || !loc.length) {
    return next(
      new ErrorResponse(
        `No location found for provided zipcode ${zipcode}`,
        404,
      ),
    );
  }

  const latitude = loc[0].latitude;
  const longitude = loc[0].longitude;

  // Calc radius using radians: divide distance by radius of Earth (3963 miles / 6378 km)
  const radius = distance / 3963;

  const bootcamps = await Bootcamp.find({
    location: {
      $geoWithin: { $centerSphere: [[longitude, latitude], radius] },
    },
  }).lean();
  res.status(200).json({
    success: true,
    count: bootcamps.length,
    data: bootcamps,
  });
});

// @description     Upload photo for bootcamp
// @route           PUT /api/v1/bootcamps/:id/photo
// @access          Private
exports.bootcampPhotoUpload = asyncHandler(async (req, res, next) => {
  // Chain .select("user").lean() to retrieve only required user field for ownership check
  const bootcamp = await Bootcamp.findById(req.params.id).select("user").lean();
  if (!bootcamp) {
    return next(
      new ErrorResponse(`Bootcamp not found with id ${req.params.id}`, 404),
    );
  }

  // Make sure user is bootcamp owner or admin
  if (bootcamp.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} -> ${req.user.name} Is Not Authorized to Update Photo For The Bootcamp`,
        403,
      ),
    );
  }

  if (!req.files) {
    return next(new ErrorResponse("Please Upload A File", 400));
  }

  const file = req.files.file;

  if (!file) {
    return next(
      new ErrorResponse("Please upload a file with field name 'file'", 400),
    );
  }

  // Strict MIME type allowlist (rejects image/svg+xml stored XSS vector)
  const mimeType =
    typeof file.mimetype === "string" ? file.mimetype.toLowerCase() : "";
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return next(
      new ErrorResponse(
        "Please Upload An Image File (jpeg, png, gif, webp)",
        400,
      ),
    );
  }

  // Sanitize file name to strip path traversal sequences (e.g. ../../)
  const safeFilename = path.basename(file.name);

  // Ensure file extension is an allowed image extension to prevent arbitrary file uploads
  const ext = path.parse(safeFilename).ext.toLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    return next(
      new ErrorResponse(
        "Please Upload A Valid Image File Extension (.jpg, .jpeg, .png, .gif, .webp)",
        400,
      ),
    );
  }

  // Check file size with safe fallback
  const maxFileUpload = Number(process.env.MAX_FILE_UPLOAD) || 1_000_000;
  if (file.size > maxFileUpload) {
    return next(
      new ErrorResponse(
        `Please Upload An Image Less Than ${maxFileUpload}`,
        400,
      ),
    );
  }

  // Create custom file name and enforce path confinement within upload directory
  const uploadDir = process.env.FILE_UPLOAD_PATH || "./public/uploads";
  const sanitizedFileName = path.basename(`photo_${bootcamp._id}${ext}`);
  const uploadPath = path.join(uploadDir, sanitizedFileName);
  const resolvedUploadDir = path.resolve(uploadDir);
  const resolvedUploadPath = path.resolve(uploadPath);

  if (!resolvedUploadPath.startsWith(resolvedUploadDir + path.sep)) {
    return next(new ErrorResponse("Invalid upload path", 400));
  }

  await fs.promises.mkdir(resolvedUploadDir, { recursive: true });

  try {
    await file.mv(uploadPath);
  } catch (error) {
    console.error(error);
    return next(new ErrorResponse("Problem With File Upload", 500));
  }

  await Bootcamp.findByIdAndUpdate(bootcamp._id, {
    photo: sanitizedFileName,
  });

  res.status(200).json({
    success: true,
    data: sanitizedFileName,
  });
});
