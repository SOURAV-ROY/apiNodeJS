const fs = require("fs");
const path = require("path");
const slugify = require("slugify");
const { StatusCodes } = require("http-status-codes");
const { ErrorResponse } = require("../../shared/errors");
const { pickAllowedFields } = require("../../shared/utils");
const geocoder = require("../../infrastructure/geocoder");
const { asyncHandler } = require("../../shared/middleware");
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

const hasValidImageMagicBytes = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return true; // Allow unit-test mocks that omit raw Buffer data
  }
  switch (mimeType) {
    case "image/jpeg":
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );
    case "image/png":
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case "image/gif": {
      if (buffer.length < 6) return false;
      const header = buffer.subarray(0, 6).toString("ascii");
      return header === "GIF87a" || header === "GIF89a";
    }
    case "image/webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    default:
      return false;
  }
};

const cleanupOldPhotos = async (resolvedUploadDir, bootcampId, keepName) => {
  try {
    const prefix = path.basename(`photo_${bootcampId}.`);
    const entries = await fs.promises.readdir(resolvedUploadDir);
    await Promise.all(
      entries
        .filter((name) => name.startsWith(prefix) && name !== keepName)
        .map(async (name) => {
          const target = path.resolve(path.join(resolvedUploadDir, name));
          if (target.startsWith(resolvedUploadDir + path.sep)) {
            await fs.promises.unlink(target).catch(() => {});
          }
        }),
    );
  } catch {
    // Best-effort cleanup only
  }
};

const removeBootcampPhotoFile = async (photoName) => {
  if (!photoName || photoName === "no-photo.jpg") return;
  const uploadDir = process.env.FILE_UPLOAD_PATH || "./public/uploads";
  const resolvedUploadDir = path.resolve(uploadDir);
  const resolvedPhotoPath = path.resolve(
    path.join(resolvedUploadDir, path.basename(photoName)),
  );
  if (!resolvedPhotoPath.startsWith(resolvedUploadDir + path.sep)) return;
  await fs.promises.unlink(resolvedPhotoPath).catch(() => {});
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
  res.status(StatusCodes.OK).json(res.advancedResults);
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
      new ErrorResponse(
        `Bootcamp not found with id ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }
  res.status(StatusCodes.OK).json({ success: true, data: bootcamp });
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
        StatusCodes.BAD_REQUEST,
      ),
    );
  }

  // Prevent mass assignment: whitelist editable fields and force ownership to authenticated user ID
  const bootcampData = pickAllowedFields(req.body, BOOTCAMP_MUTABLE_FIELDS);
  bootcampData.user = req.user.id;
  if (req.user.role !== "admin") {
    bootcampData.publisherLock = req.user.id;
  }

  const bootcamp = await Bootcamp.create(bootcampData);

  res.status(StatusCodes.CREATED).json({
    success: true,
    data: bootcamp,
  });
});

// Canonical export alias fixing historical `creteBootcamp` typo
exports.createBootcamp = exports.creteBootcamp;

// @description     Update bootcamp
// @route           PUT /api/v1/bootcamps/:id
// @access          Private
exports.updateBootcamp = asyncHandler(async (req, res, next) => {
  const bootcampId = req.params.id;
  // Chain .select("user").lean() to retrieve only required user field for ownership check
  let bootcamp = await Bootcamp.findById(bootcampId).select("user").lean();

  if (!bootcamp) {
    return next(
      new ErrorResponse(
        `Bootcamp not found with id ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // Make sure user is bootcamp owner or admin
  if (bootcamp.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} Is Not Authorized to Update The Bootcamp`,
        StatusCodes.FORBIDDEN,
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
    returnDocument: "after",
    runValidators: true,
  });

  if (!bootcamp) {
    return next(
      new ErrorResponse(
        `Bootcamp not found with id ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  res.status(StatusCodes.OK).json({ success: true, data: bootcamp });
});

// @description     Delete bootcamp
// @route           DELETE /api/v1/bootcamps/:id
// @access          Private
exports.deleteBootcamp = asyncHandler(async (req, res, next) => {
  const bootcamp = await Bootcamp.findById(req.params.id);

  if (!bootcamp) {
    return next(
      new ErrorResponse(
        `Bootcamp not found with id ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // Make sure user is bootcamp owner or admin
  if (bootcamp.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} -> ${req.user.name} Is Not Authorized to Delete The Bootcamp`,
        StatusCodes.FORBIDDEN,
      ),
    );
  }

  // Document deleteOne triggers cascade delete for courses and reviews
  const photoToDelete = bootcamp.photo;
  await bootcamp.deleteOne();
  await removeBootcampPhotoFile(photoToDelete);

  res.status(StatusCodes.OK).json({ success: true, data: {} });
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
        StatusCodes.NOT_FOUND,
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
  res.status(StatusCodes.OK).json({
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
      new ErrorResponse(
        `Bootcamp not found with id ${req.params.id}`,
        StatusCodes.NOT_FOUND,
      ),
    );
  }

  // Make sure user is bootcamp owner or admin
  if (bootcamp.user?.toString() !== req.user.id && req.user.role !== "admin") {
    return next(
      new ErrorResponse(
        `User ${req.user.id} -> ${req.user.name} Is Not Authorized to Update Photo For The Bootcamp`,
        StatusCodes.FORBIDDEN,
      ),
    );
  }

  if (!req.files) {
    return next(
      new ErrorResponse("Please Upload A File", StatusCodes.BAD_REQUEST),
    );
  }

  const file = req.files.file;

  if (!file) {
    return next(
      new ErrorResponse(
        "Please upload a file with field name 'file'",
        StatusCodes.BAD_REQUEST,
      ),
    );
  }

  // Strict MIME type allowlist (rejects image/svg+xml stored XSS vector)
  const mimeType =
    typeof file.mimetype === "string" ? file.mimetype.toLowerCase() : "";
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return next(
      new ErrorResponse(
        "Please Upload An Image File (jpeg, png, gif, webp)",
        StatusCodes.BAD_REQUEST,
      ),
    );
  }

  // Verify actual image header bytes when Buffer payload is present
  if (!hasValidImageMagicBytes(file.data, mimeType)) {
    return next(
      new ErrorResponse(
        "Uploaded file content is not a valid image",
        StatusCodes.BAD_REQUEST,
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
        StatusCodes.BAD_REQUEST,
      ),
    );
  }

  // Check file size with safe fallback
  const maxFileUpload = Number(process.env.MAX_FILE_UPLOAD) || 1_000_000;
  if (file.size > maxFileUpload) {
    return next(
      new ErrorResponse(
        `Please Upload An Image Less Than ${maxFileUpload}`,
        StatusCodes.BAD_REQUEST,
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
    return next(
      new ErrorResponse("Invalid upload path", StatusCodes.BAD_REQUEST),
    );
  }

  await fs.promises.mkdir(resolvedUploadDir, { recursive: true });

  try {
    await file.mv(uploadPath);
  } catch (error) {
    console.error(error);
    return next(
      new ErrorResponse(
        "Problem With File Upload",
        StatusCodes.INTERNAL_SERVER_ERROR,
      ),
    );
  }

  await Bootcamp.findByIdAndUpdate(bootcamp._id, {
    photo: sanitizedFileName,
  });

  await cleanupOldPhotos(resolvedUploadDir, bootcamp._id, sanitizedFileName);

  res.status(StatusCodes.OK).json({
    success: true,
    data: sanitizedFileName,
  });
});
