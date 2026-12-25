import { ForbiddenError, NotFoundError, ValidationError } from '../errors/AppError.js';
import { Category } from '../models/Category.js';
import { Content, CONTENT_TYPES } from '../models/Content.js';
import { Episode } from '../models/Episode.js';
import { Watchlist } from '../models/Watchlist.js';
import { WatchProgress } from '../models/WatchProgress.js';
import { ratingFilter } from './profileFields.js';
import { isObjectId } from './subscriptionService.js';

const toIso = value => (value ? new Date(value).toISOString() : null);
const media = asset => (asset?.url ? { url: asset.url, format: asset.format || 'auto' } : null);
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORTS = {
  // Studio priority first (1 = top), then the most viewed.
  popular: { priority: -1, views: -1, createdAt: -1 },
  latest: { releaseDate: -1, createdAt: -1 },
  title: { title: 1 },
  featured: { priority: -1, createdAt: -1 },
};
const CARD_FIELDS =
  'title slug type media.poster media.thumbnail ageRating releaseYear language genres access runtimeMinutes totalSeasons totalEpisodes';

/** Only published titles, and scheduled titles whose release time has passed, reach the app. */
export const visibleFilter = at => ({
  $or: [{ status: 'published' }, { status: 'scheduled', publishAt: { $lte: at } }],
});

export function formatCard(content) {
  return {
    id: String(content._id),
    slug: content.slug,
    title: content.title,
    type: content.type,
    poster: media(content.media?.poster),
    thumbnail: media(content.media?.thumbnail),
    ageRating: content.ageRating || null,
    releaseYear: content.releaseYear ?? null,
    language: content.language || null,
    genres: content.genres || [],
    access: content.access,
    runtimeMinutes: content.runtimeMinutes || 0,
    totalSeasons: content.totalSeasons || 0,
    totalEpisodes: content.totalEpisodes || 0,
  };
}

export function formatEpisode(episode) {
  return {
    id: String(episode._id),
    seasonNumber: episode.seasonNumber,
    episodeNumber: episode.episodeNumber,
    title: episode.title,
    description: episode.description || '',
    runtimeMinutes: episode.runtimeMinutes || 0,
    thumbnail: media(episode.thumbnail),
  };
}

function formatProgress(progress) {
  return progress
    ? {
        episodeId: progress.episode ? String(progress.episode) : null,
        positionSeconds: progress.positionSeconds,
        durationSeconds: progress.durationSeconds,
        completed: progress.completed,
        lastWatchedAt: toIso(progress.lastWatchedAt),
      }
    : null;
}

function readPaging({ page = 1, limit = 20 } = {}) {
  const pageNumber = Math.max(1, Math.floor(Number(page) || 1));
  const size = Math.min(50, Math.max(1, Math.floor(Number(limit) || 20)));
  return { page: pageNumber, limit: size, skip: (pageNumber - 1) * size };
}

/**
 * The app's catalog: home screen, browse ("See All"), title details, episodes, More Like This,
 * search and playback. Playback runs the reference backend's protectSubscription check: titles
 * with `access: subscription` need an active plan.
 *
 * Every call takes the `viewer` (auth/httpAuth.js viewerOf): Kids and Teen profiles only ever get
 * titles with an age rating they can see; anything else does not exist for them (404).
 */
