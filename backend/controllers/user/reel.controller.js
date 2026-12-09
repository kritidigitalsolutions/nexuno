const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const Reel = require("../../models/reel.model");
const {
  getYouTubeVideoId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnail,
} = require("../../utils/youtube.util");

// Helper to extract user identity from JWT or request
const extractUserIdentity = (req) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded && (decoded.id || decoded._id)) {
        return {
          userId: (decoded.id || decoded._id).toString(),
          isRegistered: true,
        };
      }
    }
  } catch (err) {
    // invalid token, proceed as guest
  }

  // Fallback to guest device/user id if supplied
  const guestId =
    req.body?.userId ||
    req.query?.userId ||
    req.headers["x-device-id"] ||
    null;

  return {
    userId: guestId ? String(guestId).trim() : null,
    isRegistered: false,
  };
};

// ========================================
// GET REELS FEED (MOBILE APP INFINITE SCROLL)
// ========================================
const getReelsFeed = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.max(1, Math.min(50, parseInt(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const { userId, isRegistered } = extractUserIdentity(req);

    const query = { isActive: true };

    const [rawReels, total] = await Promise.all([
      Reel.find(query)
        .sort({ order: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Reel.countDocuments(query),
    ]);

    const formattedReels = rawReels.map((r) => {
      let isLiked = false;
      if (userId) {
        if (isRegistered && Array.isArray(r.likedBy)) {
          isLiked = r.likedBy.some(
            (id) => id && id.toString() === userId.toString()
          );
        } else if (Array.isArray(r.likedByDevices)) {
          isLiked = r.likedByDevices.includes(userId);
        }
      }

      const views = r.stats?.views || 0;
      const likes = r.stats?.likes || 0;
      const shares = r.stats?.shares || 0;

      const ytId = r.youtubeId || getYouTubeVideoId(r.videoUrl);
      const isYoutube = (r.videoType === "youtube") || !!ytId;
      const videoType = isYoutube ? "youtube" : "direct";
      const embedUrl = isYoutube ? getYouTubeEmbedUrl(r.videoUrl) : null;
      const thumbnailUrl = r.thumbnailUrl || (isYoutube ? getYouTubeThumbnail(r.videoUrl) : "");

      return {
        id: r._id.toString(),
        title: r.title || "",
        description: r.description || "",
        videoUrl: r.videoUrl,
        videoType,
        isYoutube,
        youtubeId: ytId || "",
        embedUrl,
        thumbnailUrl,
        duration: r.duration || 0,
        tags: r.tags || [],
        stats: {
          views,
          likes,
          shares,
        },
        viewsCount: views,
        likesCount: likes,
        sharesCount: shares,
        isLiked,
        redirect: {
          type: r.redirect?.type || "movie",
          buttonText: r.redirect?.buttonText || "Movie",
          actionUrl: r.redirect?.actionUrl || "",
          contentId: r.redirect?.contentId ? r.redirect.contentId.toString() : null,
          contentTitle: r.redirect?.contentTitle || "",
          contentPoster: r.redirect?.contentPoster || "",
          contentBanner: r.redirect?.contentBanner || "",
          slug: r.redirect?.slug || "",
          contentType: r.redirect?.contentType || "movie",
        },
        createdAt: r.createdAt,
      };
    });

    const totalPages = Math.ceil(total / limit) || 1;

    return res.status(200).json({
      success: true,
      reels: formattedReels,
      pagination: {
        page,
        limit,
        total,
        hasMore: page * limit < total,
        totalPages,
      },
    });
  } catch (error) {
    console.error("getReelsFeed error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch reels feed",
    });
  }
};

// ========================================
// TRACK REEL VIEW
// ========================================
const trackReelView = async (req, res) => {
  try {
    const { id } = req.params;

    const reel = await Reel.findByIdAndUpdate(
      id,
      { $inc: { "stats.views": 1 } },
      { new: true, select: "stats.views" }
    );

    if (!reel) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    return res.status(200).json({
      success: true,
      viewsCount: reel.stats?.views || 0,
    });
  } catch (error) {
    console.error("trackReelView error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to record reel view",
    });
  }
};

// ========================================
// TOGGLE LIKE REEL
// ========================================
const toggleLikeReel = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Reel ID format",
      });
    }

    const body = req.body || {};
    const action = body.action; // optional "like" | "unlike"
    const { userId, isRegistered } = extractUserIdentity(req);

    const reel = await Reel.findById(id);
    if (!reel) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    if (!reel.stats) {
      reel.stats = { views: 0, likes: 0, shares: 0 };
    }
    if (!reel.likedBy) reel.likedBy = [];
    if (!reel.likedByDevices) reel.likedByDevices = [];

    let isCurrentlyLiked = false;
    if (userId) {
      if (isRegistered) {
        isCurrentlyLiked = reel.likedBy.some(
          (uid) => uid && uid.toString() === userId.toString()
        );
      } else {
        isCurrentlyLiked = reel.likedByDevices.includes(userId);
      }
    }

    // Determine target like state
    let willLike;
    if (action === "like") {
      willLike = true;
    } else if (action === "unlike") {
      willLike = false;
    } else {
      willLike = !isCurrentlyLiked;
    }

    if (willLike && !isCurrentlyLiked) {
      // Add like
      reel.stats.likes = (reel.stats.likes || 0) + 1;
      if (userId) {
        if (isRegistered) {
          reel.likedBy.push(userId);
        } else {
          reel.likedByDevices.push(userId);
        }
      }
    } else if (!willLike && isCurrentlyLiked) {
      // Remove like
      reel.stats.likes = Math.max(0, (reel.stats.likes || 0) - 1);
      if (userId) {
        if (isRegistered) {
          reel.likedBy = reel.likedBy.filter(
            (uid) => uid && uid.toString() !== userId.toString()
          );
        } else {
          reel.likedByDevices = reel.likedByDevices.filter((dId) => dId !== userId);
        }
      }
    } else if (willLike && !userId) {
      // Guest with no userId provided, simply increment like counter
      reel.stats.likes = (reel.stats.likes || 0) + 1;
    } else if (!willLike && !userId) {
      reel.stats.likes = Math.max(0, (reel.stats.likes || 0) - 1);
    }

    await reel.save();

    return res.status(200).json({
      success: true,
      isLiked: willLike,
      likesCount: reel.stats.likes,
    });
  } catch (error) {
    console.error("toggleLikeReel error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to toggle like on reel",
    });
  }
};

