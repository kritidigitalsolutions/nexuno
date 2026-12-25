import mongoose from 'mongoose';

/**
 * Where a user stopped in a title (Continue Watching and Watch History). One entry per
 * profile and title; for a series it points at the last episode played. `user` is the profile id; the
 * main profile has the account's id.
 */
const watchProgressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'AppUser', required: true },
    content: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true },
    episode: { type: mongoose.Schema.Types.ObjectId, ref: 'Episode', default: null },
    positionSeconds: { type: Number, min: 0, default: 0 },
    durationSeconds: { type: Number, min: 0, default: 0 },
    completed: { type: Boolean, default: false },
    lastWatchedAt: { type: Date, default: Date.now },
  },
  { collection: 'watch_progress', timestamps: true }
);

watchProgressSchema.index({ user: 1, content: 1 }, { unique: true });
watchProgressSchema.index({ user: 1, lastWatchedAt: -1 });

export const WatchProgress = mongoose.models.WatchProgress || mongoose.model('WatchProgress', watchProgressSchema);
