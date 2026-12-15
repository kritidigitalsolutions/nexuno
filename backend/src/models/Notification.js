import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = ['new_releases', 'episodes', 'subscriptions', 'offers', 'continue_watching'];
export const NOTIFICATION_AUDIENCES = ['all', 'subscribers'];

/** In-app notification written in the Studio Panel. */
const notificationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    type: { type: String, enum: NOTIFICATION_TYPES, default: 'new_releases', index: true },
    audience: { type: String, enum: NOTIFICATION_AUDIENCES, default: 'all' },
    status: { type: String, enum: ['draft', 'published'], default: 'draft', index: true },
    content: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', default: null },
    publishedAt: { type: Date, default: null },
    // Outcome of the last push for this notification (services/pushService.js sendNotification).
    lastPush: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { collection: 'notifications', timestamps: true }
);

notificationSchema.index({ status: 1, publishedAt: -1 });

/**
 * Which user has read which notification. `deletedAt` is set when the user deletes it from their
 * Notifications screen: it is hidden for that user only (a notification is shared by everyone).
 */
const notificationReadSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'AppUser', required: true },
    notification: { type: mongoose.Schema.Types.ObjectId, ref: 'Notification', required: true },
    deletedAt: { type: Date, default: null },
  },
  { collection: 'notification_reads', timestamps: true }
);

notificationReadSchema.index({ user: 1, notification: 1 }, { unique: true });

export const Notification = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
export const NotificationRead =
  mongoose.models.NotificationRead || mongoose.model('NotificationRead', notificationReadSchema);
