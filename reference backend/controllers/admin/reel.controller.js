const mongoose = require("mongoose");
const Reel = require("../../models/reel.model");
const Movie = require("../../models/movie.model");
const Series = require("../../models/series.model");
const { getYouTubeVideoId, getYouTubeThumbnail } = require("../../utils/youtube.util");

// ========================================
// GET ALL REELS (ADMIN)
// ========================================
const getAdminReels = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit) || 20));
    const search = req.query.search ? req.query.search.trim() : "";
    const status = req.query.status; // "active", "inactive", "all"

    const query = {};
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
        { tags: { $regex: search, $options: "i" } },
        { "redirect.contentTitle": { $regex: search, $options: "i" } },
      ];
    }

    if (status === "active") query.isActive = true;
    if (status === "inactive") query.isActive = false;

    const skip = (page - 1) * limit;

    const [reels, total, aggregateStats] = await Promise.all([
      Reel.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Reel.countDocuments(query),
      Reel.aggregate([
        {
          $group: {
            _id: null,
            totalViews: { $sum: "$stats.views" },
            totalLikes: { $sum: "$stats.likes" },
            totalShares: { $sum: "$stats.shares" },
          },
        },
      ]),
    ]);

    const stats = aggregateStats[0] || { totalViews: 0, totalLikes: 0, totalShares: 0 };

    const adminId = req.user?.id ? req.user.id.toString() : "admin";
    const adminLikeKey = `admin_${adminId}`;

    return res.status(200).json({
      success: true,
      reels: reels.map((r) => {
        const isLiked = Array.isArray(r.likedByDevices) && r.likedByDevices.includes(adminLikeKey);
        return {
          ...r,
          id: r._id,
          viewsCount: r.stats?.views || 0,
          likesCount: r.stats?.likes || 0,
          sharesCount: r.stats?.shares || 0,
          isLiked,
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        hasMore: page * limit < total,
      },
      overview: {
        totalReels: total,
        totalViews: stats.totalViews || 0,
        totalLikes: stats.totalLikes || 0,
        totalShares: stats.totalShares || 0,
      },
    });
  } catch (error) {
    console.error("getAdminReels error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch reels",
    });
  }
};

// ========================================
// GET REEL BY ID (ADMIN)
// ========================================
const getAdminReelById = async (req, res) => {
  try {
    const reel = await Reel.findById(req.params.id);
    if (!reel) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    return res.status(200).json({
      success: true,
      reel: {
        ...reel.toObject(),
        id: reel._id,
      },
    });
  } catch (error) {
    console.error("getAdminReelById error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch reel",
    });
  }
};

// Helper to populate content metadata if linked
const populateRedirectContent = async (redirectData) => {
  if (!redirectData || !redirectData.contentId) return redirectData;

  const contentId = redirectData.contentId;
  const contentType = (redirectData.contentType || "movie").toLowerCase();

  let content = null;
  if (contentType === "movie") {
    content = await Movie.findById(contentId).select("title slug poster banner").lean();
  } else if (contentType === "series") {
    content = await Series.findById(contentId).select("title slug poster banner").lean();
  }

  if (content) {
    return {
      type: contentType,
      buttonText: redirectData.buttonText || (contentType === "movie" ? "Movie" : "Web Series"),
      actionUrl:
        redirectData.actionUrl ||
        (contentType === "movie" ? `/watch/movie/${content.slug}` : `/watch/series/${content.slug}`),
      contentId: content._id,
      refModel: contentType === "movie" ? "Movie" : "Series",
      contentTitle: content.title || "",
      contentPoster: content.poster || "",
      contentBanner: content.banner || "",
      slug: content.slug || "",
      contentType: contentType,
    };
  }

  return redirectData;
};

