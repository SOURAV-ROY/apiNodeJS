const mongoose = require("mongoose");
const slugify = require("slugify");
const chalk = require("chalk");
const geocoder = require("../utils/geocoder");

const BootcampSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please Add Name"],
      // unique: true,
      trim: true,
      maxlength: [100, "name can not be more than 100 characters"],
    },
    slug: {
      type: String,
      index: true,
    },
    description: {
      type: String,
      required: [true, "Please Add Description"],
      maxlength: [500, "Description can not be more than 500 characters"],
    },
    website: {
      type: String,
      match: [
        /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)/,
        "Please use a valid URL with HTTP or HTTPS",
      ],
    },
    phone: {
      type: String,
      maxlength: [20, "Phone number can not be more than 20 characters"],
    },
    email: {
      type: String,
      // match: [/^\w+@[a-zA-Z_]+?\.[a-zA-Z]{2,3}$/, "Please add a valid email"],
    },
    address: {
      type: String,
      required: [true, "Please Add Address"],
    },
    location: {
      //GeoJSON Point *************************
      type: {
        type: String, // Don't do `{ location: { type: String } }`
        enum: ["Point"], // 'location.type' must be 'Point'
      },
      coordinates: {
        type: [Number],
        index: "2dsphere",
      },
      formattedAddress: String,
      street: String,
      city: String,
      state: String,
      zipcode: String,
      country: String,
    },
    careers: {
      //Array of string **************
      type: [String],
      required: true,
      enum: [
        "Web Development",
        "Mobile Development",
        "UI/UX",
        "Data Science",
        "Business",
        "Other",
      ],
    },
    averageRating: {
      type: Number,
      min: [1, "Rating must be at least 1"],
      max: [10, "Rating must be can not be more than 10"],
    },
    averageCost: Number,
    photo: {
      type: String,
      default: "no-photo.jpg",
    },
    housing: {
      type: Boolean,
      default: false,
    },
    jobAssistance: {
      type: Boolean,
      default: false,
    },
    jobGuarantee: {
      type: Boolean,
      default: false,
    },
    acceptGi: {
      type: Boolean,
      default: false,
    },
    // Performance optimization: Index user foreign key to avoid COLLSCAN when querying bootcamps by user owner
    // Performance optimization: Index user foreign key to avoid full collection scans when filtering bootcamps by user
    // Security and Performance Optimization: Index foreign key to speed up user ownership queries and prevent full collection scans
    // Performance optimization: Index user foreign key to avoid full collection scans on user-filtered lookups
    // Performance optimization: Index foreign key to avoid full collection scans on queries filtering by user
    user: {
      type: mongoose.Schema.ObjectId,
      ref: "User",
      required: true,
      index: true, // Bolt Optimization: Index foreign key to speed up user lookups (e.g. published bootcamp checks)
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
    timestamps: true,
  },
);

// Use Slugify ********************************************************************
BootcampSchema.pre("save", function () {
  if (!this.name || (!this.isNew && !this.isModified("name"))) {
    return;
  }

  this.slug = slugify(this.name, { lower: true });

  console.log("Slugify RAN ->>> ", chalk.green.bold(this.name));
});

//GeoCode & create location field *******************************
BootcampSchema.pre("save", async function () {
  // Nothing to geocode (e.g. address already resolved on a previous save)
  if (!this.address) {
    return;
  }

  let loc;
  try {
    loc = await geocoder.geocode(this.address);
  } catch (errors) {
    // A third-party geocoder outage must not abort saving the bootcamp.
    // `location` is optional, so keep the document and the address instead.
    console.warn(
      chalk.yellow(`Geocode failed for: ${this.address}`),
      errors.message,
    );
    return;
  }

  // Geocoder can return zero results (e.g. provider rate limit) -> skip instead of aborting the save
  if (!loc || !loc.length) {
    console.log(
      chalk.yellow(`Geocode returned no result for: ${this.address}`),
    );
    return;
  }

  this.location = {
    type: "Point",
    coordinates: [loc[0].longitude, loc[0].latitude],
    formattedAddress: loc[0].formattedAddress,
    street: loc[0].streetName,
    city: loc[0].city,
    state: loc[0].stateCode,
    zipcode: loc[0].zipcode,
    country: loc[0].countryCode,
  };

  //Do not save address in DB ***************
  this.address = undefined;
});

// Cascade delete courses and reviews when a bootcamp is deleted *************
BootcampSchema.pre(
  "deleteOne",
  { document: true, query: false },
  async function () {
    console.log(`Courses and reviews being removed from bootcamp: ${this._id}`);
    await Promise.all([
      this.model("Course").deleteMany({ bootcamp: this._id }),
      this.model("Review").deleteMany({ bootcamp: this._id }),
    ]);
  },
);

//Reverse populate with virtual **********************
BootcampSchema.virtual("courses", {
  ref: "Course",
  localField: "_id",
  foreignField: "bootcamp",
  justOne: false,
});

module.exports = mongoose.model("Bootcamp", BootcampSchema);
