import { randomUUID } from 'node:crypto';
import { AppError, NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError.js';
import { UploadTooLargeError } from '../storage/fileStorage.js';
import { IMAGE_EXTENSIONS, imageType } from './uploadedImage.js';

const MB = 1024 * 1024;

/** Detects the video container from its first bytes: MP4 / M4V (ISO BMFF) or WebM. */
function videoType(head) {
  if (head.length >= 12 && head.toString('ascii', 4, 8) === 'ftyp') {
    return head.toString('ascii', 8, 11) === 'M4V' ? { ext: 'm4v', contentType: 'video/x-m4v' } : { ext: 'mp4', contentType: 'video/mp4' };
  }
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return { ext: 'webm', contentType: 'video/webm' };
  }
  return null;
}

function subtitleType(head) {
  const text = head.toString('utf8').replace(/^﻿/, '');
  return text.startsWith('WEBVTT') ? { ext: 'vtt', contentType: 'text/vtt' } : null;
}

/**
 * What the Studio Panel can upload for a title. `format` goes into the title asset
 * (`{ kind: 'url', url, format }`). Limits match the Studio Panel (frontend mediaRules).
 */
export const UPLOAD_TYPES = {
  image: {
    folder: 'images',
    maxBytes: 20 * MB,
    format: 'image',
    hint: 'a PNG, JPG, WebP or AVIF image',
    detect: head => {
      const contentType = imageType(head);
      return contentType ? { ext: IMAGE_EXTENSIONS[contentType], contentType } : null;
    },
  },
  video: { folder: 'videos', maxBytes: 2 * 1024 * MB, format: 'file', hint: 'an MP4 or WebM video', detect: videoType },
  subtitle: { folder: 'subtitles', maxBytes: 2 * MB, format: 'vtt', hint: 'a WebVTT (.vtt) subtitle file', detect: subtitleType },
};

const FOLDERS = Object.fromEntries(Object.values(UPLOAD_TYPES).map(type => [type.folder, type]));
const CONTENT_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif',
  mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', vtt: 'text/vtt; charset=utf-8',
};
const FILE_PATTERN = /^[a-f0-9-]{36}\.(png|jpg|webp|avif|mp4|m4v|webm|vtt)$/;

function storageKey(folder, file) {
  if (!FOLDERS[folder] || !FILE_PATTERN.test(String(file))) throw new NotFoundError('File not found.', 'UPLOAD_NOT_FOUND');
  return `content/${folder}/${file}`;
}

const cleanName = name => String(name || '').replace(/[\r\n"]/g, '').trim().slice(0, 160);

/**
 * Title media (posters, thumbnails, videos, subtitles) uploaded from the Studio Panel. Files go to
 * `storage` (this server's disk for now, see storage/fileStorage.js) under content/<folder>/ and are
 * served from /api/media/uploads/<folder>/<file>.
 */
export function createContentUploadService({ storage = null } = {}) {
  function requireStorage() {
    if (!storage) throw new ServiceUnavailableError('Uploads are not configured on this server.', 'UPLOADS_NOT_CONFIGURED');
    return storage;
  }

  return {
    /** Streams one file. Returns the asset to put in a title, plus file details. */
    async upload(source, { type, name, declaredSize }, baseUrl) {
      const spec = UPLOAD_TYPES[type];
      if (!spec) throw new ValidationError(`type must be one of: ${Object.keys(UPLOAD_TYPES).join(', ')}.`, 'UPLOAD_TYPE_INVALID');
      const tooLarge = () => new AppError(`The file is larger than ${Math.round(spec.maxBytes / MB)} MB.`, 413, 'UPLOAD_TOO_LARGE');
      // Refuse before reading when Content-Length already says it is too big.
      if (declaredSize > spec.maxBytes) throw tooLarge();
      const id = randomUUID();
      let detected;
      try {
        const saved = await requireStorage().saveStream(`content/${spec.folder}/${id}.upload`, source, {
          maxBytes: spec.maxBytes,
          accept: (head, size) => {
            if (!size) throw new ValidationError('The file is empty.', 'UPLOAD_EMPTY');
            detected = spec.detect(head);
            if (!detected) throw new ValidationError(`Upload ${spec.hint}.`, 'UPLOAD_INVALID_TYPE');
            return `content/${spec.folder}/${id}.${detected.ext}`;
          },
        });
        const file = saved.key.split('/').pop();
        return {
          kind: 'url',
          url: `${baseUrl}/api/media/uploads/${spec.folder}/${file}`,
          format: spec.format,
          name: cleanName(name) || file,
          size: saved.size,
          contentType: detected.contentType,
          path: `${spec.folder}/${file}`,
        };
      } catch (error) {
        if (error instanceof UploadTooLargeError) throw tooLarge();
        throw error;
      }
    },

    /** `{ size, contentType, stream(range) }` for /api/media/uploads, or 404. */
    async open(folder, file) {
      const opened = await requireStorage().open(storageKey(folder, file));
      if (!opened) throw new NotFoundError('File not found.', 'UPLOAD_NOT_FOUND');
      return { ...opened, contentType: CONTENT_TYPES[file.split('.').pop()] };
    },

    async remove(folder, file) {
      const key = storageKey(folder, file);
      if (!(await requireStorage().open(key))) throw new NotFoundError('File not found.', 'UPLOAD_NOT_FOUND');
      await storage.remove(key);
      return { path: `${folder}/${file}` };
    },
  };
}