// ========================================
// CREATE REEL (ADMIN)
// ========================================
const createReel = async (req, res) => {
  try {
    const {
      title,
      description,
      videoUrl,
      thumbnailUrl,
      duration,
      tags,
      initialViews,
      initialLikes,
      initialShares,
      redirect,
      isActive,
      order,
    } = req.body;

    if (!title || !videoUrl) {
      return res.status(400).json({
        success: false,
        message: "Title and Video URL are required.",
      });
    }

    let parsedTags = [];
    if (Array.isArray(tags)) {
      parsedTags = tags.map((t) => String(t).trim()).filter(Boolean);
    } else if (typeof tags === "string") {
      parsedTags = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    }

    const views = Math.max(0, parseInt(initialViews) || 0);
    const likes = Math.max(0, parseInt(initialLikes) || 0);
    const shares = Math.max(0, parseInt(initialShares) || 0);

    let redirectPayload = {
      type: "movie",
      buttonText: "Movie",
      actionUrl: "",
      contentId: null,
      refModel: "Movie",
      contentTitle: "",
      contentPoster: "",
      contentBanner: "",
      slug: "",
      contentType: "movie",
    };

    if (redirect) {
      const enrichedRedirect = await populateRedirectContent(redirect);
      redirectPayload = {
        ...redirectPayload,
        ...enrichedRedirect,
      };
    }

    const trimmedVideoUrl = videoUrl.trim();
    const ytId = getYouTubeVideoId(trimmedVideoUrl);
    const videoType = ytId ? "youtube" : "direct";
    let finalThumbnail = thumbnailUrl ? thumbnailUrl.trim() : "";
    if (!finalThumbnail && ytId) {
      finalThumbnail = getYouTubeThumbnail(trimmedVideoUrl);
    }

    const newReel = await Reel.create({
      title: title.trim(),
      description: description ? description.trim() : "",
      videoUrl: trimmedVideoUrl,
      videoType: videoType,
      youtubeId: ytId || "",
      thumbnailUrl: finalThumbnail,
      duration: Math.max(0, parseInt(duration) || 0),
      tags: parsedTags,
      stats: {
        views,
        likes,
        shares,
      },
      redirect: redirectPayload,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      order: parseInt(order) || 0,
    });

    return res.status(201).json({
      success: true,
      message: "Reel created successfully",
      reel: {
        ...newReel.toObject(),
        id: newReel._id,
      },
    });
  } catch (error) {
    console.error("createReel error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create reel",
    });
  }
};

// ========================================
// UPDATE REEL (ADMIN)
// ========================================
const updateReel = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      description,
      videoUrl,
      thumbnailUrl,
      duration,
      tags,
      viewsCount,
      likesCount,
      sharesCount,
      redirect,
      isActive,
      order,
    } = req.body;

    const reel = await Reel.findById(id);
    if (!reel) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    if (title !== undefined) reel.title = title.trim();
    if (description !== undefined) reel.description = description.trim();
    if (videoUrl !== undefined) {
      const trimmedVideoUrl = videoUrl.trim();
      reel.videoUrl = trimmedVideoUrl;
      const ytId = getYouTubeVideoId(trimmedVideoUrl);
      reel.videoType = ytId ? "youtube" : "direct";
      reel.youtubeId = ytId || "";
      if ((!reel.thumbnailUrl || thumbnailUrl === undefined) && ytId) {
        reel.thumbnailUrl = getYouTubeThumbnail(trimmedVideoUrl);
      }
    }
    if (thumbnailUrl !== undefined) reel.thumbnailUrl = thumbnailUrl.trim();
    if (duration !== undefined) reel.duration = Math.max(0, parseInt(duration) || 0);

    if (tags !== undefined) {
      if (Array.isArray(tags)) {
        reel.tags = tags.map((t) => String(t).trim()).filter(Boolean);
      } else if (typeof tags === "string") {
        reel.tags = tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      }
    }

    if (viewsCount !== undefined) reel.stats.views = Math.max(0, parseInt(viewsCount) || 0);
    if (likesCount !== undefined) reel.stats.likes = Math.max(0, parseInt(likesCount) || 0);
    if (sharesCount !== undefined) reel.stats.shares = Math.max(0, parseInt(sharesCount) || 0);

    if (redirect) {
      const enrichedRedirect = await populateRedirectContent(redirect);
      reel.redirect = {
        ...reel.redirect?.toObject?.() || {},
        ...enrichedRedirect,
      };
    }

    if (isActive !== undefined) reel.isActive = Boolean(isActive);
    if (order !== undefined) reel.order = parseInt(order) || 0;

    await reel.save();

    return res.status(200).json({
      success: true,
      message: "Reel updated successfully",
      reel: {
        ...reel.toObject(),
        id: reel._id,
      },
    });
  } catch (error) {
    console.error("updateReel error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update reel",
    });
  }
};

