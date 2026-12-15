import mongoose from 'mongoose';
import { slugify } from './slug.js';

export const CONTENT_TYPES = ['film', 'series', 'documentary', 'short'];
export const CONTENT_STATUSES = ['draft', 'scheduled', 'published'];
export const CONTENT_ACCESS = ['free', 'subscription'];
/** Age ratings, lowest to highest; parental controls allow everything up to the chosen rating. */
/** auto = detect from the URL (.m3u8 → HLS); file = progressive MP4/WebM. */
export const MEDIA_FORMATS = ['auto', 'hls', 'dash', 'file', 'image', 'vtt'];

export const AGE_RATINGS = ['U', 'U/A 7+', 'U/A 13+', 'U/A 16+', 'A'];

const mediaSchema = new mongoose.Schema(
  {
    url: { type: String, trim: true, required: true },
    format: { type: String, enum: MEDIA_FORMATS, default: 'auto' },
  },
  { _id: false }
);

const castSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    role: { type: String, trim: true, default: '' },
    image: { type: String, default: '' },
  },
  { _id: false }
);

const subtitleSchema = new mongoose.Schema(
  {
    language: { type: String, required: true, trim: true },
    label: { type: String, trim: true, default: '' },
    file: { type: mediaSchema, required: true },
  },
  { _id: true }
);

/**
 * A title in the catalog: a film, series, documentary or short. Series episodes live in the
 * Episode collection (as in the reference backend).
 */
const contentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    slug: { type: String, unique: true, index: true },
    type: { type: String, enum: CONTENT_TYPES, default: 'film', index: true },
    originalTitle: { type: String, trim: true, default: '' },
    description: { type: String, default: '' },
    genres: [{ type: String, trim: true }],
    language: { type: String, trim: true, default: 'Hindi' },
    tags: [{ type: String, trim: true }],
    releaseDate: { type: Date, default: null },
    releaseYear: { type: Number, default: null },
    ageRating: { type: String, enum: [...AGE_RATINGS, ''], default: '' },
    runtimeMinutes: { type: Number, min: 0, default: 0 },
    cast: [castSchema],
    director: { type: String, trim: true, default: '' },
    producer: { type: String, trim: true, default: '' },
    categories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category', index: true }],
    access: { type: String, enum: CONTENT_ACCESS, default: 'subscription' },
    status: { type: String, enum: CONTENT_STATUSES, default: 'draft', index: true },
    publishAt: { type: Date, default: null },
    territories: [{ type: String, trim: true }],

    // Home hero banner: featured titles, lowest bannerPriority first.
    isFeatured: { type: Boolean, default: false },
    bannerPriority: { type: Number, default: 0 },
    // Higher priority appears first in lists; 0 = none. The Studio shows it as "priority 1 = first"
    // (services/adminCatalogService.js studioPriority).
    priority: { type: Number, default: 0 },

    media: {
      video: { type: mediaSchema, default: null },
      trailer: { type: mediaSchema, default: null },
      poster: { type: mediaSchema, default: null },
      thumbnail: { type: mediaSchema, default: null },
    },
    subtitles: [subtitleSchema],

    totalSeasons: { type: Number, default: 0, min: 0 },
    totalEpisodes: { type: Number, default: 0, min: 0 },
    // Play count, used for Trending Now / Popular.
    views: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  },
  { collection: 'contents', timestamps: true }
);

// Slug is set once, from the title, and kept unique with a time suffix.
contentSchema.pre('validate', function setSlug() {
  if (!this.slug && this.title) this.slug = `${slugify(this.title) || 'title'}-${Date.now().toString(36)}`;
  if (this.releaseDate && !this.releaseYear) this.releaseYear = this.releaseDate.getUTCFullYear();
});

contentSchema.index({ status: 1, type: 1, priority: -1, createdAt: -1 });
contentSchema.index({ status: 1, views: -1 });
contentSchema.index({ isFeatured: 1, bannerPriority: 1 });
export const Content = mongoose.models.Content || mongoose.model('Content', contentSchema);
