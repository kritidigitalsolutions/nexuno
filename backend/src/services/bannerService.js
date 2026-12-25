import { Banner, BANNER_LINK_TYPES, BANNER_STATUSES } from '../models/Banner.js';
import { Content } from '../models/Content.js';
import { PROFILE_TYPES } from '../models/AppUser.js';
import { NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError.js';
import { visibleFilter } from './catalogService.js';
import { profileRatings, ratingFilter } from './profileFields.js';
import { decodeImage, EMPTY_IMAGE, httpsUrl, imageKey, isObjectId } from './uploadedImage.js';

export const MAX_BANNER_BYTES = 10 * 1024 * 1024;
const ORDER = { priority: 1, createdAt: 1, _id: 1 };
const CONTENT_FIELDS = 'title slug type status publishAt ageRating';

const hasUpload = banner => Boolean(banner.image?.key);
const imageUrlOf = (banner, baseUrl) => (hasUpload(banner) ? `${baseUrl}/api/media/banners/${banner._id}` : banner.imageUrl);

/**
 * Profile types that get the banner. Until one is chosen: a banner that opens a title goes to every
 * profile (the title's age rating still decides), any other banner only to Adult, because nothing
 * says it suits children.
 */
const audienceOf = banner => (banner.audience?.length ? banner.audience : banner.linkType === 'content' ? PROFILE_TYPES : ['Adult']);

/** Chosen profile types that still do not get the banner: they cannot see the title it opens. */
function hiddenFrom(banner, content) {
  if (banner.linkType !== 'content' || !content) return [];
  return audienceOf(banner).filter(type => profileRatings(type)?.includes(content.ageRating) === false);
}

/** What the app does on tap. `content` → open GET /api/app/contents/:contentId. */
function appAction(banner, content) {
  if (banner.linkType === 'content' && content) {
    return { type: 'content', contentId: String(content._id), slug: content.slug, contentType: content.type, title: content.title };
  }
  if (banner.linkType === 'url' && banner.linkUrl) return { type: 'url', url: banner.linkUrl };
  return { type: 'none' };
}

const adminBanner = (banner, content, baseUrl) => ({
  id: String(banner._id),
  name: banner.name,
  headline: banner.headline || '',
  status: banner.status,
  audience: [...audienceOf(banner)],
  hiddenFrom: hiddenFrom(banner, content),
  priority: banner.priority,
  imageUrl: imageUrlOf(banner, baseUrl),
  source: hasUpload(banner) ? 'upload' : 'url',
  imageSize: hasUpload(banner) ? banner.image.size : null,
  linkType: banner.linkType || 'none',
  contentId: banner.contentId ? String(banner.contentId) : null,
  contentTitle: content?.title ?? null,
  contentRating: content?.ageRating || null,
  linkUrl: banner.linkUrl || null,
  createdAt: banner.createdAt?.toISOString() ?? null,
  updatedAt: banner.updatedAt?.toISOString() ?? null,
});

async function contentsById(banners) {
  const ids = banners.filter(banner => banner.linkType === 'content' && banner.contentId).map(banner => banner.contentId);
  if (!ids.length) return new Map();
  const rows = await Content.find({ _id: { $in: ids } }, CONTENT_FIELDS).lean();
  return new Map(rows.map(row => [String(row._id), row]));
}

async function findBanner(id) {
  const banner = isObjectId(id) ? await Banner.findById(id) : null;
  if (!banner) throw new NotFoundError('Banner not found.', 'BANNER_NOT_FOUND');
  return banner;
}

/** Renumbers every banner 1, 2, 3 … and puts `banner` at `rank` (default: last). */
async function place(banner, rank) {
  const ids = (await Banner.find({ _id: { $ne: banner._id } }).sort(ORDER).select('_id').lean()).map(row => row._id);
  const index = Number.isInteger(rank) && rank >= 1 ? Math.min(rank - 1, ids.length) : ids.length;
  ids.splice(index, 0, banner._id);
  await Banner.bulkWrite(ids.map((id, position) => ({ updateOne: { filter: { _id: id }, update: { $set: { priority: position + 1 } } } })));
  banner.priority = index + 1;
}

async function renumber() {
  const ids = (await Banner.find().sort(ORDER).select('_id').lean()).map(row => row._id);
  if (ids.length) {
    await Banner.bulkWrite(ids.map((id, position) => ({ updateOne: { filter: { _id: id }, update: { $set: { priority: position + 1 } } } })));
  }
}

/**
 * Applies name / headline / status / audience / link from an admin request body (artwork is returned:
 * `{ upload }`, `{ url }` or null when unchanged).
 */
async function applyFields(banner, body) {
  if (body.name !== undefined) {
    const name = String(body.name).trim().replace(/\s+/g, ' ');
    if (!name || name.length > 80) throw new ValidationError('Enter a banner name (1–80 characters).');
    banner.name = name;
  }
  if (body.headline !== undefined) banner.headline = String(body.headline ?? '').trim().slice(0, 140);
  if (body.status !== undefined) {
    if (!BANNER_STATUSES.includes(body.status)) throw new ValidationError(`Status must be ${BANNER_STATUSES.join(' or ')}.`);
    banner.status = body.status;
  }
  if (body.audience !== undefined) {
    const audience = PROFILE_TYPES.filter(type => body.audience.includes(type));
    if (!audience.length) throw new ValidationError(`Choose who sees this banner: ${PROFILE_TYPES.join(', ')}.`, 'BANNER_AUDIENCE_REQUIRED');
    banner.audience = audience;
  }
  if (body.linkType !== undefined) {
    if (!BANNER_LINK_TYPES.includes(body.linkType)) throw new ValidationError(`Link must be ${BANNER_LINK_TYPES.join(', ')}.`, 'BANNER_LINK_INVALID');
    banner.linkType = body.linkType;
  }
  if (body.contentId !== undefined) banner.contentId = body.contentId || null;
  if (body.linkUrl !== undefined) banner.linkUrl = body.linkUrl ? httpsUrl(body.linkUrl, { code: 'BANNER_LINK_INVALID', label: 'Link' }) : '';

  // Keep only the target that matches the link type.
  const linkChanged = banner.isNew || body.linkType !== undefined || body.contentId !== undefined;
  if (banner.linkType === 'content') {
    // Checked when the link is set, so a later rename still works if the title was removed.
    if (linkChanged && (!isObjectId(banner.contentId) || !(await Content.exists({ _id: banner.contentId })))) {
      throw new ValidationError('Choose the title this banner opens.', 'BANNER_CONTENT_NOT_FOUND');
    }
    banner.linkUrl = '';
  } else if (banner.linkType === 'url') {
    if (!banner.linkUrl) throw new ValidationError('Enter the HTTPS link this banner opens.', 'BANNER_LINK_INVALID');
    banner.contentId = null;
  } else {
    banner.contentId = null;
    banner.linkUrl = '';
  }

  if (body.image) return { upload: decodeImage(body.image, { maxBytes: MAX_BANNER_BYTES, prefix: 'BANNER' }) };
  if (body.imageUrl) return { url: httpsUrl(body.imageUrl, { code: 'BANNER_IMAGE_INVALID' }) };
  return null;
}

const priorityOf = body => (body.priority === undefined || body.priority === null ? undefined : Number(body.priority));

/**
 * Home carousel banners, managed from the Studio Panel. Records live in MongoDB; uploaded files go
 * to `storage` (local disk for now, see storage/fileStorage.js).
 */
export function createBannerService({ storage = null, now = () => Date.now() } = {}) {
  function requireStorage() {
    if (!storage) throw new ServiceUnavailableError('Banner uploads are not configured on this server.', 'UPLOADS_NOT_CONFIGURED');
    return storage;
  }
  const removeFile = async key => {
    if (key && storage) await storage.remove(key).catch(() => {});
  };

  /** Stores new artwork; returns the previous file key (delete after saving) and the new one. */
  async function setArtwork(banner, artwork) {
    const previousKey = banner.image?.key || '';
    if (artwork.upload) {
      const { data, ...meta } = artwork.upload;
      const key = imageKey('banners', banner._id, meta);
      await requireStorage().save(key, data);
      banner.image = { key, ...meta };
      banner.imageUrl = '';
      return { previousKey: previousKey !== key ? previousKey : '', newKey: key };
    }
    banner.imageUrl = artwork.url;
    banner.image = { ...EMPTY_IMAGE };
    return { previousKey, newKey: '' };
  }

  async function saveWithFiles(banner, files) {
    try {
      await banner.save();
    } catch (error) {
      await removeFile(files.newKey);
      throw error;
    }
    await removeFile(files.previousKey);
  }

  async function withContent(banner, baseUrl) {
    const content = banner.contentId ? await Content.findById(banner.contentId, CONTENT_FIELDS).lean() : null;
    return adminBanner(banner, content, baseUrl);
  }

  return {
    /**
     * App: Published banners for the profile type, in carousel order; a guest gets the ones for
     * Adult. A banner that opens a title is left out while that title is not visible in the app
     * (draft, not yet released or deleted) or its age rating (`ratings`) is above the profile's.
     */
    async listForApp(baseUrl, { profileType = 'Adult', ratings = null } = {}) {
      const banners = (await Banner.find({ status: 'Published' }).sort(ORDER).lean()).filter(banner => audienceOf(banner).includes(profileType));
      const ids = banners.filter(banner => banner.linkType === 'content' && banner.contentId).map(banner => banner.contentId);
      const visible = ids.length
        ? new Map((await Content.find({ _id: { $in: ids }, ...visibleFilter(new Date(now())), ...ratingFilter(ratings) }, CONTENT_FIELDS).lean()).map(row => [String(row._id), row]))
        : new Map();
      return banners
        .filter(banner => banner.linkType !== 'content' || visible.has(String(banner.contentId)))
        .map(banner => ({
          id: String(banner._id),
          title: banner.name,
          headline: banner.headline || '',
          imageUrl: imageUrlOf(banner, baseUrl),
          action: appAction(banner, visible.get(String(banner.contentId))),
        }));
    },

    /** Studio Panel: every banner, drafts included. */
    async listForAdmin(baseUrl) {
      const banners = await Banner.find().sort(ORDER);
      const contents = await contentsById(banners);
      return banners.map(banner => adminBanner(banner, contents.get(String(banner.contentId)), baseUrl));
    },

    async get(id, baseUrl) {
      return withContent(await findBanner(id), baseUrl);
    },

    async create(body, adminId, baseUrl) {
      const banner = new Banner({ createdBy: isObjectId(adminId) ? adminId : null, priority: Number.MAX_SAFE_INTEGER });
      const artwork = await applyFields(banner, body);
      if (!artwork) {
        throw new ValidationError('Upload artwork (`image`) or enter an HTTPS artwork URL (`imageUrl`).', 'BANNER_IMAGE_REQUIRED');
      }
      if (!banner.name) throw new ValidationError('Enter a banner name (1–80 characters).');
      await saveWithFiles(banner, await setArtwork(banner, artwork));
      await place(banner, priorityOf(body));
      return withContent(banner, baseUrl);
    },

    async update(id, body, baseUrl) {
      const banner = await findBanner(id);
      const artwork = await applyFields(banner, body);
      await saveWithFiles(banner, artwork ? await setArtwork(banner, artwork) : { previousKey: '', newKey: '' });
      if (priorityOf(body) !== undefined) await place(banner, priorityOf(body));
      return withContent(banner, baseUrl);
    },

    /** Deletes the banner and its file; the others close the gap in the order. */
    async remove(id) {
      const banner = await findBanner(id);
      await Banner.deleteOne({ _id: banner._id });
      await removeFile(banner.image?.key);
      await renumber();
      return { id: String(banner._id) };
    },

    /** Uploaded artwork for /api/media/banners/:id, or the external URL to redirect to. */
    async getImage(id) {
      const banner = await findBanner(id);
      if (hasUpload(banner)) {
        const data = await requireStorage().read(banner.image.key);
        if (!data) throw new NotFoundError('The banner image file is missing.', 'BANNER_IMAGE_MISSING');
        return { data, contentType: banner.image.contentType, etag: banner.image.etag };
      }
      if (banner.imageUrl) return { redirect: banner.imageUrl };
      throw new NotFoundError('Banner not found.', 'BANNER_NOT_FOUND');
    },
  };
}
