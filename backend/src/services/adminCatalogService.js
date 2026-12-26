import { AppError, ConflictError, NotFoundError, ValidationError } from '../errors/AppError.js';
import { Category } from '../models/Category.js';
import { AGE_RATINGS, Content } from '../models/Content.js';
import { Episode } from '../models/Episode.js';
import { Notification } from '../models/Notification.js';
import { Watchlist } from '../models/Watchlist.js';
import { WatchProgress } from '../models/WatchProgress.js';
import { WatchTime } from '../models/WatchTime.js';
import { slugify } from '../models/slug.js';
import { isObjectId } from './subscriptionService.js';

// Studio Panel labels ↔ stored values.
const TYPE_LABELS = { film: 'Film', series: 'Series', documentary: 'Documentary', short: 'Short' };
const STATUS_LABELS = { draft: 'Draft', scheduled: 'Scheduled', published: 'Published' };
const ACCESS_LABELS = { subscription: 'Subscription', free: 'Free' };
const VIDEO_FORMATS = ['auto', 'hls', 'dash', 'file'];
const fromLabel = (labels, value) => Object.keys(labels).find(key => labels[key] === value || key === value);

const toIso = value => (value ? new Date(value).toISOString() : null);

/**
 * Studio priority 1 is shown first. Content.priority is sorted "higher first" (0 = none), so a
 * Studio priority p is stored as PRIORITY_BASE - p: 1 → 9999, 2 → 9998 … and none stays 0.
 */
const PRIORITY_BASE = 10000;
export const studioPriority = stored => (stored > 0 && stored < PRIORITY_BASE ? PRIORITY_BASE - stored : null);
function storedPriority(value) {
  if (value === undefined || value === null || value === '' || Number(value) === 0) return 0;
  const priority = Number(value);
  if (!Number.isInteger(priority) || priority < 1 || priority >= PRIORITY_BASE) {
    throw new ValidationError(`Priority must be a whole number from 1 to ${PRIORITY_BASE - 1}, or empty for no priority.`, 'INVALID_PRIORITY');
  }
  return PRIORITY_BASE - priority;
}
const toDay = value => (value ? new Date(value).toISOString().slice(0, 10) : '');
const list = value => (Array.isArray(value) ? value : String(value || '').split(','))
  .map(item => String(item).trim())
  .filter(Boolean);
const positiveInteger = value => Number.isInteger(Number(value)) && Number(value) > 0;
const etagOf = row => `"v${row.__v ?? 0}"`;

const assetOut = asset => (asset?.url ? { kind: 'url', url: asset.url, ...(asset.format ? { format: asset.format } : {}) } : null);

/** Reads a `{ kind: 'url', url, format? }` asset from the Studio Panel; local files must be uploaded first. */
function assetIn(asset, label, format) {
  if (asset === undefined || asset === null || asset === '') return null;
  const url = typeof asset === 'string' ? asset : asset.url;
  if (typeof url !== 'string' || !/^https?:\/\/\S+$/i.test(url.trim())) {
    throw new ValidationError(`${label} needs an http(s) URL. Upload local files before saving.`, 'INVALID_MEDIA_URL');
  }
  if (format === 'video') {
    const value = asset.format || 'auto';
    if (!VIDEO_FORMATS.includes(value)) throw new ValidationError(`${label} format must be one of: ${VIDEO_FORMATS.join(', ')}.`);
    return { url: url.trim(), format: value };
  }
  return { url: url.trim(), format };
}

