import { errors } from '../docs/apiDocs.js';
import { objectId, ok } from '../docs/catalogSchemas.js';
import { AVATAR_CATEGORIES, AVATAR_STATUSES } from '../models/Avatar.js';
import { requestBaseUrl } from '../services/avatarService.js';

const APP = ['Avatars'];
const ADMIN = ['Admin Avatars'];
const adminSecurity = [{ adminToken: [] }];
const idParam = { type: 'object', required: ['id'], properties: { id: objectId } };
const str = { type: 'string' };

const appAvatarProperties = {
  id: { type: 'string', description: 'Send this as `avatar` to profile setup / Edit Profile' },
  name: { type: 'string', examples: ['Explorer'] },
  category: { type: 'string', enum: AVATAR_CATEGORIES },
  imageUrl: { type: 'string', description: 'Avatar image (absolute URL)' },
};
const appAvatar = { type: 'object', properties: appAvatarProperties };
const adminAvatar = {
  type: 'object',
  properties: {
    ...appAvatarProperties,
    status: { type: 'string', enum: AVATAR_STATUSES },
    sortOrder: { type: 'integer' },
    source: { type: 'string', enum: ['upload', 'url'] },
    imageSize: { type: ['integer', 'null'], description: 'Bytes, for uploaded images' },
    createdAt: { type: ['string', 'null'] },
    updatedAt: { type: ['string', 'null'] },
  },
};

const avatarBody = {
  type: 'object',
  properties: {
    name: { type: 'string', maxLength: 60, examples: ['Explorer'] },
    category: { type: 'string', enum: AVATAR_CATEGORIES, description: 'Collection (default General)' },
    status: { type: 'string', enum: AVATAR_STATUSES, description: 'Only Published avatars appear in the app (default Published)' },
    sortOrder: { type: 'integer', description: 'Lower numbers appear first (default 0)' },
    image: {
      type: 'string',
      maxLength: 7_200_000,
      description: 'Uploaded artwork as a data URL (`data:image/png;base64,...`) or plain base64. PNG, JPG, WebP or AVIF, up to 5 MB.',
    },
    imageUrl: { type: 'string', maxLength: 2048, description: 'Or an HTTPS artwork link instead of `image`', examples: ['https://cdn.example.com/avatars/explorer.png'] },
  },
};
const UPLOAD_BODY_LIMIT = 8 * 1024 * 1024;

/**
 * Profile avatars: the app's picker list, the Studio Panel Avatars page, and the image files.
 * Registered under /api. Everything reads MongoDB.
 */
export function createAvatarRoutes({ avatarService, guards, requireDatabase, publicBaseUrl }) {
  return async function avatarRoutes(fastify) {
    const baseUrl = request => requestBaseUrl(request, publicBaseUrl);
    const admin = { preHandler: [guards.requireAdmin, requireDatabase] };

    // App
    fastify.get(
      '/app/avatars',
      {
        preHandler: requireDatabase,
        schema: {
          tags: APP,
          summary: 'Avatars',
          description:
            'Avatar picker on "Set up your profile" and "Edit Profile": the avatars Published in the Studio Panel, in display order. ' +
            'No sign-in needed. Save the chosen one with `avatar: <id>` in POST /api/app/auth/profile-setup or PUT /api/app/profile.',
          querystring: { type: 'object', properties: { category: { type: 'string', enum: AVATAR_CATEGORIES } } },
          response: { 200: ok({ type: 'array', items: appAvatar }), ...errors(503) },
        },
      },
      async request => ({ success: true, data: await avatarService.listForApp(request.query, baseUrl(request)) })
    );

    // Image files (public, so the app and the Studio Panel can show them)
    fastify.get(
      '/media/avatars/:id',
      {
        preHandler: requireDatabase,
        schema: {
          tags: APP,
          summary: 'Avatar image',
          description: 'The uploaded image (PNG, JPEG, WebP or AVIF). Avatars added by link redirect (302) to that link. Use the `imageUrl` from the list rather than building this URL.',
          params: idParam,
        },
      },
      async (request, reply) => {
        const image = await avatarService.getImage(request.params.id);
        if (image.redirect) return reply.redirect(image.redirect, 302);
        reply
          .header('content-type', image.contentType)
          .header('cache-control', 'public, max-age=300')
          .header('etag', image.etag)
          // Helmet defaults to same-origin; images are shown by the app and the Studio Panel origin.
          .header('cross-origin-resource-policy', 'cross-origin');
        if (request.headers['if-none-match'] === image.etag) return reply.status(304).send();
        return reply.send(image.data);
      }
    );

    // Studio Panel
    fastify.get(
      '/admin/avatars',
      {
        ...admin,
        schema: {
          tags: ADMIN,
          summary: 'List avatars',
          description: 'Every avatar, drafts included.',
          security: adminSecurity,
          response: { 200: ok({ type: 'array', items: adminAvatar }), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await avatarService.listForAdmin(baseUrl(request)) })
    );

    fastify.get(
      '/admin/avatars/:id',
      { ...admin, schema: { tags: ADMIN, summary: 'Get avatar', security: adminSecurity, params: idParam, response: { 200: ok(adminAvatar), ...errors(401, 404) } } },
      async request => ({ success: true, data: await avatarService.get(request.params.id, baseUrl(request)) })
    );

    fastify.post(
      '/admin/avatars',
      {
        ...admin,
        bodyLimit: UPLOAD_BODY_LIMIT,
        schema: {
          tags: ADMIN,
          summary: 'Add avatar',
          description:
            '"Add avatar". Needs `name` and the artwork: `image` (upload, base64) or `imageUrl` (HTTPS link).\n\n' +
            'Errors: `400 AVATAR_IMAGE_REQUIRED`, `400 AVATAR_IMAGE_INVALID`, `400 AVATAR_IMAGE_TOO_LARGE`.',
          security: adminSecurity,
          body: { ...avatarBody, required: ['name'] },
          response: { 201: ok(adminAvatar), ...errors(400, 401) },
        },
      },
      async (request, reply) => {
        reply.status(201);
        return { success: true, message: 'Avatar added.', data: await avatarService.create(request.body, request.auth.admin.id, baseUrl(request)) };
      }
    );

    fastify.patch(
      '/admin/avatars/:id',
      {
        ...admin,
        bodyLimit: UPLOAD_BODY_LIMIT,
        schema: {
          tags: ADMIN,
          summary: 'Edit avatar',
          description: 'Send only the fields that changed. A new `image` or `imageUrl` replaces the artwork, also on profiles using it.',
          security: adminSecurity,
          params: idParam,
          body: avatarBody,
          response: { 200: ok(adminAvatar), ...errors(400, 401, 404) },
        },
      },
      async request => ({
        success: true,
        message: 'Avatar saved.',
        data: await avatarService.update(request.params.id, request.body, baseUrl(request)),
      })
    );

    fastify.delete(
      '/admin/avatars/:id',
      {
        ...admin,
        schema: {
          tags: ADMIN,
          summary: 'Delete avatar',
          description: 'Profiles using it go back to no avatar (the app asks the user to pick one again).',
          security: adminSecurity,
          params: idParam,
          response: {
            200: ok({ type: 'object', properties: { id: str, profilesCleared: { type: 'integer' } } }),
            ...errors(401, 404),
          },
        },
      },
      async request => ({ success: true, message: 'Avatar deleted.', data: await avatarService.remove(request.params.id) })
    );
  };
}
