import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { ValidationError } from '../errors/AppError.js';

/** Shared helpers for Studio Panel artwork (avatars, banners): uploads, links and URLs. */

export const IMAGE_EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' };

/**
 * Base URL for links the API returns (images). PUBLIC_BASE_URL when set (use it behind a proxy
 * or CDN); otherwise the host the request came to, so a phone on the LAN gets a reachable URL.
 */
export function requestBaseUrl(request, configured) {
  if (configured) return configured.replace(/\/+$/, '');
  return `${request.protocol}://${request.host}`;
}

export const isObjectId = value => mongoose.isValidObjectId(value) && /^[a-f0-9]{24}$/i.test(String(value));

/** An HTTPS link without credentials, or a 400 `<prefix>_<what>_INVALID`. */
export function httpsUrl(value, { code, label = 'Artwork URL' }) {
  try {
    const url = new URL(String(value).trim());
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    // Not a URL.
  }
  throw new ValidationError(`${label} must be an HTTPS link.`, code);
}

/** Detects PNG, JPEG, WebP and AVIF from the file signature (the declared type is not trusted). */
export function imageType(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp' && ['avif', 'avis'].includes(bytes.toString('ascii', 8, 12))) return 'image/avif';
  return null;
}

/**
 * `value` is a data URL (`data:image/png;base64,...`) or plain base64. Error codes are
 * `<prefix>_IMAGE_INVALID` and `<prefix>_IMAGE_TOO_LARGE`.
 */
export function decodeImage(value, { maxBytes, prefix }) {
  const text = String(value).trim();
  const base64 = text.startsWith('data:') ? text.slice(text.indexOf(',') + 1) : text;
  if (!base64 || !/^[A-Za-z0-9+/\s]+=*$/.test(base64)) {
    throw new ValidationError('Upload a PNG, JPG, WebP or AVIF image.', `${prefix}_IMAGE_INVALID`);
  }
  const data = Buffer.from(base64, 'base64');
  if (data.length > maxBytes) {
    throw new ValidationError(`The image is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`, `${prefix}_IMAGE_TOO_LARGE`);
  }
  const contentType = imageType(data);
  if (!contentType) throw new ValidationError('Upload a PNG, JPG, WebP or AVIF image.', `${prefix}_IMAGE_INVALID`);
  return { data, contentType, size: data.length, etag: `"${createHash('sha256').update(data).digest('base64url').slice(0, 27)}"` };
}

/** Storage key for an uploaded file, e.g. `banners/<id>-<hash>.webp` (changes with the content). */
export function imageKey(folder, id, upload) {
  const hash = upload.etag.slice(1, 13).toLowerCase().replace(/[^a-z0-9]/g, '0');
  return `${folder}/${id}-${hash}.${IMAGE_EXTENSIONS[upload.contentType]}`;
}

export const EMPTY_IMAGE = { key: '', contentType: '', size: 0, etag: '' };