/** A title in the Studio Panel's shape (see frontend catalogModel.initialContent). */
export function toAdminTitle(content, episodes = []) {
  return {
    id: String(content._id),
    etag: etagOf(content),
    slug: content.slug,
    name: content.title,
    type: TYPE_LABELS[content.type],
    genre: (content.genres || []).join(', '),
    language: content.language || '',
    synopsis: content.description || '',
    originalTitle: content.originalTitle || '',
    releaseDate: toDay(content.releaseDate),
    rating: content.ageRating || '',
    runtime: content.runtimeMinutes || '',
    cast: (content.cast || []).map(member => member.name).join(', '),
    director: content.director || '',
    producer: content.producer || '',
    tags: (content.tags || []).join(', '),
    categoryId: content.categories?.[0] ? String(content.categories[0]) : '',
    status: STATUS_LABELS[content.status],
    publishAt: toIso(content.publishAt) ?? '',
    access: ACCESS_LABELS[content.access],
    territories: (content.territories || []).join(', '),
    featured: Boolean(content.isFeatured),
    bannerPriority: content.bannerPriority || 0,
    priority: studioPriority(content.priority),
    date: toIso(content.updatedAt)?.slice(0, 10) ?? '',
    assets: {
      main: assetOut(content.media?.video),
      trailer: assetOut(content.media?.trailer),
      poster: assetOut(content.media?.poster),
      thumbnail: assetOut(content.media?.thumbnail),
    },
    episodes: episodes.map(episode => ({
      id: String(episode._id),
      season: episode.seasonNumber,
      number: episode.episodeNumber,
      name: episode.title,
      runtime: episode.runtimeMinutes || '',
      synopsis: episode.description || '',
      video: assetOut(episode.video),
      thumbnail: assetOut(episode.thumbnail),
    })),
    subtitles: (content.subtitles || []).map(track => ({
      id: String(track._id),
      language: track.language,
      label: track.label || '',
      file: assetOut(track.file),
    })),
    views: content.views || 0,
    createdAt: toIso(content.createdAt),
    updatedAt: toIso(content.updatedAt),
  };
}

/**
 * Checks a title the way the Studio Panel does before release (catalogModel.releaseIssues) and
 * converts it to the stored shape. Drafts only need a title.
 */
async function readTitle(input, now) {
  const name = String(input.name || '').trim();
  if (!name) throw new ValidationError('Enter a display title.', 'TITLE_REQUIRED');
  if (name.length > 160) throw new ValidationError('Keep the display title under 160 characters.');
  const type = fromLabel(TYPE_LABELS, input.type || 'Film');
  if (!type) throw new ValidationError('type must be Film, Series, Documentary or Short.');
  const status = fromLabel(STATUS_LABELS, input.status || 'Draft');
  if (!status) throw new ValidationError('status must be Draft, Scheduled or Published.');
  const access = fromLabel(ACCESS_LABELS, input.access || 'Subscription');
  if (!access) throw new ValidationError('access must be Subscription or Free.');
  if (input.rating && !AGE_RATINGS.includes(input.rating)) {
    throw new ValidationError(`Age rating must be one of: ${AGE_RATINGS.join(', ')}.`);
  }
  const releaseDate = input.releaseDate ? new Date(input.releaseDate) : null;
  if (releaseDate && Number.isNaN(releaseDate.getTime())) throw new ValidationError('Enter a valid release date.');
  const publishAt = input.publishAt ? new Date(input.publishAt) : null;
  if (publishAt && Number.isNaN(publishAt.getTime())) throw new ValidationError('Enter a valid scheduling date.');

  let categories = [];
  if (input.categoryId) {
    if (!isObjectId(input.categoryId) || !(await Category.exists({ _id: input.categoryId }))) {
      throw new ValidationError('Choose an existing category.', 'CATEGORY_NOT_FOUND');
    }
    categories = [input.categoryId];
  }

  const assets = input.assets || {};
  const episodes = type === 'series' ? (input.episodes || []) : [];
  const subtitles = (input.subtitles || []).map(track => ({
    ...(isObjectId(track.id) ? { _id: track.id } : {}),
    language: String(track.language || '').trim(),
    label: String(track.label || '').trim(),
    file: assetIn(track.file, 'Subtitle file', 'vtt'),
  }));

  if (status !== 'draft') {
    const fail = (section, message) => {
      throw new ValidationError(message, 'TITLE_NOT_READY', { section });
    };
    if (!list(input.genre).length || !String(input.synopsis || '').trim() || !releaseDate || !input.rating) {
      fail('Details', 'Fill in genre, synopsis, release date, and age rating.');
    }
    if (type !== 'series' && !positiveInteger(input.runtime)) fail('Details', 'Enter a positive whole-number runtime in Details.');
    if (type === 'series') {
      const coordinates = episodes.map(episode => `${Number(episode.season)}:${Number(episode.number)}`);
      if (!episodes.length || episodes.some(episode => !String(episode.name || '').trim() || !episode.video ||
        !positiveInteger(episode.season) || !positiveInteger(episode.number) || !positiveInteger(episode.runtime))) {
        fail('Video & audio', 'Add at least one episode. Each episode needs its season, number, title, runtime, and video.');
      }
      if (new Set(coordinates).size !== coordinates.length) fail('Video & audio', 'Each season and episode number combination must be unique.');
    } else if (!assets.main) fail('Video & audio', 'Attach the main video.');
    if (subtitles.some(track => !track.file || !track.language)) {
      fail('Video & audio', 'Attach a WebVTT file to each subtitle row, or remove the empty row.');
    }
    if (!assets.poster || !assets.thumbnail) fail('Artwork', 'Add a poster and thumbnail.');
    if (status === 'scheduled' && !(publishAt && publishAt.getTime() > now())) {
      fail('Distribution', 'Choose a scheduling date and time in the future.');
    }
  } else if (subtitles.some(track => !track.file)) {
    subtitles.splice(0, subtitles.length, ...subtitles.filter(track => track.file && track.language));
  }

  const seen = new Set();
  const cleanEpisodes = episodes.map(episode => {
    const season = Number(episode.season);
    const number = Number(episode.number);
    if (!positiveInteger(season) || !positiveInteger(number)) {
      throw new ValidationError('Each episode needs a positive season and episode number.');
    }
    if (seen.has(`${season}:${number}`)) throw new ValidationError('Each season and episode number combination must be unique.');
    seen.add(`${season}:${number}`);
    return {
      id: isObjectId(episode.id) ? String(episode.id) : null,
      seasonNumber: season,
      episodeNumber: number,
      title: String(episode.name || '').trim() || `Episode ${number}`,
      description: String(episode.synopsis || ''),
      runtimeMinutes: Number(episode.runtime) || 0,
      video: assetIn(episode.video, `Season ${season} episode ${number} video`, 'video'),
      thumbnail: assetIn(episode.thumbnail, `Season ${season} episode ${number} thumbnail`, 'image'),
    };
  });

  return {
    fields: {
      title: name,
      type,
      originalTitle: String(input.originalTitle || '').trim(),
      description: String(input.synopsis || ''),
      genres: list(input.genre),
      language: String(input.language || '').trim(),
      tags: list(input.tags),
      releaseDate,
      releaseYear: releaseDate ? releaseDate.getUTCFullYear() : null,
      ageRating: input.rating || '',
      runtimeMinutes: type === 'series' ? 0 : Number(input.runtime) || 0,
      cast: list(input.cast).map(member => ({ name: member })),
      director: String(input.director || '').trim(),
      producer: String(input.producer || '').trim(),
      categories,
      access,
      status,
      publishAt: status === 'scheduled' ? publishAt : null,
      territories: list(input.territories),
      isFeatured: Boolean(input.featured),
      bannerPriority: Number(input.bannerPriority) || 0,
      priority: storedPriority(input.priority),
      media: {
        video: type === 'series' ? null : assetIn(assets.main, 'Main video', 'video'),
        trailer: assetIn(assets.trailer, 'Trailer', 'video'),
        poster: assetIn(assets.poster, 'Poster', 'image'),
        thumbnail: assetIn(assets.thumbnail, 'Thumbnail', 'image'),
      },
      subtitles,
      totalSeasons: new Set(cleanEpisodes.map(episode => episode.seasonNumber)).size,
      totalEpisodes: cleanEpisodes.length,
    },
    episodes: cleanEpisodes,
  };
}

