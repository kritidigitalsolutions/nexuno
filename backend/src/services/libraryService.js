import { NotFoundError, ValidationError } from '../errors/AppError.js';
import { Content } from '../models/Content.js';
import { Episode } from '../models/Episode.js';
import { NotificationRead } from '../models/Notification.js';
import { Watchlist } from '../models/Watchlist.js';
import { WatchProgress } from '../models/WatchProgress.js';
import { addWatchTime } from '../models/WatchTime.js';
import { formatCard, formatEpisode, visibleFilter } from './catalogService.js';
import { ratingFilter } from './profileFields.js';
import { isObjectId } from './subscriptionService.js';

const toIso = value => (value ? new Date(value).toISOString() : null);
/** Past this share of the runtime a title counts as watched and leaves Continue Watching. */
const COMPLETED_RATIO = 0.95;
/** Most that the first save of a video can add to the watch hours: it has nothing to compare with. */
const FIRST_SAVE_SECONDS = 5 * 60;

/**
 * Seconds watched since the previous save of the same video: how far the player moved, but not more
 * than twice the time that passed (2x speed), so jumping ahead is not counted as watching.
 */
function secondsWatched(previous, episodeId, position, at) {
  if (!previous || String(previous.episode ?? '') !== String(episodeId ?? '')) return Math.min(position, FIRST_SAVE_SECONDS);
  const elapsed = (at - Number(previous.lastWatchedAt)) / 1000;
  return Math.max(0, Math.min(position - previous.positionSeconds, elapsed * 2));
}

/**
 * My List (watchlist), Continue Watching and Watch History. Each profile has its own, and only sees
 * the titles its type can watch.
 */
