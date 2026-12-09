const mongoose = require("mongoose");

const reelSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    videoUrl: {
      type: String,
      required: true,
      trim: true,
    },
    videoType: {
      type: String,
      enum: ["direct", "youtube"],
      default: "direct",
    },
    youtubeId: {
      type: String,
      default: "",
    },
    thumbnailUrl: {
      type: String,
      default: "",
      trim: true,
    },
    duration: {
      type: Number,
      default: 0,
    },
    tags: [
      {
        type: String,
        trim: true,
      },
    ],
    stats: {
      views: {
        type: Number,
        default: 0,
      },
      likes: {
        type: Number,
        default: 0,
      },
      shares: {
        type: Number,
        default: 0,
      },
    },
    likedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    likedByDevices: [
      {
        type: String,
      },
    ],
    redirect: {
      type: {
        type: String,
        default: "movie",
      },
      buttonText: {
        type: String,
        default: "Movie",
        trim: true,
      },
      actionUrl: {
        type: String,
        default: "",
        trim: true,
      },
      contentId: {
        type: mongoose.Schema.Types.ObjectId,
        refPath: "redirect.refModel",
      },
      refModel: {
        type: String,
        enum: ["Movie", "Series"],
        default: "Movie",
      },
      contentTitle: {
        type: String,
        default: "",
      },
      contentPoster: {
        type: String,
        default: "",
      },
      contentBanner: {
        type: String,
        default: "",
      },
      slug: {
        type: String,
        default: "",
      },
      contentType: {
        type: String,
        default: "movie",
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Indexing for faster feed lookup
reelSchema.index({ isActive: 1, createdAt: -1 });

module.exports = mongoose.model("Reel", reelSchema);
