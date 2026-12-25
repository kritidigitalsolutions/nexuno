import { viewerOf } from '../auth/httpAuth.js';
import { errors } from '../docs/apiDocs.js';
import { objectId, ok } from '../docs/catalogSchemas.js';
import { PROFILE_TYPES } from '../models/AppUser.js';
import { BANNER_LINK_TYPES, BANNER_STATUSES } from '../models/Banner.js';
import { requestBaseUrl } from '../services/uploadedImage.js';

const APP = ['Banners'];
const ADMIN = ['Admin Banners'];
const adminSecurity = [{ adminToken: [] }];
const idParam = { type: 'object', required: ['id'], properties: { id: objectId } };
const str = { type: 'string' };
const nullableStr = { type: ['string', 'null'] };

const action = {
  type: 'object',
  description:
    'What a tap does. `content` → open the title (GET /api/app/contents/{contentId}); `url` → open `url` in the browser; `none` → nothing.',
  properties: {
    type: { type: 'string', enum: BANNER_LINK_TYPES },
    contentId: str,
    slug: str,
    contentType: { type: 'string', description: 'film, series, documentary or short' },
    title: { type: 'string', description: 'Title of the linked content' },
    url: str,
  },
};
const appBanner = {
  type: 'object',
  properties: {
    id: str,
    title: { type: 'string', examples: ['Weekend premiere'] },
    headline: { type: 'string', examples: ['Watch the new season now'] },
    imageUrl: { type: 'string', description: 'Banner image (absolute URL)' },
    action,
  },
};
const profileTypes = { type: 'array', items: { type: 'string', enum: PROFILE_TYPES }, examples: [['Kids', 'Teen']] };
const adminBanner = {
  type: 'object',
  properties: {
    id: str,
    name: str,
    headline: str,
    status: { type: 'string', enum: BANNER_STATUSES },
    audience: { ...profileTypes, description: 'Profile types that get the banner' },
    hiddenFrom: { ...profileTypes, description: 'Chosen types that still do not get it: the title it opens is rated above what they can see' },
    priority: { type: 'integer', description: '1 = first' },
    imageUrl: str,
    source: { type: 'string', enum: ['upload', 'url'] },
    imageSize: { type: ['integer', 'null'] },
    linkType: { type: 'string', enum: BANNER_LINK_TYPES },
    contentId: nullableStr,
    contentTitle: nullableStr,
    contentRating: nullableStr,
    linkUrl: nullableStr,
    createdAt: nullableStr,
    updatedAt: nullableStr,
  },
};
const bannerBody = {
  type: 'object',
  properties: {
    name: { type: 'string', maxLength: 80, examples: ['Weekend premiere'] },
    headline: { type: 'string', maxLength: 140, description: 'Optional text shown on the banner' },
    status: { type: 'string', enum: BANNER_STATUSES, description: 'Only Published banners appear in the app (default Published)' },
    audience: {
      ...profileTypes,
      maxItems: 10,
      description:
        'Who sees it: any of Kids, Teen, Adult. A banner that opens a title is still hidden from profiles that cannot see that title. Default: every type for a banner that opens a title, otherwise Adult only',
    },
    priority: { type: 'integer', minimum: 1, description: '1 = first. The others move down. Default: last' },
    image: {
      type: 'string',
      maxLength: 14_200_000,
      description: 'Uploaded artwork as a data URL (`data:image/webp;base64,...`) or plain base64. PNG, JPG, WebP or AVIF, up to 10 MB.',
    },
    imageUrl: { type: 'string', maxLength: 2048, description: 'Or an HTTPS artwork link instead of `image`' },
    linkType: { type: 'string', enum: BANNER_LINK_TYPES, description: 'Tap action (default none)' },
    contentId: { type: ['string', 'null'], maxLength: 24, description: 'With linkType `content`: the title to open' },
    linkUrl: { type: ['string', 'null'], maxLength: 2048, description: 'With linkType `url`: the HTTPS link to open' },
  },
};
const UPLOAD_BODY_LIMIT = 15 * 1024 * 1024;

/**
 * Home carousel banners: the app list, the Studio Panel Banners page and the image files.
 * Registered under /api. Everything reads MongoDB.
 */