export function createLibraryService({ now = () => Date.now() } = {}) {
  const visible = viewer => ({ ...visibleFilter(new Date(now())), ...ratingFilter(viewer.ratings) });

  async function findVisible(viewer, contentId) {
    const content = isObjectId(contentId)
      ? await Content.findOne({ _id: contentId, ...visible(viewer) }).lean()
      : null;
    if (!content) throw new NotFoundError('This title is not available.', 'CONTENT_NOT_FOUND');
    return content;
  }

  /** Joins rows that point at titles with the titles that are still visible, keeping row order. */
  async function withContent(viewer, rows) {
    const contents = await Content.find({
      _id: { $in: rows.map(row => row.content) },
      ...visible(viewer),
    }).lean();
    const byId = new Map(contents.map(item => [String(item._id), item]));
    return rows.filter(row => byId.has(String(row.content))).map(row => [row, byId.get(String(row.content))]);
  }

  return {
    async watchlist(viewer) {
      const rows = await Watchlist.find({ user: viewer.profileId }).sort({ createdAt: -1 }).limit(500).lean();
      return (await withContent(viewer, rows)).map(([row, content]) => ({ ...formatCard(content), addedAt: toIso(row.createdAt) }));
    },

    /** "+ My List". Adding a title twice is not an error. */
    async addToWatchlist(viewer, contentId) {
      const content = await findVisible(viewer, contentId);
      const entry = { user: viewer.profileId, content: content._id };
      await Watchlist.updateOne(entry, { $setOnInsert: entry }, { upsert: true });
      return { contentId: String(content._id), inWatchlist: true };
    },

    async removeFromWatchlist(viewer, contentId) {
      if (isObjectId(contentId)) await Watchlist.deleteOne({ user: viewer.profileId, content: contentId });
      return { contentId: String(contentId), inWatchlist: false };
    },

    /**
     * Saves where the player is (call it every few seconds and on pause/exit). For a series send
     * the episodeId. Near the end the title is marked completed.
     */
    async saveProgress(viewer, contentId, { episodeId, positionSeconds, durationSeconds }) {
      const content = await findVisible(viewer, contentId);
      let episode = null;
      if (content.type === 'series') {
        episode = isObjectId(episodeId) ? await Episode.findOne({ _id: episodeId, contentId: content._id }).lean() : null;
        if (!episode) throw new ValidationError('Send the episodeId of the episode being watched.', 'EPISODE_REQUIRED');
      }
      const duration = Math.max(0, Number(durationSeconds) || 0);
      const position = Math.min(Math.max(0, Number(positionSeconds) || 0), duration || Number.MAX_SAFE_INTEGER);
      const completed = duration > 0 && position >= duration * COMPLETED_RATIO;
      const at = now();
      const row = {
        episode: episode?._id ?? null,
        positionSeconds: Math.floor(position),
        durationSeconds: Math.floor(duration),
        completed,
        lastWatchedAt: new Date(at),
      };
      const previous = await WatchProgress.findOneAndUpdate(
        { user: viewer.profileId, content: content._id },
        { $set: row },
        { upsert: true, new: false }
      ).lean();
      // Reporting only: a failure here must not stop the player from saving.
      await addWatchTime(content._id, secondsWatched(previous, row.episode, row.positionSeconds, at), at).catch(() => {});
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
    async history(viewer, { limit = 50 } = {}) {
      const rows = await WatchProgress.find({ user: viewer.profileId })
        .sort({ lastWatchedAt: -1 })
        .limit(Math.min(200, Number(limit) || 50))
        .lean();
      const joined = await withContent(viewer, rows);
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

    async removeFromHistory(viewer, contentId) {
      if (isObjectId(contentId)) await WatchProgress.deleteOne({ user: viewer.profileId, content: contentId });
    },

    /** Watch History → "Clear History". */
    async clearHistory(viewer) {
      const { deletedCount } = await WatchProgress.deleteMany({ user: viewer.profileId });
      return { removed: deletedCount };
    },

    /**
     * Studio Panel → Users → View: the list and history of these profiles, newest first. Unlike the
     * app it includes titles that are unpublished, over the profile's rating or deleted (no title).
     */
    async activityOf(profileIds, { limit = 500 } = {}) {
      const owner = { user: { $in: profileIds } };
      const [saved, watched] = await Promise.all([
        Watchlist.find(owner).sort({ createdAt: -1 }).limit(limit).lean(),
        WatchProgress.find(owner).sort({ lastWatchedAt: -1 }).limit(limit).lean(),
      ]);
      const [contents, episodes] = await Promise.all([
        Content.find({ _id: { $in: [...saved, ...watched].map(row => row.content) } }, 'title type ageRating media.poster').lean(),
        Episode.find({ _id: { $in: watched.map(row => row.episode).filter(Boolean) } }, 'title seasonNumber episodeNumber').lean(),
      ]);
      const contentById = new Map(contents.map(item => [String(item._id), item]));
      const episodeById = new Map(episodes.map(item => [String(item._id), item]));
      const entry = row => {
        const content = contentById.get(String(row.content));
        return {
          id: String(row._id),
          profileId: String(row.user),
          contentId: String(row.content),
          title: content?.title ?? null,
          type: content?.type ?? null,
          ageRating: content?.ageRating || null,
          posterUrl: content?.media?.poster?.url ?? null,
        };
      };
      return {
        watchlist: saved.map(row => ({ ...entry(row), addedAt: toIso(row.createdAt) })),
        watchHistory: watched.map(row => {
          const episode = episodeById.get(String(row.episode));
          return {
            ...entry(row),
            episode: episode
              ? { seasonNumber: episode.seasonNumber, episodeNumber: episode.episodeNumber, title: episode.title }
              : null,
            positionSeconds: row.positionSeconds,
            durationSeconds: row.durationSeconds,
            completed: row.completed,
            lastWatchedAt: toIso(row.lastWatchedAt),
          };
        }),
      };
    },

    /** Removes the list and history of deleted profiles. */
    async deleteProfileData(profileIds) {
      const owner = { user: { $in: profileIds } };
      await Promise.all([Watchlist.deleteMany(owner), WatchProgress.deleteMany(owner)]);
    },

    /** Removes a deleted account's lists, history (of every profile) and notification reads. */
    async deleteUserData(userId, profileIds) {
      await Promise.all([this.deleteProfileData(profileIds), NotificationRead.deleteMany({ user: userId })]);
    },
  };
}
