const AppPopup = require("../models/appPopup.model");

/**
 * Get the currently active popup(s) for the user app
 * GET /api/app-popup/active
 * Query params: ?platform=app (or website, all)
 */
exports.getActivePopup = async (req, res) => {
  try {
    const platform = (req.query.platform || "app").toLowerCase();

    const query = {
      isActive: true,
      $or: [{ targetPlatform: platform }, { targetPlatform: "all" }],
    };

    const activePopups = await AppPopup.find(query)
      .sort({ priority: -1, createdAt: -1 })
      .lean();

    const primaryPopup = activePopups.length > 0 ? activePopups[0] : null;

    res.status(200).json({
      success: true,
      hasActivePopup: Boolean(primaryPopup),
      popup: primaryPopup
        ? {
            id: primaryPopup._id,
            _id: primaryPopup._id,
            title: primaryPopup.title || "",
            description: primaryPopup.description,
            imageUrl: primaryPopup.imageUrl,
            contentType: primaryPopup.contentType,
            contentId: primaryPopup.contentId,
            content: primaryPopup.contentSnapshot,
            actionButtonText: primaryPopup.actionButtonText || "Watch Now",
            actionUrl: primaryPopup.actionUrl || "",
            targetPlatform: primaryPopup.targetPlatform,
            priority: primaryPopup.priority,
            createdAt: primaryPopup.createdAt,
          }
        : null,
      popups: activePopups.map((p) => ({
        id: p._id,
        _id: p._id,
        title: p.title || "",
        description: p.description,
        imageUrl: p.imageUrl,
        contentType: p.contentType,
        contentId: p.contentId,
        content: p.contentSnapshot,
        actionButtonText: p.actionButtonText || "Watch Now",
        actionUrl: p.actionUrl || "",
        targetPlatform: p.targetPlatform,
        priority: p.priority,
        createdAt: p.createdAt,
      })),
    });
  } catch (error) {
    console.error("getActivePopup error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch active popup",
      error: error.message,
    });
  }
};

/**
 * Record action button completion (When user clicks the Action Button e.g. "Watch Now")
 * POST /api/app-popup/:id/action-completed
 */
exports.recordActionCompleted = async (req, res) => {
  try {
    await AppPopup.findByIdAndUpdate(req.params.id, {
      $inc: { clicksCount: 1, actionCompletedCount: 1 },
    });
    res.status(200).json({
      success: true,
      message: "Action button clicked. This popup should be dismissed permanently in the app.",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Record a click on the popup action button (Alias)
 * POST /api/app-popup/:id/click
 */
exports.recordClick = async (req, res) => {
  try {
    await AppPopup.findByIdAndUpdate(req.params.id, {
      $inc: { clicksCount: 1, actionCompletedCount: 1 },
    });
    res.status(200).json({ success: true, message: "Click recorded" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Record a view impression of the popup
 * POST /api/app-popup/:id/view
 */
exports.recordView = async (req, res) => {
  try {
    await AppPopup.findByIdAndUpdate(req.params.id, {
      $inc: { viewsCount: 1 },
    });
    res.status(200).json({ success: true, message: "View recorded" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