/**
 * Replaces a series' episodes with the list from the Studio Panel. Episodes keep their ids (so
 * watch progress still points at them); numbers are moved in two steps so swapping two episodes
 * does not trip the unique (season, episode) index.
 */
async function syncEpisodes(contentId, episodes) {
  const existing = await Episode.find({ contentId }, '_id').lean();
  const existingIds = new Set(existing.map(row => String(row._id)));
  const kept = episodes.filter(episode => episode.id && existingIds.has(episode.id));
  const keptIds = new Set(kept.map(episode => episode.id));
  await Episode.deleteMany({ contentId, _id: { $nin: [...keptIds] } });
  await Promise.all(kept.map((episode, index) => Episode.updateOne({ _id: episode.id }, { $set: { episodeNumber: -(index + 1) } })));
  await Promise.all(
    kept.map(({ id, ...episode }) => Episode.updateOne({ _id: id }, { $set: episode }, { runValidators: true }))
  );
  const created = episodes.filter(episode => !episode.id || !existingIds.has(episode.id));
  if (created.length) await Episode.insertMany(created.map(({ id, ...episode }) => ({ ...episode, contentId })));
}

function formatAdminCategory(category, titleCount = 0) {
  return {
    id: String(category._id),
    name: category.name,
    slug: category.slug,
    description: category.description || '',
    order: category.priority,
    state: category.isActive ? 'Visible' : 'Hidden',
    curatedTitleIds: [...(category.curatedItems || [])]
      .sort((a, b) => a.position - b.position)
      .map(item => String(item.contentId)),
    titleCount,
    createdAt: toIso(category.createdAt),
    updatedAt: toIso(category.updatedAt),
  };
}

