const Notification = require("../models/notification.model");
const User = require("../models/user.model");
const Subscription = require("../models/subscription.model");
const Movie = require("../models/movie.model");
const Series = require("../models/series.model");
const Plan = require("../models/plan.model");
const mongoose = require("mongoose");

/**
 * Format notification for user app
 */
const formatNotification = (notification, userId) => {
    let isRead = false;

    if (notification.targetUser) {
        isRead = Boolean(notification.isRead);
    } else if (Array.isArray(notification.readBy)) {
        isRead = notification.readBy.some(
            r => r.user && r.user.toString() === userId.toString()
        );
    }

    // Build content attachment if present
    let content = null;
    if (notification.attachmentType === "content") {
        if (notification.contentSnapshot && notification.contentSnapshot.title) {
            content = notification.contentSnapshot;
        } else if (notification.contentId) {
            content = {
                id: notification.contentId._id || notification.contentId,
                title: notification.contentId.title || "",
                poster: notification.contentId.poster || "",
                banner: notification.contentId.banner || "",
                contentType: notification.contentType || "movie",
                slug: notification.contentId.slug || ""
            };
        }
    }

    // Build subscription plan attachment if present
    let subscriptionPlan = null;
    if (notification.attachmentType === "subscription") {
        if (notification.subscriptionPlanSnapshot && notification.subscriptionPlanSnapshot.name) {
            subscriptionPlan = notification.subscriptionPlanSnapshot;
        } else if (notification.subscriptionPlanId) {
            subscriptionPlan = {
                id: notification.subscriptionPlanId._id || notification.subscriptionPlanId,
                name: notification.subscriptionPlanId.name || "",
                price: notification.subscriptionPlanId.price || 0,
                duration: notification.subscriptionPlanId.duration || 0,
                planType: notification.subscriptionPlanId.planType || "monthly"
            };
        }
    }

    return {
        _id: notification._id,
        id: notification._id,
        title: notification.title,
        message: notification.message,
        type: notification.type || "GENERAL",
        imageUrl: notification.imageUrl || "",
        attachmentType: notification.attachmentType || "none",
        content,
        subscriptionPlan,
        actionUrl: notification.metadata?.actionUrl || (content ? `/${content.contentType || 'movie'}/${content.slug || content.id}` : ""),
        metadata: {
            actionUrl: notification.metadata?.actionUrl || "",
            contentId: notification.contentId || content?.id || "",
            contentType: notification.contentType || content?.contentType || "",
            planId: notification.subscriptionPlanId || subscriptionPlan?.id || "",
            attachmentType: notification.attachmentType || "none"
        },
        isRead,
        readAt: notification.readAt || null,
        sentAt: notification.sentAt || notification.createdAt,
        createdAt: notification.createdAt
    };
};

/**
 * Build the query that limits a user to the notifications meant for them:
 *  - notifications sent to this user specifically (targetUser === userId), and
 *  - broadcasts (ALL / INDIVIDUAL / SUBSCRIBERS) created on or after the
 *    user's signup, so a new account never sees older broadcasts.
 * Notifications the user deleted are excluded.
 * Returns null when the user no longer exists (e.g. deleted by admin).
 */
const getVisibilityQuery = async (userId) => {
    const [user, activeSubscription] = await Promise.all([
        User.findById(userId).select("createdAt").lean(),
        Subscription.exists({
            user: userId,
            status: "active",
            endDate: { $gte: new Date() }
        })
    ]);

    if (!user) return null;

    const joinedAt = user.createdAt || userId.getTimestamp();
    const broadcastTypes = ["ALL", "INDIVIDUAL"];
    if (activeSubscription) broadcastTypes.push("SUBSCRIBERS");

    return {
        isActive: true,
        "deletedBy.user": { $ne: userId },
        $or: [
            { targetUser: userId },
            {
                targetUser: null,
                targetUserType: { $in: broadcastTypes },
                createdAt: { $gte: joinedAt }
            }
        ]
    };
};

const userNotFound = (res) =>
    res.status(401).json({
        success: false,
        message: "User not found"
    });

/**
 * Get user's notifications (paginated)
 * GET /api/notifications
 */
const getMyNotifications = async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.user.id);
        const visibility = await getVisibilityQuery(userId);
        if (!visibility) return userNotFound(res);

        const { page = 1, limit = 20, unreadOnly = false, type } = req.query;
        const pageNum = Math.max(1, parseInt(page));
        const limitNum = Math.min(100, Math.max(1, parseInt(limit)));

        const query = { ...visibility };

        if (type && type !== "ALL") {
            query.type = type;
        }

        const rawNotifications = await Notification.find(query)
            .populate("subscriptionPlanId", "name price duration planType")
            .sort({ createdAt: -1 })
            .lean();

        // Format and compute isRead
        let formatted = rawNotifications.map(n => formatNotification(n, userId));

        // Filter unread only if requested
        if (unreadOnly === "true" || unreadOnly === true) {
            formatted = formatted.filter(n => !n.isRead);
        }

        const totalNotifications = formatted.length;
        const paginatedList = formatted.slice((pageNum - 1) * limitNum, pageNum * limitNum);

        res.status(200).json({
            success: true,
            notifications: paginatedList,
            pagination: {
                currentPage: pageNum,
                totalPages: Math.ceil(totalNotifications / limitNum) || 1,
                totalNotifications,
                hasMore: pageNum * limitNum < totalNotifications
            }
        });
    } catch (error) {
        console.error("Get my notifications error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch notifications",
            error: error.message
        });
    }
};

