import mongoose from 'mongoose';

/** Collections on the Studio Panel "Avatars" page. */
export const AVATAR_CATEGORIES = ['General', 'Kids', 'Featured'];
/** Only Published avatars appear in the app's avatar picker. */
export const AVATAR_STATUSES = ['Draft', 'Published'];

/**
 * Artwork for the app's profile avatar picker ("Set up your profile" / "Edit Profile"), managed on
 * the Studio Panel Avatars page. The image is either uploaded (the file is kept in the upload
 * storage, served from /api/media/avatars/:id) or an external HTTPS URL.
 */
const avatarSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    category: { type: String, enum: AVATAR_CATEGORIES, default: 'General' },
    status: { type: String, enum: AVATAR_STATUSES, default: 'Published' },
    // Lower numbers appear first in the picker.
    sortOrder: { type: Number, default: 0 },
    // External artwork (HTTPS). Empty when the image was uploaded.
    imageUrl: { type: String, trim: true, default: '' },
    // Uploaded artwork (PNG, JPEG, WebP or AVIF, up to 5 MB); `key` is its path in the upload storage.
    image: {
      key: { type: String, default: '' },
      contentType: { type: String, default: '' },
      size: { type: Number, default: 0 },
      etag: { type: String, default: '' },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  },
  { collection: 'avatars', timestamps: true }
);

avatarSchema.index({ status: 1, sortOrder: 1, createdAt: 1 });

export const Avatar = mongoose.models.Avatar || mongoose.model('Avatar', avatarSchema);
