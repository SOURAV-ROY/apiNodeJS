const mongoose = require("mongoose");
const chalk = require("chalk");

const CourseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      required: [true, "Please Add A Course title"],
    },
    description: {
      type: String,
      required: [true, "Please Add A Description"],
    },
    weeks: {
      type: String,
      required: [true, "Please Add A of weeks"],
    },
    tuition: {
      type: Number,
      required: [true, "Please Add A tuition const"],
    },
    minimumSkill: {
      type: String,
      required: [true, "Please Add A minimum skill"],
      enum: ["beginner", "intermediate", "advanced"],
    },
    scholarshipsAvailable: {
      type: Boolean,
      default: false,
    },
    // Performance optimization: Index foreign keys to avoid full collection scans on queries filtering by bootcamp or user
    bootcamp: {
      type: mongoose.Schema.ObjectId,
      ref: "Bootcamp",
      required: true,
      index: true, // Bolt Optimization: Index foreign key to speed up queries by bootcamp (e.g. GET /bootcamps/:id/courses & getAverageCost aggregate)
    },
    user: {
      type: mongoose.Schema.ObjectId,
      ref: "User",
      required: true,
      index: true, // Bolt Optimization: Index user foreign key for fast owner lookups
    },
  },
  {
    timestamps: true,
  },
);

CourseSchema.index({ createdAt: -1 });

// Static method to get avg of course tuition ********
CourseSchema.statics.getAverageCost = async function (bootcampId) {
  if (process.env.NODE_ENV !== "test") {
    console.log(chalk.blue("Calculate Average Cost..."));
  }

  const obj = await this.aggregate([
    {
      $match: { bootcamp: bootcampId },
    },
    {
      $group: {
        _id: "$bootcamp",
        averageCost: { $avg: "$tuition" },
      },
    },
  ]);

  try {
    if (obj.length) {
      await this.model("Bootcamp").findByIdAndUpdate(bootcampId, {
        averageCost: Math.ceil(obj[0].averageCost / 10) * 10,
      });
    } else {
      // Last course was deleted -> clear the stale average instead of keeping it
      await this.model("Bootcamp").findByIdAndUpdate(bootcampId, {
        $unset: { averageCost: 1 },
      });
    }
  } catch (errors) {
    console.error("Failed to update bootcamp averageCost:", errors.message);
  }
};

//Call AverageCost After Add Course ******************
CourseSchema.post("save", function () {
  return this.constructor.getAverageCost(this.bootcamp);
});

//Call AverageCost After Remove Course ******************
CourseSchema.post("deleteOne", { document: true, query: false }, function () {
  return this.constructor.getAverageCost(this.bootcamp);
});

module.exports = mongoose.model("Course", CourseSchema);
