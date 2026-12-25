import mongoose from 'mongoose';
import { Avatar, AVATAR_CATEGORIES, AVATAR_STATUSES } from '../models/Avatar.js';
import { AppUser } from '../models/AppUser.js';
import { NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError.js';
import { decodeImage as decodeUpload, EMPTY_IMAGE, httpsUrl as checkHttpsUrl, imageKey, isObjectId } from './uploadedImage.js';

export { requestBaseUrl } from './uploadedImage.js';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const decodeImage = value => decodeUpload(value, { maxBytes: MAX_AVATAR_BYTES, prefix: 'AVATAR' });
const httpsUrl = value => checkHttpsUrl(value, { code: 'AVATAR_IMAGE_INVALID' });

const hasUpload = avatar => Boolean(avatar.image?.key);
const imageUrlOf = (avatar, baseUrl) => (hasUpload(avatar) ? `${baseUrl}/api/media/avatars/${avatar._id}` : avatar.imageUrl);

const appAvatar = (avatar, baseUrl) => ({
  id: String(avatar._id),
  name: avatar.name,
  category: avatar.category,
  imageUrl: imageUrlOf(avatar, baseUrl),
});

const adminAvatar = (avatar, baseUrl) => ({
  ...appAvatar(avatar, baseUrl),
  status: avatar.status,
  sortOrder: avatar.sortOrder,
  source: hasUpload(avatar) ? 'upload' : 'url',
  imageSize: hasUpload(avatar) ? avatar.image.size : null,
  createdAt: avatar.createdAt?.toISOString() ?? null,
  updatedAt: avatar.updatedAt?.toISOString() ?? null,
});

async function findAvatar(id) {
  const avatar = isObjectId(id) ? await Avatar.findById(id) : null;
  if (!avatar) throw new NotFoundError('Avatar not found.', 'AVATAR_NOT_FOUND');
  return avatar;
}

/**
 * Applies name / category / status / sortOrder from an admin request body, and returns the new
 * artwork: `{ upload }` (decoded file), `{ url }` (HTTPS link) or null when unchanged.
 */
function applyFields(avatar, body) {
  if (body.name !== undefined) {
    const name = String(body.name).trim().replace(/\s+/g, ' ');
    if (!name || name.length > 60) throw new ValidationError('Enter an avatar name (1–60 characters).');
    avatar.name = name;
  }
  if (body.category !== undefined) {
    if (!AVATAR_CATEGORIES.includes(body.category)) throw new ValidationError(`Collection must be ${AVATAR_CATEGORIES.join(', ')}.`);
    avatar.category = body.category;
  }
  if (body.status !== undefined) {
    if (!AVATAR_STATUSES.includes(body.status)) throw new ValidationError(`Status must be ${AVATAR_STATUSES.join(' or ')}.`);
    avatar.status = body.status;
  }
  if (body.sortOrder !== undefined) avatar.sortOrder = Number(body.sortOrder) || 0;
  if (body.image) return { upload: decodeImage(body.image) };
  if (body.imageUrl) return { url: httpsUrl(body.imageUrl) };
  return null;
}

/**
 * Avatars for the app's profile picker, managed from the Studio Panel. Records live in MongoDB;
 * uploaded files go to `storage` (local disk for now, see storage/fileStorage.js).
 */
export function createAvatarService({ storage = null } = {}) {
  function requireStorage() {
    if (!storage) throw new ServiceUnavailableError('Avatar uploads are not configured on this server.', 'UPLOADS_NOT_CONFIGURED');
    return storage;
  }

  /** Stores the new artwork on the avatar; returns the previous file key to delete after saving. */
  async function setArtwork(avatar, artwork) {
    const previousKey = avatar.image?.key || '';
    if (artwork.upload) {
      const { data, ...meta } = artwork.upload;
      const key = imageKey('avatars', avatar._id, meta);
      await requireStorage().save(key, data);
      avatar.image = { key, ...meta };
      avatar.imageUrl = '';
      return { previousKey: previousKey !== key ? previousKey : '', newKey: key };
    }
    avatar.imageUrl = artwork.url;
    avatar.image = { ...EMPTY_IMAGE };
    return { previousKey, newKey: '' };
  }

  const removeFile = async key => {
    if (key && storage) await storage.remove(key).catch(() => {});
  };

  return {
    /** App: Published avatars in picker order. */
    async listForApp({ category } = {}, baseUrl) {
      const filter = { status: 'Published', ...(category ? { category } : {}) };
      const avatars = await Avatar.find(filter).sort({ sortOrder: 1, createdAt: 1, _id: 1 });
      return avatars.map(avatar => appAvatar(avatar, baseUrl));
    },

    /** Studio Panel: every avatar, drafts included. */
    async listForAdmin(baseUrl) {
      const avatars = await Avatar.find().sort({ sortOrder: 1, createdAt: 1, _id: 1 });
      return avatars.map(avatar => adminAvatar(avatar, baseUrl));
    },

    async get(id, baseUrl) {
      return adminAvatar(await findAvatar(id), baseUrl);
    },

    async create(body, adminId, baseUrl) {
      const avatar = new Avatar({ createdBy: isObjectId(adminId) ? adminId : null });
      const artwork = applyFields(avatar, body);
      if (!artwork) {
        throw new ValidationError('Upload artwork (`image`) or enter an HTTPS artwork URL (`imageUrl`).', 'AVATAR_IMAGE_REQUIRED');
      }
      if (!avatar.name) throw new ValidationError('Enter an avatar name (1–60 characters).');
      const { newKey } = await setArtwork(avatar, artwork);
      try {
        await avatar.save();
      } catch (error) {
        await removeFile(newKey);
        throw error;
      }
      return adminAvatar(avatar, baseUrl);
    },

    async update(id, body, baseUrl) {
      const avatar = await findAvatar(id);
      const artwork = applyFields(avatar, body);
      const files = artwork ? await setArtwork(avatar, artwork) : { previousKey: '', newKey: '' };
      try {
        await avatar.save();
      } catch (error) {
        await removeFile(files.newKey);
        throw error;
      }
      await removeFile(files.previousKey);
      // Profiles keep a copy of the image link; refresh it when the artwork moves.
      if (artwork) {
        const used = String(avatar._id);
        const avatarUrl = imageUrlOf(avatar, baseUrl);
        await AppUser.updateMany({ avatar: used }, { $set: { avatarUrl } });
        await AppUser.updateMany({ 'profiles.avatar': used }, { $set: { 'profiles.$[item].avatarUrl': avatarUrl } }, { arrayFilters: [{ 'item.avatar': used }] });
      }
      return adminAvatar(avatar, baseUrl);
    },

    /** Deletes the avatar and its file, and clears it from profiles that use it (they pick a new one). */
    async remove(id) {
      const avatar = await findAvatar(id);
      await Avatar.deleteOne({ _id: avatar._id });
      await removeFile(avatar.image?.key);
      const used = String(avatar._id);
      const { modifiedCount } = await AppUser.updateMany({ avatar: used }, { $set: { avatar: '', avatarUrl: '' } });
      await AppUser.updateMany(
        { 'profiles.avatar': used },
        { $set: { 'profiles.$[item].avatar': '', 'profiles.$[item].avatarUrl': '' } },
        { arrayFilters: [{ 'item.avatar': used }] }
      );
      return { id: String(avatar._id), profilesCleared: modifiedCount };
    },

    /** Uploaded artwork for /api/media/avatars/:id, or the external URL to redirect to. */
    async getImage(id) {
      const avatar = await findAvatar(id);
      if (hasUpload(avatar)) {
        const data = await requireStorage().read(avatar.image.key);
        if (!data) throw new NotFoundError('The avatar image file is missing.', 'AVATAR_IMAGE_MISSING');
        return { data, contentType: avatar.image.contentType, etag: avatar.image.etag };
      }
      if (avatar.imageUrl) return { redirect: avatar.imageUrl };
      throw new NotFoundError('Avatar not found.', 'AVATAR_NOT_FOUND');
    },

    /**
     * Profile save: a Published avatar id → `{ id, imageUrl }`, otherwise null. Without a MongoDB
     * connection there are no managed avatars.
     */
    async resolveForProfile(id, baseUrl) {
      if (mongoose.connection.readyState !== 1 || !isObjectId(id)) return null;
      const avatar = await Avatar.findOne({ _id: id, status: 'Published' });
      return avatar ? appAvatar(avatar, baseUrl) : null;
    },
  };
}
