const mongoose = require("mongoose");

const appPopupSchema = new mongoose.Schema(
  {
    // Popup Title / Headline (Optional)
    title: {
      type: String,
      default: "",
      trim: true,
    },

    // Short paragraph description for popup
    description: {
      type: String,
      required: [true, "Popup description is required"],
      trim: true,
    },

    // Banner / Poster Image URL (Full card image)
    imageUrl: {
      type: String,
      required: [true, "Popup image is required"],
      trim: true,
    },

    // Linked content type (movie, series, or none)
    contentType: {
      type: String,
      enum: ["none", "movie", "series"],
      default: "none",
    },

    // Reference ID if linked to a movie or series
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    // Snapshot of content details for fast access
    contentSnapshot: {
      id: String,
      title: String,
      poster: String,
      banner: String,
      contentType: String,
      slug: String,
    },

    // Action button label (e.g. "Watch Now", "Explore Now", "Upgrade")
    actionButtonText: {
      type: String,
      default: "Watch Now",
      trim: true,
    },

    // Deep link or navigation route (e.g. "/movie/bablusha", "roccoplay://movie/...")
    actionUrl: {
      type: String,
      default: "",
      trim: true,
    },

    // Target platform: "all", "app" (Android/iOS), or "website"
    targetPlatform: {
      type: String,
      enum: ["all", "app", "website"],
      default: "all",
    },

    // Whether this popup is currently active in the user app
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    // Display Priority (higher number shows first if multiple popups active)
    priority: {
      type: Number,
      default: 0,
    },

    // Analytics / metrics
    viewsCount: {
      type: Number,
      default: 0,
    },

    clicksCount: {
      type: Number,
      default: 0,
    },

    // Action button completion count (when user taps Watch Now)
    actionCompletedCount: {
      type: Number,
      default: 0,
    },

    // Who created/last edited this popup
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
    },
  },
  {
    timestamps: true,
  }
);

appPopupSchema.index({ isActive: 1, priority: -1, createdAt: -1 });

module.exports = mongoose.model("AppPopup", appPopupSchema);