/**
 * Studio Panel catalog: titles (with episodes and subtitles) and categories. Request and response
 * bodies use the Studio Panel's own field names so the panel can switch from demo data to the API.
 */
export function createAdminCatalogService({ now = () => Date.now() } = {}) {
  async function loadTitle(id) {
    const content = isObjectId(id) ? await Content.findById(id).lean() : null;
    if (!content) throw new NotFoundError('This title was not found.', 'CONTENT_NOT_FOUND');
    return content;
  }

  async function withEpisodes(content) {
    const episodes = await Episode.find({ contentId: content._id }).sort({ seasonNumber: 1, episodeNumber: 1 }).lean();
    return toAdminTitle(content, episodes);
  }

  function assertEtag(content, ifMatch) {
    if (ifMatch && ifMatch !== '*' && ifMatch !== etagOf(content)) {
      throw new AppError('This title changed on the backend. Reload the catalog before saving.', 412, 'CONTENT_CONFLICT');
    }
  }

  async function categoryCounts(ids) {
    const rows = await Content.aggregate([
      { $match: { categories: { $in: ids } } },
      { $unwind: '$categories' },
      { $group: { _id: '$categories', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map(row => [String(row._id), row.count]));
  }

  async function readCategory(body, existing) {
    const patch = {};
    if (body.name !== undefined) {
      patch.name = String(body.name).trim();
      if (patch.name.length < 2 || patch.name.length > 60) throw new ValidationError('Enter a category name (2–60 characters).');
    }
    if (body.slug !== undefined || (!existing && patch.name)) {
      patch.slug = slugify(body.slug || patch.name);
      if (!patch.slug) throw new ValidationError('Enter a URL slug with letters or numbers.');
    }
    if (body.description !== undefined) patch.description = String(body.description).trim().slice(0, 300);
    if (body.order !== undefined) {
      if (!positiveInteger(body.order)) throw new ValidationError('order must be a positive whole number.');
      patch.priority = Number(body.order);
    }
    if (body.state !== undefined) {
      if (!['Visible', 'Hidden'].includes(body.state)) throw new ValidationError('state must be Visible or Hidden.');
      patch.isActive = body.state === 'Visible';
    }
    if (body.curatedTitleIds !== undefined) {
      const ids = [...new Set(body.curatedTitleIds.map(String))];
      if (ids.some(id => !isObjectId(id)) || (await Content.countDocuments({ _id: { $in: ids } })) !== ids.length) {
        throw new ValidationError('curatedTitleIds must list existing titles.', 'CONTENT_NOT_FOUND');
      }
      patch.curatedItems = ids.map((contentId, position) => ({ contentId, position }));
    }
    if (!existing && !patch.name) throw new ValidationError('Enter a category name (2–60 characters).');
    const clash = await Category.findOne({
      _id: { $ne: existing?._id },
      $or: [patch.name && { name: patch.name }, patch.slug && { slug: patch.slug }].filter(Boolean),
    }).lean();
    if (clash && (patch.name || patch.slug)) {
      throw new ConflictError('A category with this name or slug already exists.', 'CATEGORY_EXISTS');
    }
    return patch;
  }

  return {
    async listTitles({ type, status, q } = {}) {
      const filter = {};
      if (type) filter.type = fromLabel(TYPE_LABELS, type);
      if (status) filter.status = fromLabel(STATUS_LABELS, status);
      if (q) filter.title = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const rows = await Content.find(filter).sort({ updatedAt: -1 }).limit(1000).lean();
      const episodes = await Episode.find({ contentId: { $in: rows.filter(row => row.type === 'series').map(row => row._id) } })
        .sort({ seasonNumber: 1, episodeNumber: 1 })
        .lean();
      const byContent = Map.groupBy(episodes, episode => String(episode.contentId));
      return rows.map(row => toAdminTitle(row, byContent.get(String(row._id)) || []));
    },

    /** Content Library → View: the whole title, and how viewers use it. */
    async getTitle(id) {
      const content = await loadTitle(id);
      const [title, category, watchlists, viewers, completed, watched] = await Promise.all([
        withEpisodes(content),
        content.categories?.[0] ? Category.findById(content.categories[0], 'name').lean() : null,
        Watchlist.countDocuments({ content: content._id }),
        WatchProgress.countDocuments({ content: content._id }),
        WatchProgress.countDocuments({ content: content._id, completed: true }),
        WatchTime.aggregate([{ $match: { content: content._id } }, { $group: { _id: null, seconds: { $sum: '$seconds' } } }]),
      ]);
      return {
        ...title,
        categoryName: category?.name ?? '',
        stats: { watchlists, viewers, completed, watchHours: Math.round((watched[0]?.seconds ?? 0) / 36) / 100 },
      };
    },

    async createTitle(body, adminId) {
      const { fields, episodes } = await readTitle(body, now);
      const content = await Content.create({ ...fields, createdBy: adminId || null });
      if (episodes.length) await syncEpisodes(content._id, episodes.map(episode => ({ ...episode, id: null })));
      return withEpisodes(content.toObject());
    },

    /** Saves the whole title from the editor. With If-Match, a stale copy is refused (412). */
    async updateTitle(id, body, ifMatch) {
      const existing = await loadTitle(id);
      assertEtag(existing, ifMatch);
      const current = await withEpisodes(existing);
      const { fields, episodes } = await readTitle({ ...current, ...body }, now);
      const updated = await Content.findOneAndUpdate(
        { _id: existing._id, __v: existing.__v ?? 0 },
        { $set: { ...fields, slug: existing.slug }, $inc: { __v: 1 } },
        { new: true, runValidators: true }
      ).lean();
      if (!updated) throw new AppError('This title changed on the backend. Reload the catalog before saving.', 412, 'CONTENT_CONFLICT');
      await syncEpisodes(existing._id, fields.type === 'series' ? episodes : []);
      return withEpisodes(updated);
    },

    /** Deletes a title with its episodes, and removes it from lists, history and categories. */
    async deleteTitle(id, ifMatch) {
      const existing = await loadTitle(id);
      assertEtag(existing, ifMatch);
      await Content.deleteOne({ _id: existing._id });
      await Promise.all([
        Episode.deleteMany({ contentId: existing._id }),
        Watchlist.deleteMany({ content: existing._id }),
        WatchProgress.deleteMany({ content: existing._id }),
        Category.updateMany({}, { $pull: { curatedItems: { contentId: existing._id } } }),
        Notification.updateMany({ content: existing._id }, { $set: { content: null } }),
      ]);
    },

    async listCategories() {
      const rows = await Category.find().sort({ priority: 1, name: 1 }).lean();
      const counts = await categoryCounts(rows.map(row => row._id));
      return rows.map(row => formatAdminCategory(row, counts.get(String(row._id)) || 0));
    },

    async createCategory(body) {
      const patch = await readCategory(body, null);
      if (patch.priority === undefined) patch.priority = (await Category.countDocuments()) + 1;
      return formatAdminCategory((await Category.create(patch)).toObject());
    },

    async updateCategory(id, body) {
      const existing = isObjectId(id) ? await Category.findById(id).lean() : null;
      if (!existing) throw new NotFoundError('This category was not found.', 'CATEGORY_NOT_FOUND');
      const row = await Category.findByIdAndUpdate(id, { $set: await readCategory(body, existing) }, { new: true }).lean();
      const counts = await categoryCounts([row._id]);
      return formatAdminCategory(row, counts.get(String(row._id)) || 0);
    },

    async deleteCategory(id) {
      const row = isObjectId(id) ? await Category.findByIdAndDelete(id).lean() : null;
      if (!row) throw new NotFoundError('This category was not found.', 'CATEGORY_NOT_FOUND');
      await Content.updateMany({ categories: row._id }, { $pull: { categories: row._id } });
    },

    /** Drag-to-reorder: `categoryIds` must list every category once, in the new order. */
    async reorderCategories(categoryIds) {
      const ids = (categoryIds || []).map(String);
      const all = await Category.find({}, '_id').lean();
      if (new Set(ids).size !== ids.length || ids.length !== all.length || !all.every(row => ids.includes(String(row._id)))) {
        throw new ValidationError('categoryIds must list every category exactly once.', 'INVALID_CATEGORY_ORDER');
      }
      await Category.bulkWrite(ids.map((id, index) => ({ updateOne: { filter: { _id: id }, update: { $set: { priority: index + 1 } } } })));
      return this.listCategories();
    },
  };
}