/**
 * Get single notification detail by ID
 * GET /api/notifications/:id
 */
const getNotificationById = async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.user.id);
        const notificationId = req.params.id;

        if (!mongoose.Types.ObjectId.isValid(notificationId)) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        const visibility = await getVisibilityQuery(userId);
        if (!visibility) return userNotFound(res);

        // Only return the notification if it is meant for this user
        const notification = await Notification.findOne({
            ...visibility,
            _id: notificationId
        }).populate("subscriptionPlanId", "name price duration planType");

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        // Auto mark as read when viewed
        if (notification.targetUser) {
            if (notification.targetUser.toString() === userId.toString() && !notification.isRead) {
                notification.isRead = true;
                notification.readAt = new Date();
                await notification.save();
            }
        } else {
            const alreadyRead = notification.readBy.some(
                r => r.user.toString() === userId.toString()
            );
            if (!alreadyRead) {
                notification.readBy.push({ user: userId, readAt: new Date() });
                await notification.save();
            }
        }

        const formatted = formatNotification(notification.toObject(), userId);
        formatted.isRead = true;

        res.status(200).json({
            success: true,
            notification: formatted
        });
    } catch (error) {
        console.error("Get notification by ID error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch notification details",
            error: error.message
        });
    }
};

/**
 * Get unread notification count
 * GET /api/notifications/unread-count
 */
const getUnreadCount = async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.user.id);
        const visibility = await getVisibilityQuery(userId);
        if (!visibility) return userNotFound(res);

        const notifications = await Notification.find(visibility).select("_id targetUser isRead readBy").lean();

        let unreadCount = 0;

        for (const notification of notifications) {
            if (notification.targetUser) {
                if (!notification.isRead) {
                    unreadCount++;
                }
            } else {
                const hasRead = Array.isArray(notification.readBy) && notification.readBy.some(
                    r => r.user && r.user.toString() === userId.toString()
                );
                if (!hasRead) {
                    unreadCount++;
                }
            }
        }

        res.status(200).json({
            success: true,
            unreadCount
        });
    } catch (error) {
        console.error("Get unread count error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to get unread count",
            error: error.message
        });
    }
};

/**
 * Mark single notification as read
 * PATCH /api/notifications/:id/read
 */
const markAsRead = async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.user.id);
        const notificationId = req.params.id;

        if (!mongoose.Types.ObjectId.isValid(notificationId)) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        const visibility = await getVisibilityQuery(userId);
        if (!visibility) return userNotFound(res);

        // Only notifications meant for this user can be marked as read
        const notification = await Notification.findOne({
            ...visibility,
            _id: notificationId
        });

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        if (notification.targetUser) {
            notification.isRead = true;
            notification.readAt = new Date();
        } else {
            const alreadyRead = notification.readBy.some(
                r => r.user && r.user.toString() === userId.toString()
            );

            if (!alreadyRead) {
                notification.readBy.push({
                    user: userId,
                    readAt: new Date()
                });
            }
        }

        await notification.save();

        res.status(200).json({
            success: true,
            message: "Notification marked as read"
        });
    } catch (error) {
        console.error("Mark as read error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to mark notification as read",
            error: error.message
        });
    }
};

/**
 * Mark all notifications as read
 * PATCH /api/notifications/read-all
 */
const markAllAsRead = async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.user.id);
        const visibility = await getVisibilityQuery(userId);
        if (!visibility) return userNotFound(res);

        const now = new Date();

        await Promise.all([
            // Notifications sent to this user specifically
            Notification.updateMany(
                { ...visibility, targetUser: userId, isRead: false },
                { isRead: true, readAt: now }
            ),
            // Broadcasts this user can see - add user to readBy array
            Notification.updateMany(
                { ...visibility, targetUser: null, "readBy.user": { $ne: userId } },
                { $push: { readBy: { user: userId, readAt: now } } }
            )
        ]);

        res.status(200).json({
            success: true,
            message: "All notifications marked as read"
        });
    } catch (error) {
        console.error("Mark all as read error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to mark all notifications as read",
            error: error.message
        });
    }
};

/**
 * Delete notification for user (soft delete)
 * DELETE /api/notifications/:id
 */
const deleteNotification = async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.user.id);
        const notificationId = req.params.id;

        if (!mongoose.Types.ObjectId.isValid(notificationId)) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        const visibility = await getVisibilityQuery(userId);
        if (!visibility) return userNotFound(res);

        // Only notifications meant for this user can be deleted.
        // Already-deleted ones are still matched so we can answer "already deleted".
        const scope = { ...visibility, _id: notificationId };
        delete scope["deletedBy.user"];
        const notification = await Notification.findOne(scope);

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        if (notification.targetUser) {
            notification.isActive = false;
            await notification.save();
        } else {
            const alreadyDeleted = notification.deletedBy.some(
                d => d.user && d.user.toString() === userId.toString()
            );

            if (alreadyDeleted) {
                return res.status(400).json({
                    success: false,
                    message: "Notification already deleted"
                });
            }

            notification.deletedBy.push({
                user: userId,
                deletedAt: new Date()
            });
            await notification.save();
        }

        res.status(200).json({
            success: true,
            message: "Notification deleted successfully"
        });
    } catch (error) {
        console.error("Delete notification error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to delete notification",
            error: error.message
        });
    }
};

module.exports = {
    getMyNotifications,
    getNotificationById,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification
};
