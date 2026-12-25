import mongoose from 'mongoose';
import { PROFILE_TYPES } from './AppUser.js';

/** Only Published banners appear in the app. */
export const BANNER_STATUSES = ['Draft', 'Published'];
/** Where a tap on the banner goes: nowhere, a title's details screen, or a web link. */
export const BANNER_LINK_TYPES = ['none', 'content', 'url'];

/**
 * Promotional banners for the app's home carousel, managed on the Studio Panel Banners page.
 * The image is uploaded (kept in the upload storage, served from /api/media/banners/:id) or an
 * external HTTPS URL.
 */
const bannerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    headline: { type: String, trim: true, maxlength: 140, default: '' },
    status: { type: String, enum: BANNER_STATUSES, default: 'Published' },
    // Profile types that see the banner. Unset on banners made before this field: see audienceOf in
    // services/bannerService.js.
    audience: { type: [{ type: String, enum: PROFILE_TYPES }], default: undefined },
    // 1 = first in the carousel. Kept as 1, 2, 3 … without gaps.
    priority: { type: Number, default: 0 },
    imageUrl: { type: String, trim: true, default: '' },
    image: {
      key: { type: String, default: '' },
      contentType: { type: String, default: '' },
      size: { type: Number, default: 0 },
      etag: { type: String, default: '' },
    },
    // Tap action (top-level fields: a nested `type` key would clash with Mongoose's schema syntax).
    linkType: { type: String, enum: BANNER_LINK_TYPES, default: 'none' },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', default: null },
    linkUrl: { type: String, trim: true, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  },
  { collection: 'banners', timestamps: true }
);

bannerSchema.index({ status: 1, priority: 1 });

export const Banner = mongoose.models.Banner || mongoose.model('Banner', bannerSchema);
