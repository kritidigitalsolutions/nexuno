import mongoose from 'mongoose';

export const ADMIN_ROLES = ['super_admin', 'admin'];

const adminUserSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Admin email is required.'],
      trim: true,
      lowercase: true,
      maxlength: 254,
      unique: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address.'],
    },
    name: { type: String, trim: true, maxlength: 120, default: 'Nexuno Studio' },
    role: { type: String, enum: ADMIN_ROLES, default: 'admin' },
    passwordHash: { type: String, required: true },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    // Notifications page: entries up to these times are read / removed from this admin's list.
    activityReadAt: { type: Date, default: null },
    activityClearedAt: { type: Date, default: null },
  },
  {
    collection: 'admin_users',
    timestamps: true,
  }
);

export const AdminUser = mongoose.models.AdminUser || mongoose.model('AdminUser', adminUserSchema);
