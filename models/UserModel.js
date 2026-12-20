const crypto = require("crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { SignJWT } = require("jose");

const EMAIL_REGEX =
  /^(?!\.)(?!.*\.\.)[A-Za-z0-9_'+\-.]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not defined");
  }
  return new TextEncoder().encode(process.env.JWT_SECRET);
};

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please Add A Name Please"],
    },
    email: {
      type: String,
      required: [true, "Please Add A An email"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, "Please add a valid email"],
    },
    // Security control: Include 'admin' in role enum for proper RBAC validation during user administration
    role: {
      type: String,
      enum: ["user", "publisher", "admin"],
      default: "user",
    },
    password: {
      type: String,
      required: [true, "Please Add A Password"],
      minlength: 6,
      select: false,
    },
    resetPasswordToken: {
      type: String,
      select: false,
    },
    resetPasswordExpire: {
      type: Date,
      select: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

UserSchema.index({ createdAt: -1 });

// Encrypt password using bcryptjs **********************
UserSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Sign JWT and Return *********************************
UserSchema.methods.getSignedJwtToken = async function () {
  return new SignJWT({
    id: this._id.toString(),
    name: this.name,
    tv: this.tokenVersion || 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(process.env.JWT_EXPIRE || "30d")
    .sign(getJwtSecret());
};

//Match user entered password to hashed password ***************
UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

//Generate and Hash Password Token ******************************************
UserSchema.methods.getResetPasswordToken = function () {
  // Generate Token **********************************************************
  const resetToken = crypto.randomBytes(20).toString("hex");

  // Has token and resetPasswordToken field **********************************
  this.resetPasswordToken = crypto
    .createHash("sha256")
    .update(resetToken)
    .digest("hex");

  // Set Expire Time ********************************************************
  this.resetPasswordExpire = Date.now() + 10 * 60 * 1000;

  return resetToken;
};

module.exports = mongoose.model("User", UserSchema);
