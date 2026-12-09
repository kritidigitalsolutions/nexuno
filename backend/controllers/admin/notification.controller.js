const Notification = require("../../models/notification.model");
const User = require("../../models/user.model");
const Subscription = require("../../models/subscription.model");
const Movie = require("../../models/movie.model");
const Series = require("../../models/series.model");
const Plan = require("../../models/plan.model");
const {
  sendPushNotification,
  sendMulticastPushNotification,
} = require("../../utils/fcm.service");

/**
 * Send notification to All Users, Subscribers Only, or a Specific User
 * POST /api/admin/notifications/send
 */
exports.sendNotification = async (req, res) => {
  try {
    const {
      title,
      message,
      type,
      imageUrl,
      attachmentType = "none",
      contentId,
      contentType,
      subscriptionPlanId,
      sendTo,
      targetUser,
      actionUrl,
    } = req.body;

    if (!title || !message) {
      return res.status(400).json({
        success: false,
        message: "Title and message are required",
      });
    }

    let finalImageUrl = (imageUrl || "").trim();
    let finalActionUrl = (actionUrl || "").trim();
    let contentSnapshot = null;
    let subscriptionPlanSnapshot = null;

    // Handle Content Attachment
    if (attachmentType === "content" && contentId) {
      let contentItem = null;
      if (contentType === "series") {
        contentItem = await Series.findById(contentId)
          .select("title poster banner slug")
          .lean();
      } else {
        contentItem = await Movie.findById(contentId)
          .select("title poster banner slug")
          .lean();
        if (!contentItem) {
          contentItem = await Series.findById(contentId)
            .select("title poster banner slug")
            .lean();
        }
      }

      if (contentItem) {
        contentSnapshot = {
          id: contentItem._id.toString(),
          title: contentItem.title || "",
          poster: contentItem.poster || "",
          banner: contentItem.banner || "",
          contentType: contentType || "movie",
          slug: contentItem.slug || "",
        };

        if (!finalImageUrl) {
          finalImageUrl = contentItem.banner || contentItem.poster || "";
        }

        if (!finalActionUrl) {
          finalActionUrl = `/${contentSnapshot.contentType}/${
            contentItem.slug || contentItem._id
          }`;
        }
      }
    }

    // Handle Subscription Plan Attachment
    if (attachmentType === "subscription" && subscriptionPlanId) {
      const planItem = await Plan.findById(subscriptionPlanId)
        .select("name price duration planType")
        .lean();
      if (planItem) {
        subscriptionPlanSnapshot = {
          id: planItem._id.toString(),
          name: planItem.name || "",
          price: planItem.price || 0,
          duration: planItem.duration || 0,
          planType: planItem.planType || "monthly",
        };

        if (!finalActionUrl) {
          finalActionUrl = "/plans";
        }
      }
    }

    // Determine target users & payload
    const payload = {
      title: title.trim(),
      message: message.trim(),
      type: type || "GENERAL",
      imageUrl: finalImageUrl,
      attachmentType: ["content", "subscription"].includes(attachmentType)
        ? attachmentType
        : "none",
      contentId: attachmentType === "content" && contentId ? contentId : null,
      contentType: attachmentType === "content" ? contentType || "movie" : null,
      contentSnapshot,
      subscriptionPlanId:
        attachmentType === "subscription" && subscriptionPlanId
          ? subscriptionPlanId
          : null,
      subscriptionPlanSnapshot,
      metadata: {
        actionUrl: finalActionUrl,
        contentId: contentId ? String(contentId) : "",
        contentType: contentType || "",
        planId: subscriptionPlanId ? String(subscriptionPlanId) : "",
        attachmentType,
        imageUrl: finalImageUrl,
      },
      createdBy: req.user.id,
      sentAt: new Date(),
    };

    let users = [];

    if (sendTo === "SPECIFIC_USER") {
      payload.targetUser = targetUser;
      payload.targetUserType = "SPECIFIC_USER";

      users = await User.find({
        _id: targetUser,
        fcmToken: { $type: "string", $ne: "" },
      }).select("_id name email phone fcmToken");
    } else if (sendTo === "SUBSCRIBERS") {
      payload.targetUser = null;
      payload.targetUserType = "SUBSCRIBERS";

      const subscribedUserIds = await Subscription.distinct("user", {
        status: "active",
        endDate: { $gte: new Date() },
      });

      users = await User.find({
        _id: { $in: subscribedUserIds },
        fcmToken: { $type: "string", $ne: "" },
      }).select("_id name email phone fcmToken");
    } else {
      payload.targetUser = null;
      payload.targetUserType = "ALL";

      users = await User.find({
        fcmToken: { $type: "string", $ne: "" },
      }).select("_id name email phone fcmToken");
    }

    // 1. Immediately create and save notification in DB
    payload.deliveryStats = {
      totalTargeted: users.length,
      sent: 0,
      failed: 0,
    };
    const notification = await Notification.create(payload);

    // 2. Respond IMMEDIATELY to Admin UI so there is ZERO waiting or stuck button!
    res.status(201).json({
      success: true,
      message: "Notification sent successfully",
      data: notification,
      pushReport: {
        totalUsers: users.length,
        status: "dispatched",
      },
    });

    // 3. Dispatch FCM Push Notifications in background asynchronously (batched & non-blocking)
    const tokens = users.map((u) => u.fcmToken).filter(Boolean);
    if (tokens.length > 0) {
      (async () => {
        try {
          const result = await sendMulticastPushNotification({
            tokens,
            title: payload.title,
            body: payload.message,
            imageUrl: finalImageUrl || undefined,
            data: {
              notificationId: notification._id.toString(),
              type: payload.type,
              imageUrl: finalImageUrl,
              attachmentType: payload.attachmentType,
              contentId: contentId ? String(contentId) : "",
              contentType: contentType || "",
              contentTitle: contentSnapshot?.title || "",
              contentPoster: contentSnapshot?.poster || "",
              subscriptionPlanId: subscriptionPlanId
                ? String(subscriptionPlanId)
                : "",
              planName: subscriptionPlanSnapshot?.name || "",
              planPrice: subscriptionPlanSnapshot?.price
                ? String(subscriptionPlanSnapshot.price)
                : "",
              actionUrl: finalActionUrl || "",
              click_action: "FLUTTER_NOTIFICATION_CLICK",
            },
          });

          await Notification.findByIdAndUpdate(notification._id, {
            deliveryStats: {
              totalTargeted: tokens.length,
              sent: result.sent || 0,
              failed: result.failed || 0,
            },
          });
          console.log(
            `✅ FCM Multicast push completed for ${notification._id}: ${result.sent} sent, ${result.failed} failed out of ${tokens.length}`
          );
        } catch (pushErr) {
          console.error("Background FCM Push Dispatch Error:", pushErr);
        }
      })();
    }
  } catch (error) {
    console.error("sendNotification error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Upload image for notification
 * POST /api/admin/notifications/upload-image
 */
exports.uploadImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No image file provided",
      });
    }

    const imageUrl = req.file.cdnUrl || req.file.path || req.file.url;
    return res.status(200).json({
      success: true,
      message: "Image uploaded successfully",
      imageUrl,
    });
  } catch (error) {
    console.error("uploadImage error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Get notification summary stats (totalSent, delivered, failed)
 * GET /api/admin/notifications/stats
 */
exports.getNotificationStats = async (req, res) => {
  try {
    const notifications = await Notification.find({ isActive: true })
      .select("deliveryStats targetUserType")
      .lean();

    let totalNotifications = notifications.length;
    let delivered = 0;
    let failed = 0;

    notifications.forEach((n) => {
      if (n.deliveryStats) {
        delivered += n.deliveryStats.sent || 0;
        failed += n.deliveryStats.failed || 0;
      }
    });

    res.status(200).json({
      success: true,
      stats: {
        totalSent: totalNotifications,
        delivered,
        failed,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Get notifications list for admin
 * GET /api/admin/notifications
 */
exports.getNotifications = async (req, res) => {
  try {
    const { search, type } = req.query;
    const query = { isActive: true };

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ title: regex }, { message: regex }];
    }

    if (type && type !== "ALL") {
      query.type = type;
    }

    const data = await Notification.find(query)
      .populate("targetUser", "name email phone")
      .populate("subscriptionPlanId", "name price planType")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Get single notification by ID
 * GET /api/admin/notifications/:id
 */
exports.getNotificationById = async (req, res) => {
  try {
    const notification = await Notification.findById(req.params.id)
      .populate("targetUser", "name email phone")
      .populate("subscriptionPlanId", "name price duration planType");

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
      });
    }

    res.status(200).json({
      success: true,
      data: notification,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Archive / delete notification
 * DELETE /api/admin/notifications/:id
 */
exports.deleteNotification = async (req, res) => {
  try {
    const notification = await Notification.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { returnDocument: "after" }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Notification archived successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Mark a single notification as read by admin
 * PATCH /api/admin/notifications/:id/read
 */
exports.markAsRead = async (req, res) => {
  try {
    const notif = await Notification.findByIdAndUpdate(
      req.params.id,
      {
        isRead: true,
        readAt: new Date(),
        $addToSet: {
          readBy: { user: req.user.id, readAt: new Date() },
        },
      },
      { returnDocument: "after" }
    );

    if (!notif) {
      return res
        .status(404)
        .json({ success: false, message: "Notification not found" });
    }

    res.status(200).json({ success: true, data: notif });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Count unread notifications for admin
 * GET /api/admin/notifications/unread-count
 */
exports.getUnreadCount = async (req, res) => {
  try {
    const count = await Notification.countDocuments({
      isRead: false,
      isActive: true,
    });
    res.status(200).json({ success: true, count });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