// ========================================
// TRACK REEL SHARE
// ========================================
const trackReelShare = async (req, res) => {
  try {
    const { id } = req.params;

    const reel = await Reel.findByIdAndUpdate(
      id,
      { $inc: { "stats.shares": 1 } },
      { new: true, select: "stats.shares" }
    );

    if (!reel) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    return res.status(200).json({
      success: true,
      sharesCount: reel.stats?.shares || 0,
    });
  } catch (error) {
    console.error("trackReelShare error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to record reel share",
    });
  }
};

// ========================================
// GET SINGLE REEL
// ========================================
const getSingleReel = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId, isRegistered } = extractUserIdentity(req);

    const r = await Reel.findById(id).lean();
    if (!r) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    let isLiked = false;
    if (userId) {
      if (isRegistered && Array.isArray(r.likedBy)) {
        isLiked = r.likedBy.some(
          (uid) => uid && uid.toString() === userId.toString()
        );
      } else if (Array.isArray(r.likedByDevices)) {
        isLiked = r.likedByDevices.includes(userId);
      }
    }

    const views = r.stats?.views || 0;
    const likes = r.stats?.likes || 0;
    const shares = r.stats?.shares || 0;

    const ytId = r.youtubeId || getYouTubeVideoId(r.videoUrl);
    const isYoutube = (r.videoType === "youtube") || !!ytId;
    const videoType = isYoutube ? "youtube" : "direct";
    const embedUrl = isYoutube ? getYouTubeEmbedUrl(r.videoUrl) : null;
    const thumbnailUrl = r.thumbnailUrl || (isYoutube ? getYouTubeThumbnail(r.videoUrl) : "");

    return res.status(200).json({
      success: true,
      reel: {
        id: r._id.toString(),
        title: r.title || "",
        description: r.description || "",
        videoUrl: r.videoUrl,
        videoType,
        isYoutube,
        youtubeId: ytId || "",
        embedUrl,
        thumbnailUrl,
        duration: r.duration || 0,
        tags: r.tags || [],
        stats: {
          views,
          likes,
          shares,
        },
        viewsCount: views,
        likesCount: likes,
        sharesCount: shares,
        isLiked,
        redirect: {
          type: r.redirect?.type || "movie",
          buttonText: r.redirect?.buttonText || "Movie",
          actionUrl: r.redirect?.actionUrl || "",
          contentId: r.redirect?.contentId ? r.redirect.contentId.toString() : null,
          contentTitle: r.redirect?.contentTitle || "",
          contentPoster: r.redirect?.contentPoster || "",
          contentBanner: r.redirect?.contentBanner || "",
          slug: r.redirect?.slug || "",
          contentType: r.redirect?.contentType || "movie",
        },
        createdAt: r.createdAt,
      },
    });
  } catch (error) {
    console.error("getSingleReel error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch reel",
    });
  }
};

module.exports = {
  getReelsFeed,
  trackReelView,
  toggleLikeReel,
  trackReelShare,
  getSingleReel,
};
