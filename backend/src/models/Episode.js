import mongoose from 'mongoose';
import { MEDIA_FORMATS } from './Content.js';

const mediaSchema = new mongoose.Schema(
  {
    url: { type: String, trim: true, required: true },
    format: { type: String, enum: MEDIA_FORMATS, default: 'auto' },
  },
  { _id: false }
);

/** One episode of a series. One episode per (series, season, episode number). */
const episodeSchema = new mongoose.Schema(
  {
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true },
    seasonNumber: { type: Number, required: true, min: 1 },
    episodeNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '' },
    runtimeMinutes: { type: Number, min: 0, default: 0 },
    video: { type: mediaSchema, default: null },
    thumbnail: { type: mediaSchema, default: null },
  },
  { collection: 'episodes', timestamps: true }
);

episodeSchema.index(
  { contentId: 1, seasonNumber: 1, episodeNumber: 1 },
  { unique: true, name: 'unique_episode_per_season' }
);

export const Episode = mongoose.models.Episode || mongoose.model('Episode', episodeSchema);
