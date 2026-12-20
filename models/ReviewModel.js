const mongoose = require("mongoose");
const chalk = require("chalk");

const ReviewSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      required: [true, "Please Add A Title for a review"],
      maxlength: 100,
    },
    text: {
      type: String,
      required: [true, "Please Add Some Text"],
    },
    rating: {
      type: Number,
      min: 1,
      max: 10,
      required: [true, "Please Add A Rating between 1 and 10"],
    },
    // Indexed via compound unique index { bootcamp: 1, user: 1 } prefix below
    bootcamp: {
      type: mongoose.Schema.ObjectId,
      ref: "Bootcamp",
      required: true,
    },
    user: {
      type: mongoose.Schema.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

// Prevent user from submitting more than one review per bootcamp ******
ReviewSchema.index({ bootcamp: 1, user: 1 }, { unique: true });
ReviewSchema.index({ createdAt: -1 });

// Static method to get avg rating and save ********
ReviewSchema.statics.getAverageRating = async function (bootcampId) {
  if (process.env.NODE_ENV !== "test") {
    console.log(chalk.cyan.bold("Calculate Average Rating..."));
  }

  const obj = await this.aggregate([
    {
      $match: { bootcamp: bootcampId },
    },
    {
      $group: {
        _id: "$bootcamp",
        averageRating: { $avg: "$rating" },
      },
    },
  ]);

  try {
    if (obj.length) {
      await this.model("Bootcamp").findByIdAndUpdate(bootcampId, {
        averageRating:
          Math.round((obj[0].averageRating + Number.EPSILON) * 1000) / 1000,
      });
    } else {
      // Last review was deleted -> clear the stale average instead of keeping it
      await this.model("Bootcamp").findByIdAndUpdate(bootcampId, {
        $unset: { averageRating: 1 },
      });
    }
  } catch (errors) {
    console.error("Failed to update bootcamp averageRating:", errors.message);
  }
};

// Call AverageRating After Add Review **********************
ReviewSchema.post("save", function () {
  return this.constructor.getAverageRating(this.bootcamp);
});

//Call AverageRating After Remove Review ******************
ReviewSchema.post("deleteOne", { document: true, query: false }, function () {
  return this.constructor.getAverageRating(this.bootcamp);
});

module.exports = mongoose.model("Review", ReviewSchema);
