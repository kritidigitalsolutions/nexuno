const mongoose = require("mongoose");

const userLoginLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      default: "User",
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    authProvider: {
      type: String,
      enum: ["PHONE", "GOOGLE"],
      default: "PHONE",
    },
    device: {
      type: String,
      default: "app", // "app" | "website"
    },
    ipAddress: {
      type: String,
      default: "",
    },
    userAgent: {
      type: String,
      default: "",
    },
    loginAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    sessionDurationSec: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

userLoginLogSchema.index({ loginAt: -1 });

module.exports =
  mongoose.models.UserLoginLog ||
  mongoose.model("UserLoginLog", userLoginLogSchema);

