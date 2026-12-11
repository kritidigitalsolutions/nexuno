import mongoose from 'mongoose';

/**
 * One row per sign-in (sign up, login, password reset), with the last activity seen on it, as in
 * the reference backend's UserLoginLog.
 */
const userLoginLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'AppUser', required: true, index: true },
    name: { type: String, trim: true, default: '' },
    mobile: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    event: { type: String, enum: ['signup', 'login', 'password_reset'], default: 'login' },
    authProvider: { type: String, enum: ['otp', 'google'], default: 'otp' },
    ipAddress: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    loginAt: { type: Date, default: Date.now },
    lastActiveAt: { type: Date, default: Date.now },
    sessionDurationSec: { type: Number, default: 0 },
  },
  { collection: 'user_login_logs', timestamps: true }
);

userLoginLogSchema.index({ loginAt: -1 });
userLoginLogSchema.index({ userId: 1, loginAt: -1 });

export const UserLoginLog = mongoose.models.UserLoginLog || mongoose.model('UserLoginLog', userLoginLogSchema);
