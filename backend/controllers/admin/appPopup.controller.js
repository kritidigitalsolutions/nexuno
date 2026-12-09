const AppPopup = require("../../models/appPopup.model");
const Movie = require("../../models/movie.model");
const Series = require("../../models/series.model");

/**
 * Helper to build content snapshot
 */
const resolveContentSnapshot = async (contentType, contentId) => {
  if (!contentId || contentType === "none") {
    return null;
  }

  try {
    let item = null;
    if (contentType === "series") {
      item = await Series.findById(contentId).select("title poster banner slug").lean();
    } else if (contentType === "movie") {
      item = await Movie.findById(contentId).select("title poster banner slug").lean();
    }

    if (!item) {
      item = await Movie.findById(contentId).select("title poster banner slug").lean();
      if (!item) {
        item = await Series.findById(contentId).select("title poster banner slug").lean();
      }
    }

    if (item) {
      return {
        id: item._id.toString(),
        title: item.title || "",
        poster: item.poster || "",
        banner: item.banner || "",
        contentType: contentType === "series" ? "series" : "movie",
        slug: item.slug || "",
      };
    }
  } catch (err) {
    console.error("Error resolving content snapshot:", err);
  }
  return null;
};

/**
 * Create a new App Popup
 * POST /api/admin/app-popup
 */