export function createCatalogService({ subscriptions, preferences, now = () => Date.now() }) {
  const visible = viewer => ({ ...visibleFilter(new Date(now())), ...ratingFilter(viewer.ratings) });

  async function findCategoryBySlug(slug) {
    const category = await Category.findOne({ slug, isActive: true }).lean();
    if (!category) throw new NotFoundError('This category was not found.', 'CATEGORY_NOT_FOUND');
    return category;
  }

  /** What the user may play right now: active plan, and the ratings Parental Controls allow. */
  async function viewerAccess(userId) {
    const [active, allows] = await Promise.all([subscriptions.getActive(userId), preferences.ratingCheck(userId)]);
    return { active: Boolean(active), allows };
  }

  /**
   * The main video URL for a film / documentary / short the user may play now; otherwise null
   * (needs a plan, blocked by Parental Controls, or a series — episodes play through the Play API).
   */
  function directVideo(content, access) {
    if (content.type === 'series') return null;
    if (content.access !== 'free' && !access.active) return null;
    if (!access.allows(content.ageRating)) return null;
    return media(content.media?.video);
  }

  /** Adds `video` to the cards of the Content (home) screen. */
  async function attachVideos(viewer, lists) {
    const all = lists.flat();
    if (!all.length) return;
    const [access, rows] = await Promise.all([
      viewerAccess(viewer.userId),
      Content.find({ _id: { $in: [...new Set(all.map(item => item.id))] } }, 'type access ageRating media.video').lean(),
    ]);
    const videos = new Map(rows.map(row => [String(row._id), directVideo(row, access)]));
    for (const item of all) item.video = videos.get(item.id) ?? null;
  }

  async function findVisible(viewer, idOrSlug) {
    const key = String(idOrSlug || '');
    const match = isObjectId(key) ? { _id: key } : { slug: key };
    const content = await Content.findOne({ ...match, ...visible(viewer) }).lean();
    if (!content) throw new NotFoundError('This title is not available.', 'CONTENT_NOT_FOUND');
    return content;
  }

  async function cards(viewer, filter, sort, limit, skip = 0) {
    const rows = await Content.find({ ...filter, ...visible(viewer) }, CARD_FIELDS).sort(sort).skip(skip).limit(limit).lean();
    return rows.map(formatCard);
  }

  /** A category row: curated titles first, in their set order, then the newest of the rest. */
  async function categoryRow(viewer, category, limit) {
    const curated = [...(category.curatedItems || [])].sort((a, b) => a.position - b.position).map(item => item.contentId);
    const pinned = curated.length
      ? await Content.find({ _id: { $in: curated }, ...visible(viewer) }, CARD_FIELDS).lean()
      : [];
    const byId = new Map(pinned.map(item => [String(item._id), item]));
    const items = curated.map(id => byId.get(String(id))).filter(Boolean).map(formatCard);
    if (items.length < limit) {
      items.push(
        ...(await cards(viewer, { categories: category._id, _id: { $nin: curated } }, SORTS.featured, limit - items.length))
      );
    }
    return { id: String(category._id), name: category.name, slug: category.slug, items: items.slice(0, limit) };
  }

  async function continueWatching(viewer, filter = {}, limit = 10) {
    const rows = await WatchProgress.find({ user: viewer.profileId, completed: false, positionSeconds: { $gt: 0 } })
      .sort({ lastWatchedAt: -1 })
      .limit(50)
      .lean();
    if (!rows.length) return [];
    const contents = await Content.find({ _id: { $in: rows.map(row => row.content) }, ...filter, ...visible(viewer) }, CARD_FIELDS).lean();
    const byId = new Map(contents.map(item => [String(item._id), item]));
    return rows
      .filter(row => byId.has(String(row.content)))
      .slice(0, limit)
      .map(row => ({ ...formatCard(byId.get(String(row.content))), progress: formatProgress(row) }));
  }

  async function playable(viewer, idOrSlug, episodeId, { purpose }) {
    const content = await findVisible(viewer, idOrSlug);
    let episode = null;
    if (content.type === 'series') {
      episode = isObjectId(episodeId)
        ? await Episode.findOne({ _id: episodeId, contentId: content._id }).lean()
        : await Episode.findOne({ contentId: content._id }).sort({ seasonNumber: 1, episodeNumber: 1 }).lean();
      if (!episode) throw new NotFoundError('This episode is not available.', 'EPISODE_NOT_FOUND');
    }
    const video = media(episode ? episode.video : content.media?.video);
    if (!video) throw new NotFoundError('This title has no video yet.', 'VIDEO_NOT_AVAILABLE');

    const active = await subscriptions.getActive(viewer.userId);
    if (content.access !== 'free' && !active) {
      throw new ForbiddenError('Subscribe to a plan to watch this title.', 'SUBSCRIPTION_REQUIRED');
    }
    if (purpose === 'download' && !active?.plan?.downloads) {
      throw new ForbiddenError('Your plan does not include downloads.', 'DOWNLOADS_NOT_INCLUDED');
    }
    await preferences.assertCanWatch(viewer.userId, content.ageRating);
    return { content, episode, video };
  }

  return {
    formatCard,

    /** Home tabs. Kids and Teen profiles only get the ones that have something for them. */
    async listCategories(viewer) {
      const filter = { isActive: true };
      if (viewer.ratings) filter._id = { $in: await Content.distinct('categories', visible(viewer)) };
      const rows = await Category.find(filter).sort({ priority: 1, name: 1 }).lean();
      return rows.map(row => ({ id: String(row._id), name: row.name, slug: row.slug, description: row.description || '' }));
    },

    /**
     * Home screen content (GET /api/app/content). Without `category` it is the "For You" tab:
     * Continue Watching, Trending Now (top 10) and one row per category. The rows (`sections`)
     * are paged with `page` / `limit` (rows per page, default 10); the other lists come on every page. With a category slug (Movies, Web Series,
     * Originals...) every list is limited to that category.
     */
    async home(viewer, { category, page, limit = 10 } = {}) {
      const selected = category ? await findCategoryBySlug(category) : null;
      const filter = selected ? { categories: selected._id } : {};
      const [categories, watching, trending] = await Promise.all([
        this.listCategories(viewer),
        continueWatching(viewer, filter),
        cards(viewer, filter, SORTS.popular, 10),
      ]);
      const rows = selected
        ? [
            { id: `${selected.slug}-popular`, name: `Popular ${selected.name}`, slug: selected.slug, items: await cards(viewer, filter, SORTS.popular, 20) },
            { id: `${selected.slug}-latest`, name: `New in ${selected.name}`, slug: selected.slug, items: await cards(viewer, filter, SORTS.latest, 20) },
          ]
        : await Promise.all(
            (await Category.find({ isActive: true }).sort({ priority: 1, name: 1 }).lean()).map(row => categoryRow(viewer, row, 12))
          );
      const sections = rows.filter(row => row.items.length);
      const paging = readPaging({ page, limit });
      const pageSections = sections.slice(paging.skip, paging.skip + paging.limit);
      await attachVideos(viewer, [watching, trending, ...pageSections.map(row => row.items)]);
      return {
        categories,
        continueWatching: watching,
        trending,
        sections: pageSections,
        pagination: {
          page: paging.page,
          limit: paging.limit,
          total: sections.length,
          totalPages: Math.ceil(sections.length / paging.limit),
          hasMore: paging.skip + paging.limit < sections.length,
        },
      };
    },

    /** Browse / "See All": filter by type, category, genre or language; sort by popular, latest or title. */
    async list(viewer, query = {}) {
      const { page, limit, skip } = readPaging(query);
      const filter = {};
      if (query.type) {
        if (!CONTENT_TYPES.includes(query.type)) throw new ValidationError(`type must be one of: ${CONTENT_TYPES.join(', ')}.`);
        filter.type = query.type;
      }
      if (query.category) filter.categories = (await findCategoryBySlug(query.category))._id;
      if (query.genre) filter.genres = new RegExp(`^${escapeRegex(query.genre)}$`, 'i');
      if (query.language) filter.language = new RegExp(`^${escapeRegex(query.language)}$`, 'i');
      const sort = SORTS[query.sort || 'popular'] || SORTS.popular;
      const [items, total] = await Promise.all([
        cards(viewer, filter, sort, limit, skip),
        Content.countDocuments({ ...filter, ...visible(viewer) }),
      ]);
      return { items, page, limit, total, hasMore: skip + items.length < total };
    },

    /** Title details: info, seasons, trailer, subtitles, My List state and where the user stopped. */
    async detail(viewer, idOrSlug) {
      const content = await findVisible(viewer, idOrSlug);
      const [seasons, categories, inWatchlist, progress, active, allows] = await Promise.all([
        content.type === 'series'
          ? Episode.aggregate([
              { $match: { contentId: content._id } },
              { $group: { _id: '$seasonNumber', episodeCount: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ])
          : [],
        Category.find({ _id: { $in: content.categories || [] }, isActive: true }, 'name slug').lean(),
        Watchlist.exists({ user: viewer.profileId, content: content._id }),
        WatchProgress.findOne({ user: viewer.profileId, content: content._id }).lean(),
        content.access === 'free' ? null : subscriptions.getActive(viewer.userId),
        preferences.ratingCheck(viewer.userId),
      ]);
      return {
        ...formatCard(content),
        description: content.description || '',
        originalTitle: content.originalTitle || '',
        releaseDate: toIso(content.releaseDate),
        tags: content.tags || [],
        cast: (content.cast || []).map(member => ({ name: member.name, role: member.role || '', image: member.image || '' })),
        director: content.director || '',
        producer: content.producer || '',
        trailer: media(content.media?.trailer),
        video: directVideo(content, { active: Boolean(active), allows }),
        subtitles: (content.subtitles || []).map(track => ({ language: track.language, label: track.label || track.language })),
        categories: categories.map(row => ({ id: String(row._id), name: row.name, slug: row.slug })),
        seasons: seasons.map(row => ({ seasonNumber: row._id, episodeCount: row.episodeCount })),
        inWatchlist: Boolean(inWatchlist),
        progress: formatProgress(progress),
        locked: content.access !== 'free' && !active,
      };
    },

    async episodes(viewer, idOrSlug, { season } = {}) {
      const content = await findVisible(viewer, idOrSlug);
      if (content.type !== 'series') return [];
      const filter = { contentId: content._id };
      if (season !== undefined) filter.seasonNumber = Number(season);
      const rows = await Episode.find(filter).sort({ seasonNumber: 1, episodeNumber: 1 }).lean();
      return rows.map(formatEpisode);
    },

    /** "More Like This": titles that share a category or genre, most watched first. */
    async similar(viewer, idOrSlug, { limit = 12 } = {}) {
      const content = await findVisible(viewer, idOrSlug);
      const or = [];
      if (content.categories?.length) or.push({ categories: { $in: content.categories } });
      if (content.genres?.length) or.push({ genres: { $in: content.genres } });
      const filter = { _id: { $ne: content._id }, ...(or.length ? { $and: [{ $or: or }] } : {}) };
      return cards(viewer, filter, SORTS.popular, Math.min(30, Number(limit) || 12));
    },

    /** Search by title, cast, genre or tag. An empty query returns "Suggested for you". */
    async search(viewer, query = {}) {
      const q = String(query.q || '').trim().slice(0, 80);
      const { page, limit, skip } = readPaging(query);
      if (!q) {
        return { query: '', items: await cards(viewer, {}, SORTS.popular, limit), page: 1, limit, total: null, hasMore: false };
      }
      const pattern = new RegExp(escapeRegex(q), 'i');
      const filter = { $and: [{ $or: [{ title: pattern }, { 'cast.name': pattern }, { genres: pattern }, { tags: pattern }] }] };
      const [items, total] = await Promise.all([
        cards(viewer, filter, SORTS.popular, limit, skip),
        Content.countDocuments({ ...filter, ...visible(viewer) }),
      ]);
      return { query: q, items, page, limit, total, hasMore: skip + items.length < total };
    },

    /**
     * "Play Now": returns the stream URL after the subscription and parental-control checks, and
     * counts a view. For a series without `episodeId` it starts at the first episode.
     */
    async play(viewer, idOrSlug, { episodeId } = {}) {
      const { content, episode, video } = await playable(viewer, idOrSlug, episodeId, { purpose: 'play' });
      const [progress, nextEpisode] = await Promise.all([
        WatchProgress.findOne({ user: viewer.profileId, content: content._id }).lean(),
        episode
          ? Episode.findOne({
              contentId: content._id,
              $or: [
                { seasonNumber: episode.seasonNumber, episodeNumber: { $gt: episode.episodeNumber } },
                { seasonNumber: { $gt: episode.seasonNumber } },
              ],
            })
              .sort({ seasonNumber: 1, episodeNumber: 1 })
              .lean()
          : null,
        Content.updateOne({ _id: content._id }, { $inc: { views: 1 } }),
      ]);
      const resume = progress && !progress.completed && String(progress.episode ?? '') === String(episode?._id ?? '');
      return {
        contentId: String(content._id),
        title: content.title,
        episode: episode ? formatEpisode(episode) : null,
        video,
        subtitles: (content.subtitles || []).map(track => ({
          language: track.language,
          label: track.label || track.language,
          url: track.file?.url,
        })),
        resumeFromSeconds: resume ? progress.positionSeconds : 0,
        nextEpisode: nextEpisode ? formatEpisode(nextEpisode) : null,
      };
    },

    /** "Download": the file URL for offline viewing, when the user's plan includes downloads. */
    async download(viewer, idOrSlug, { episodeId } = {}) {
      const { content, episode, video } = await playable(viewer, idOrSlug, episodeId, { purpose: 'download' });
      return {
        contentId: String(content._id),
        title: content.title,
        episode: episode ? formatEpisode(episode) : null,
        video,
        poster: media(content.media?.poster),
      };
    },
  };
}
