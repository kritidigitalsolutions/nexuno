import mongoose from 'mongoose';

/**
 * "My List" / My Watchlist. One entry per profile and title. `user` is the profile id; the main
 * profile has the account's id.
 */
const watchlistSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'AppUser', required: true },
    content: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true },
  },
  { collection: 'watchlists', timestamps: true }
);

watchlistSchema.index({ user: 1, content: 1 }, { unique: true });
watchlistSchema.index({ user: 1, createdAt: -1 });

export const Watchlist = mongoose.models.Watchlist || mongoose.model('Watchlist', watchlistSchema);
