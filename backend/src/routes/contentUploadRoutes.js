import { errors } from '../docs/apiDocs.js';
import { ok } from '../docs/catalogSchemas.js';
import { requestBaseUrl } from '../services/uploadedImage.js';
import { UPLOAD_TYPES } from '../services/contentUploadService.js';

const ADMIN = ['Admin Content Upload'];
const MEDIA = ['App Catalog'];
const fileParams = {
  type: 'object',
  required: ['folder', 'file'],
  properties: {
    folder: { type: 'string', enum: Object.values(UPLOAD_TYPES).map(type => type.folder) },
    file: { type: 'string', maxLength: 64 },
  },
};
const uploadedAsset = {
  type: 'object',
  properties: {
    kind: { type: 'string', examples: ['url'] },
    url: { type: 'string', description: 'Use this as the title asset URL' },
    format: { type: 'string', enum: ['image', 'file', 'vtt'] },
    name: { type: 'string' },
    size: { type: 'integer' },
    contentType: { type: 'string' },
    path: { type: 'string', description: '<folder>/<file>, for DELETE /api/admin/uploads/<folder>/<file>' },
  },
};

/** `bytes=start-end` → { start, end }, null without a Range header, or 'invalid'. */
function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (match[1] === '' && match[2] === '')) return 'invalid';
  let start;
  let end;
  if (match[1] === '') {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  return start > end || start >= size ? 'invalid' : { start, end };
}

/**
 * Local upload for title media: the Studio Panel (or Postman) sends the raw file, the server keeps
 * it in backend/uploads/content and returns the asset for POST/PATCH /api/admin/titles.
 * Registered under /api.
 */
export function createContentUploadRoutes({ contentUploadService, guards, publicBaseUrl }) {
  return async function contentUploadRoutes(fastify) {
    // The raw file is streamed to disk, never parsed or buffered (videos can be 2 GB).
    fastify.removeContentTypeParser(['application/json', 'text/plain']);
    fastify.addContentTypeParser('*', (request, payload, done) => done(null, payload));

    fastify.post(
      '/admin/uploads',
      {
        preHandler: guards.requireAdmin,
        schema: {
          tags: ADMIN,
          summary: 'Upload a file (local)',
          description:
            'Send the file itself as the request body (Postman: Body → binary), with its `Content-Type` (e.g. `video/mp4`). ' +
            '`type`: `image` (poster, thumbnail, cover — PNG/JPG/WebP/AVIF up to 20 MB), `video` (main video, trailer, episode — MP4/WebM up to 2 GB), ' +
            '`subtitle` (WebVTT up to 2 MB). The file type is checked from its content.\n\n' +
            'The response `data` is the asset: put `{ kind, url, format }` in the title (`assets.poster`, `assets.main`, `episodes[].video`, `subtitles[].file` …).\n\n' +
            'Files are kept on this server in backend/uploads/content (UPLOADS_DIR) until a third-party storage is added.\n\n' +
            'Errors: `400 UPLOAD_TYPE_INVALID`, `400 UPLOAD_INVALID_TYPE`, `400 UPLOAD_EMPTY`, `413 UPLOAD_TOO_LARGE`.',
          security: [{ adminToken: [] }],
          querystring: {
            type: 'object',
            required: ['type'],
            properties: {
              type: { type: 'string', enum: Object.keys(UPLOAD_TYPES) },
              name: { type: 'string', maxLength: 160, description: 'Original file name, for display' },
            },
          },
          response: { 201: ok(uploadedAsset), ...errors(400, 401, 413) },
        },
      },
      async (request, reply) => {
        // An upload refused before its body is read must not leave the rest on a kept-alive socket.
        reply.header('connection', 'close');
        const declaredSize = Number(request.headers['content-length']) || 0;
        const asset = await contentUploadService.upload(request.body ?? request.raw, { ...request.query, declaredSize }, requestBaseUrl(request, publicBaseUrl));
        reply.status(201);
        return { success: true, message: 'File uploaded.', data: asset };
      }
    );

    fastify.delete(
      '/admin/uploads/:folder/:file',
      {
        preHandler: guards.requireAdmin,
        schema: {
          tags: ADMIN,
          summary: 'Delete an uploaded file',
          description: 'Removes a file uploaded by mistake (`path` from the upload response). Titles still pointing at it lose that media.',
          security: [{ adminToken: [] }],
          params: fileParams,
          response: { 200: ok({ type: 'object', properties: { path: { type: 'string' } } }), ...errors(401, 404) },
        },
      },
      async request => ({ success: true, message: 'File deleted.', data: await contentUploadService.remove(request.params.folder, request.params.file) })
    );

    fastify.get(
      '/media/uploads/:folder/:file',
      {
        schema: {
          tags: MEDIA,
          summary: 'Uploaded media file',
          description: 'Posters, videos and subtitles uploaded from the Studio Panel. Supports `Range` requests, so players can seek. The app gets these URLs from the catalog and Play APIs.',
          params: fileParams,
        },
      },
      async (request, reply) => {
        const file = await contentUploadService.open(request.params.folder, request.params.file);
        reply
          .header('content-type', file.contentType)
          .header('accept-ranges', 'bytes')
          .header('cache-control', 'public, max-age=86400, immutable')
          .header('cross-origin-resource-policy', 'cross-origin');
        const range = parseRange(request.headers.range, file.size);
        if (range === 'invalid') {
          return reply.status(416).header('content-range', `bytes */${file.size}`).send();
        }
        if (range) {
          reply
            .status(206)
            .header('content-range', `bytes ${range.start}-${range.end}/${file.size}`)
            .header('content-length', range.end - range.start + 1);
          return reply.send(file.stream(range));
        }
        reply.header('content-length', file.size);
        return reply.send(file.stream());
      }
    );
  };
}