// ========================================
// DELETE REEL (ADMIN)
// ========================================
const deleteReel = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Reel.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Reel deleted successfully",
    });
  } catch (error) {
    console.error("deleteReel error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to delete reel",
    });
  }
};

// ========================================
// TOGGLE REEL STATUS (ADMIN)
// ========================================
const toggleReelStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const reel = await Reel.findById(id);
    if (!reel) {
      return res.status(404).json({
        success: false,
        message: "Reel not found",
      });
    }

    reel.isActive = !reel.isActive;
    await reel.save();

    return res.status(200).json({
      success: true,
      message: `Reel ${reel.isActive ? "activated" : "deactivated"} successfully`,
      isActive: reel.isActive,
    });
  } catch (error) {
    console.error("toggleReelStatus error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to toggle reel status",
    });
  }
};

// ========================================
// TOGGLE LIKE REEL (ADMIN)
// ========================================
const toggleAdminReelLike = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Reel ID format",
      });
    }

    const body = req.body || {};
    const action = body.action;
    const adminId = (req.user?.id || req.user?._id || "admin").toString();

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
    if (!reel.likedByDevices) reel.likedByDevices = [];
    if (typeof reel.stats.likes !== "number") {
      reel.stats.likes = 0;
    }
    if (!Array.isArray(reel.likedByDevices)) {
      reel.likedByDevices = [];
    }

    const adminLikeKey = `admin_${adminId}`;
    const isCurrentlyLiked = reel.likedByDevices.includes(adminLikeKey);

    let willLike;
    if (action === "like") {
      willLike = true;
    } else if (action === "unlike") {
      willLike = false;
    } else {
      willLike = !isCurrentlyLiked;
    }

    if (willLike && !isCurrentlyLiked) {
      reel.stats.likes = (reel.stats.likes || 0) + 1;
      reel.likedByDevices.push(adminLikeKey);
    } else if (!willLike && isCurrentlyLiked) {
      reel.stats.likes = Math.max(0, (reel.stats.likes || 0) - 1);
      reel.likedByDevices = reel.likedByDevices.filter((k) => k !== adminLikeKey);
    } else if (willLike && isCurrentlyLiked) {
      // Toggle off (unlike)
      reel.stats.likes = Math.max(0, (reel.stats.likes || 0) - 1);
      reel.likedByDevices = reel.likedByDevices.filter((k) => k !== adminLikeKey);
      willLike = false;
    } else if (!willLike && !isCurrentlyLiked) {
      // Toggle on (like)
      reel.stats.likes = (reel.stats.likes || 0) + 1;
      reel.likedByDevices.push(adminLikeKey);
      willLike = true;
    }

    reel.markModified("stats");
    reel.markModified("likedByDevices");
    await reel.save();

    return res.status(200).json({
      success: true,
      isLiked: willLike,
      likesCount: reel.stats.likes,
    });
  } catch (error) {
    console.error("toggleAdminReelLike error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to toggle like",
    });
  }
};

module.exports = {
  getAdminReels,
  getAdminReelById,
  createReel,
  updateReel,
  deleteReel,
  toggleReelStatus,
  toggleAdminReelLike,
};