export function createBannerRoutes({ bannerService, guards, requireDatabase, publicBaseUrl }) {
  return async function bannerRoutes(fastify) {
    const baseUrl = request => requestBaseUrl(request, publicBaseUrl);
    const admin = { preHandler: [guards.requireAdmin, requireDatabase] };

    fastify.get(
      '/app/banners',
      {
        preHandler: [guards.optionalUser, requireDatabase],
        schema: {
          tags: APP,
          summary: 'Banners',
          description:
            'Home carousel: the banners Published in the Studio Panel, in order, for the profile type the device is watching with (Kids, Teen or Adult). Send the token when signed in, and load the list again after a profile is selected. Without a token the Adult banners are listed. An empty list means there is nothing for this profile: hide the carousel. ' +
            'On tap use `action`: `content` → open the title (GET /api/app/contents/{contentId}), `url` → open the link, `none` → nothing.',
          security: [{ userToken: [] }, {}],
          response: { 200: ok({ type: 'array', items: appBanner }), ...errors(401, 403, 503) },
        },
      },
      async request => ({
        success: true,
        data: await bannerService.listForApp(baseUrl(request), request.auth ? viewerOf(request) : {}),
      })
    );

    fastify.get(
      '/media/banners/:id',
      {
        preHandler: requireDatabase,
        schema: {
          tags: APP,
          summary: 'Banner image',
          description: 'The uploaded image. Banners added by link redirect (302) to that link. Use `imageUrl` from the list.',
          params: idParam,
        },
      },
      async (request, reply) => {
        const image = await bannerService.getImage(request.params.id);
        if (image.redirect) return reply.redirect(image.redirect, 302);
        reply
          .header('content-type', image.contentType)
          .header('cache-control', 'public, max-age=300')
          .header('etag', image.etag)
          .header('cross-origin-resource-policy', 'cross-origin');
        if (request.headers['if-none-match'] === image.etag) return reply.status(304).send();
        return reply.send(image.data);
      }
    );

    fastify.get(
      '/admin/banners',
      {
        ...admin,
        schema: {
          tags: ADMIN,
          summary: 'List banners',
          description: 'Every banner, drafts included, in carousel order.',
          security: adminSecurity,
          response: { 200: ok({ type: 'array', items: adminBanner }), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await bannerService.listForAdmin(baseUrl(request)) })
    );

    fastify.get(
      '/admin/banners/:id',
      { ...admin, schema: { tags: ADMIN, summary: 'Get banner', security: adminSecurity, params: idParam, response: { 200: ok(adminBanner), ...errors(401, 404) } } },
      async request => ({ success: true, data: await bannerService.get(request.params.id, baseUrl(request)) })
    );

    fastify.post(
      '/admin/banners',
      {
        ...admin,
        bodyLimit: UPLOAD_BODY_LIMIT,
        schema: {
          tags: ADMIN,
          summary: 'Add banner',
          description:
            '"Add banner". Needs `name` and the artwork: `image` (upload, base64) or `imageUrl` (HTTPS link). ' +
            'Tap action: `linkType` `content` + `contentId`, or `url` + `linkUrl`.\n\n' +
            'Errors: `400 BANNER_IMAGE_REQUIRED`, `400 BANNER_IMAGE_INVALID`, `400 BANNER_IMAGE_TOO_LARGE`, `400 BANNER_CONTENT_NOT_FOUND`, `400 BANNER_LINK_INVALID`, `400 BANNER_AUDIENCE_REQUIRED`.',
          security: adminSecurity,
          body: { ...bannerBody, required: ['name'] },
          response: { 201: ok(adminBanner), ...errors(400, 401) },
        },
      },
      async (request, reply) => {
        reply.status(201);
        return { success: true, message: 'Banner added.', data: await bannerService.create(request.body, request.auth.admin.id, baseUrl(request)) };
      }
    );

    fastify.patch(
      '/admin/banners/:id',
      {
        ...admin,
        bodyLimit: UPLOAD_BODY_LIMIT,
        schema: {
          tags: ADMIN,
          summary: 'Edit banner',
          description: 'Send only the fields that changed. `priority` moves the banner; a new `image` or `imageUrl` replaces the artwork.',
          security: adminSecurity,
          params: idParam,
          body: bannerBody,
          response: { 200: ok(adminBanner), ...errors(400, 401, 404) },
        },
      },
      async request => ({ success: true, message: 'Banner saved.', data: await bannerService.update(request.params.id, request.body, baseUrl(request)) })
    );

    fastify.delete(
      '/admin/banners/:id',
      {
        ...admin,
        schema: {
          tags: ADMIN,
          summary: 'Delete banner',
          security: adminSecurity,
          params: idParam,
          response: { 200: ok({ type: 'object', properties: { id: str } }), ...errors(401, 404) },
        },
      },
      async request => ({ success: true, message: 'Banner deleted.', data: await bannerService.remove(request.params.id) })
    );
  };
}
