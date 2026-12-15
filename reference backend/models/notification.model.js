const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true
        },

        message: {
            type: String,
            required: true
        },

        type: {
            type: String,
            default: "GENERAL"
        },

        // Notification Image (Banner / Poster URL)
        imageUrl: {
            type: String,
            default: ""
        },

        // Attachment type: 'none', 'content', 'subscription'
        attachmentType: {
            type: String,
            enum: ["none", "content", "subscription"],
            default: "none"
        },

        // If attachmentType === 'content'
        contentId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },
        contentType: {
            type: String,
            default: null // "movie" | "series"
        },
        contentSnapshot: {
            id: String,
            title: String,
            poster: String,
            banner: String,
            contentType: String,
            slug: String
        },

        // If attachmentType === 'subscription'
        subscriptionPlanId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Plan",
            default: null
        },
        subscriptionPlanSnapshot: {
            id: String,
            name: String,
            price: Number,
            duration: Number,
            planType: String
        },

        // If null, notification is for all users or filtered by targetUserType
        targetUser: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        // Target specific user types (if targetUser is null)
        targetUserType: {
            type: String,
            default: "ALL"
        },

        // Track who has read this notification (for broadcast notifications)
        readBy: [{
            user: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User"
            },
            readAt: {
                type: Date,
                default: Date.now
            }
        }],

        // Track who has deleted this notification (for broadcast notifications)
        deletedBy: [{
            user: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User"
            },
            deletedAt: {
                type: Date,
                default: Date.now
            }
        }],

        // For single user notifications
        isRead: {
            type: Boolean,
            default: false
        },

        readAt: {
            type: Date,
            default: null
        },

        // Delivery statistics from FCM push dispatch
        deliveryStats: {
            totalTargeted: {
                type: Number,
                default: 0
            },
            sent: {
                type: Number,
                default: 0
            },
            failed: {
                type: Number,
                default: 0
            }
        },

        // Optional metadata for deep linking & mobile routing
        metadata: {
            actionUrl: String,
            contentId: String,
            contentType: String,
            planId: String,
            attachmentType: String,
            imageUrl: String,
            // legacy compatibility
            propertyId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Property"
            },
            leadId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Lead"
            },
            planIdRef: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Plan"
            }
        },

        // Who created this notification
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin"
        },

        // Is notification active/visible
        isActive: {
            type: Boolean,
            default: true
        },

        // Timestamp when notification was sent
        sentAt: {
            type: Date,
            default: Date.now
        }
    },
    { timestamps: true }
);

// Indexes for faster queries
notificationSchema.index({ targetUser: 1, createdAt: -1 });
notificationSchema.index({ targetUserType: 1, createdAt: -1 });
notificationSchema.index({ isActive: 1 });
notificationSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Notification", notificationSchema);
