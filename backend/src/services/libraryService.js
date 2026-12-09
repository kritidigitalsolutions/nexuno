import { NotFoundError, ValidationError } from '../errors/AppError.js';
import { Content } from '../models/Content.js';
import { Episode } from '../models/Episode.js';
import { NotificationRead } from '../models/Notification.js';
import { Watchlist } from '../models/Watchlist.js';
import { WatchProgress } from '../models/WatchProgress.js';
import { formatCard, formatEpisode, visibleFilter } from './catalogService.js';
import { isObjectId } from './subscriptionService.js';

const toIso = value => (value ? new Date(value).toISOString() : null);
/** Past this share of the runtime a title counts as watched and leaves Continue Watching. */
const COMPLETED_RATIO = 0.95;

/**
 * My List (watchlist), Continue Watching and Watch History for one user.
 */
export function createLibraryService({ now = () => Date.now() } = {}) {
  async function findVisible(contentId) {
    const content = isObjectId(contentId)
      ? await Content.findOne({ _id: contentId, ...visibleFilter(new Date(now())) }).lean()
      : null;
    if (!content) throw new NotFoundError('This title is not available.', 'CONTENT_NOT_FOUND');
    return content;
  }

  /** Joins rows that point at titles with the titles that are still visible, keeping row order. */
  async function withContent(rows) {
    const contents = await Content.find({
      _id: { $in: rows.map(row => row.content) },
      ...visibleFilter(new Date(now())),
    }).lean();
    const byId = new Map(contents.map(item => [String(item._id), item]));
    return rows.filter(row => byId.has(String(row.content))).map(row => [row, byId.get(String(row.content))]);
  }

  return {
    async watchlist(userId) {
      const rows = await Watchlist.find({ user: userId }).sort({ createdAt: -1 }).limit(500).lean();
      return (await withContent(rows)).map(([row, content]) => ({ ...formatCard(content), addedAt: toIso(row.createdAt) }));
    },

    /** "+ My List". Adding a title twice is not an error. */
    async addToWatchlist(userId, contentId) {
      const content = await findVisible(contentId);
      await Watchlist.updateOne({ user: userId, content: content._id }, { $setOnInsert: { user: userId, content: content._id } }, { upsert: true });
      return { contentId: String(content._id), inWatchlist: true };
    },

    async removeFromWatchlist(userId, contentId) {
      if (isObjectId(contentId)) await Watchlist.deleteOne({ user: userId, content: contentId });
      return { contentId: String(contentId), inWatchlist: false };
    },

    /**
     * Saves where the player is (call it every few seconds and on pause/exit). For a series send
     * the episodeId. Near the end the title is marked completed.
     */
    async saveProgress(userId, contentId, { episodeId, positionSeconds, durationSeconds }) {
      const content = await findVisible(contentId);
      let episode = null;
      if (content.type === 'series') {
        episode = isObjectId(episodeId) ? await Episode.findOne({ _id: episodeId, contentId: content._id }).lean() : null;
        if (!episode) throw new ValidationError('Send the episodeId of the episode being watched.', 'EPISODE_REQUIRED');
      }
      const duration = Math.max(0, Number(durationSeconds) || 0);
      const position = Math.min(Math.max(0, Number(positionSeconds) || 0), duration || Number.MAX_SAFE_INTEGER);
      const completed = duration > 0 && position >= duration * COMPLETED_RATIO;
      const row = await WatchProgress.findOneAndUpdate(
        { user: userId, content: content._id },
        {
          $set: {
            episode: episode?._id ?? null,
            positionSeconds: Math.floor(position),
            durationSeconds: Math.floor(duration),
            completed,
            lastWatchedAt: new Date(now()),
          },
        },
        { upsert: true, new: true }
      ).lean();
      return {
        contentId: String(content._id),
        episodeId: row.episode ? String(row.episode) : null,
        positionSeconds: row.positionSeconds,
        durationSeconds: row.durationSeconds,
        completed: row.completed,
        lastWatchedAt: toIso(row.lastWatchedAt),
      };
    },

    /** Watch History, newest first (the app groups it into Yesterday, 2 days ago...). */
    async history(userId, { limit = 50 } = {}) {
      const rows = await WatchProgress.find({ user: userId })
        .sort({ lastWatchedAt: -1 })
        .limit(Math.min(200, Number(limit) || 50))
        .lean();
      const joined = await withContent(rows);
      const episodes = await Episode.find({ _id: { $in: joined.map(([row]) => row.episode).filter(Boolean) } }).lean();
      const episodeById = new Map(episodes.map(item => [String(item._id), item]));
      return joined.map(([row, content]) => ({
        ...formatCard(content),
        episode: row.episode && episodeById.has(String(row.episode)) ? formatEpisode(episodeById.get(String(row.episode))) : null,
        positionSeconds: row.positionSeconds,
        durationSeconds: row.durationSeconds,
        completed: row.completed,
        lastWatchedAt: toIso(row.lastWatchedAt),
      }));
    },

    async removeFromHistory(userId, contentId) {
      if (isObjectId(contentId)) await WatchProgress.deleteOne({ user: userId, content: contentId });
    },

    /** Watch History → "Clear History". */
    async clearHistory(userId) {
      const { deletedCount } = await WatchProgress.deleteMany({ user: userId });
      return { removed: deletedCount };
    },

    /** Removes a deleted account's list, history and notification reads. */
    async deleteUserData(userId) {
      await Promise.all([
        Watchlist.deleteMany({ user: userId }),
        WatchProgress.deleteMany({ user: userId }),
        NotificationRead.deleteMany({ user: userId }),
      ]);
    },
  };
}
