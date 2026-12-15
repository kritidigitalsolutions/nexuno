import mongoose from 'mongoose';

export const DEVICE_PLATFORMS = ['android', 'ios', 'web'];

/**
 * A Firebase Cloud Messaging registration token of one signed-in app install. A user can have
 * several (phone, tablet, web). The token is unique: when another account signs in on the same
 * install, the token moves to that account.
 */
const deviceTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'AppUser', required: true, index: true },
    token: { type: String, required: true, unique: true, maxlength: 4096 },
    platform: { type: String, enum: [...DEVICE_PLATFORMS, ''], default: '' },
    // The app's own install id, so a refreshed token replaces the old one of the same install.
    deviceId: { type: String, trim: true, maxlength: 200, default: '' },
    appVersion: { type: String, trim: true, maxlength: 40, default: '' },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { collection: 'device_tokens', timestamps: true }
);

deviceTokenSchema.index({ user: 1, lastSeenAt: -1 });

export const DeviceToken = mongoose.models.DeviceToken || mongoose.model('DeviceToken', deviceTokenSchema);
