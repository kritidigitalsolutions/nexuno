import mongoose from 'mongoose';

/**
 * What an admin did with an entry of the Notifications page: read it, or removed it from the list.
 * The entries themselves come from accounts, sign-ins, plans, payments and support requests
 * (services/adminActivityService.js), so removing one deletes nothing else.
 */
const adminActivityMarkSchema = new mongoose.Schema(
  {
    admin: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', required: true },
    event: { type: String, required: true, maxlength: 80 },
    readAt: { type: Date, default: null },
    hiddenAt: { type: Date, default: null },
  },
  { collection: 'admin_activity_marks', timestamps: true }
);

adminActivityMarkSchema.index({ admin: 1, event: 1 }, { unique: true });
// Longer than the page looks back (ACTIVITY_DAYS), so a removed entry does not come back.
adminActivityMarkSchema.index({ createdAt: 1 }, { expireAfterSeconds: 200 * 24 * 60 * 60 });

export const AdminActivityMark =
  mongoose.models.AdminActivityMark || mongoose.model('AdminActivityMark', adminActivityMarkSchema);