exports.createPopup = async (req, res) => {
  try {
    const {
      title = "",
      description,
      imageUrl,
      contentType = "none",
      contentId,
      actionButtonText = "Watch Now",
      actionUrl,
      targetPlatform = "app",
      isActive = true,
      priority = 0,
    } = req.body;

    if (!description || !description.trim()) {
      return res.status(400).json({ success: false, message: "Popup description / paragraph is required" });
    }

    let finalImageUrl = (imageUrl || "").trim();
    let finalActionUrl = (actionUrl || "").trim();
    let contentSnapshot = null;

    if (contentId && contentType !== "none") {
      contentSnapshot = await resolveContentSnapshot(contentType, contentId);
      if (contentSnapshot) {
        if (!finalImageUrl) {
          finalImageUrl = contentSnapshot.banner || contentSnapshot.poster || "";
        }
        if (!finalActionUrl) {
          finalActionUrl = `/${contentSnapshot.contentType}/${contentSnapshot.slug || contentSnapshot.id}`;
        }
      }
    }

    if (!finalImageUrl) {
      return res.status(400).json({
        success: false,
        message: "Popup image is required (upload an image or enter an image URL)",
      });
    }

    const popup = await AppPopup.create({
      title: (title || contentSnapshot?.title || "").trim(),
      description: description.trim(),
      imageUrl: finalImageUrl,
      contentType: contentSnapshot ? contentSnapshot.contentType : contentType,
      contentId: contentSnapshot ? contentId : null,
      contentSnapshot,
      actionButtonText: (actionButtonText || "Watch Now").trim(),
      actionUrl: finalActionUrl,
      targetPlatform: targetPlatform || "app",
      isActive: Boolean(isActive),
      priority: Number(priority) || 0,
      createdBy: req.user?.id || req.user?._id,
    });

    res.status(201).json({
      success: true,
      message: "App update popup created successfully",
      data: popup,
    });
  } catch (error) {
    console.error("createPopup error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get all App Popups
 * GET /api/admin/app-popup
 */
exports.getAllPopups = async (req, res) => {
  try {
    const { platform, status, search } = req.query;
    const query = {};

    if (status === "active") query.isActive = true;
    if (status === "inactive") query.isActive = false;

    if (platform && platform !== "all") {
      query.$or = [{ targetPlatform: platform }, { targetPlatform: "all" }];
    }

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ title: regex }, { description: regex }];
    }

    const popups = await AppPopup.find(query).sort({ createdAt: -1 });

    const totalCount = await AppPopup.countDocuments();
    const activeCount = await AppPopup.countDocuments({ isActive: true });

    res.status(200).json({
      success: true,
      count: popups.length,
      stats: {
        total: totalCount,
        active: activeCount,
        inactive: totalCount - activeCount,
      },
      data: popups,
    });
  } catch (error) {
    console.error("getAllPopups error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get single App Popup by ID
 * GET /api/admin/app-popup/:id
 */
exports.getPopupById = async (req, res) => {
  try {
    const popup = await AppPopup.findById(req.params.id);
    if (!popup) {
      return res.status(404).json({ success: false, message: "Popup not found" });
    }

    res.status(200).json({ success: true, data: popup });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update App Popup
 * PUT /api/admin/app-popup/:id
 */
exports.updatePopup = async (req, res) => {
  try {
    const popup = await AppPopup.findById(req.params.id);
    if (!popup) {
      return res.status(404).json({ success: false, message: "Popup not found" });
    }

    const {
      title,
      description,
      imageUrl,
      contentType,
      contentId,
      actionButtonText,
      actionUrl,
      targetPlatform,
      isActive,
      priority,
    } = req.body;

    if (title !== undefined) popup.title = title.trim();
    if (description !== undefined) popup.description = description.trim();
    if (imageUrl !== undefined) popup.imageUrl = imageUrl.trim();
    if (actionButtonText !== undefined) popup.actionButtonText = actionButtonText.trim();
    if (actionUrl !== undefined) popup.actionUrl = actionUrl.trim();
    if (targetPlatform !== undefined) popup.targetPlatform = targetPlatform;
    if (isActive !== undefined) popup.isActive = Boolean(isActive);
    if (priority !== undefined) popup.priority = Number(priority) || 0;

    // Handle Content change
    if (contentType !== undefined || contentId !== undefined) {
      const finalContentType = contentType !== undefined ? contentType : popup.contentType;
      const finalContentId = contentId !== undefined ? contentId : popup.contentId;

      if (finalContentId && finalContentType !== "none") {
        const snapshot = await resolveContentSnapshot(finalContentType, finalContentId);
        popup.contentType = finalContentType;
        popup.contentId = finalContentId;
        popup.contentSnapshot = snapshot;
        if (!popup.actionUrl && snapshot) {
          popup.actionUrl = `/${snapshot.contentType}/${snapshot.slug || snapshot.id}`;
        }
      } else {
        popup.contentType = "none";
        popup.contentId = null;
        popup.contentSnapshot = null;
      }
    }

    await popup.save();

    res.status(200).json({
      success: true,
      message: "Popup updated successfully",
      data: popup,
    });
  } catch (error) {
    console.error("updatePopup error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Toggle Popup Active / Inactive Status
 * PATCH /api/admin/app-popup/:id/toggle
 */
exports.togglePopupStatus = async (req, res) => {
  try {
    const popup = await AppPopup.findById(req.params.id);
    if (!popup) {
      return res.status(404).json({ success: false, message: "Popup not found" });
    }

    popup.isActive = !popup.isActive;
    await popup.save();

    res.status(200).json({
      success: true,
      message: `Popup ${popup.isActive ? "enabled" : "disabled"} successfully`,
      data: popup,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete App Popup
 * DELETE /api/admin/app-popup/:id
 */
exports.deletePopup = async (req, res) => {
  try {
    const popup = await AppPopup.findByIdAndDelete(req.params.id);
    if (!popup) {
      return res.status(404).json({ success: false, message: "Popup not found" });
    }

    res.status(200).json({
      success: true,
      message: "Popup deleted successfully",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Upload Popup Image
 * POST /api/admin/app-popup/upload-image
 */
exports.uploadPopupImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No image file provided" });
    }

    const imageUrl = req.file.cdnUrl || req.file.path || req.file.url;
    res.status(200).json({
      success: true,
      message: "Image uploaded successfully",
      imageUrl,
    });
  } catch (error) {
    console.error("uploadPopupImage error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
