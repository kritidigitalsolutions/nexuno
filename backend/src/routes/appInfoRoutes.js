import { errors } from '../docs/apiDocs.js';
import { ok } from '../docs/catalogSchemas.js';
import { AD_FORMATS, AD_PLACEMENTS, AD_PLATFORMS } from '../models/AdUnit.js';
import { PAGE_GROUPS } from '../models/AppPage.js';

const TAGS = ['App Content'];
const str = { type: 'string' };
const nstr = { type: ['string', 'null'] };
const pageProperties = { slug: str, title: str, group: { type: 'string', enum: PAGE_GROUPS }, updatedAt: nstr };

/**
 * App screens filled from the Studio Panel, without sign-in: company details, information and legal
 * pages, and ad units.
 */
export function createAppInfoRoutes({ appInfoService, adUnitService, requireDatabase }) {
  return async function appInfoRoutes(fastify) {
    fastify.addHook('preHandler', requireDatabase);

    fastify.get(
      '/company',
      {
        schema: {
          tags: TAGS,
          summary: 'Get company details',
          description: 'About and Contact screens: names, support email, phone, website, address and a short text.',
          response: { 200: ok({ $ref: 'Company#' }), ...errors(503) },
        },
      },
      async () => ({ success: true, data: await appInfoService.company() })
    );

    fastify.get(
      '/pages',
      {
        schema: {
          tags: TAGS,
          summary: 'List pages',
          description: 'Published pages without their text: `info` (About and similar) and `legal` (Terms & Conditions, policies). Open one with `GET /api/app/pages/{slug}`.',
          querystring: { type: 'object', properties: { group: { type: 'string', enum: PAGE_GROUPS } } },
          response: { 200: ok({ type: 'array', items: { type: 'object', properties: pageProperties } }), ...errors(400, 503) },
        },
      },
      async request => ({ success: true, data: await appInfoService.publishedPages(request.query) })
    );

    fastify.get(
      '/pages/:slug',
      {
        schema: {
          tags: TAGS,
          summary: 'Get page',
          description: '`body` is plain text: an empty line starts a paragraph, `## ` a heading and `- ` a list item.',
          params: { type: 'object', required: ['slug'], properties: { slug: { type: 'string', maxLength: 80, examples: ['privacy-policy'] } } },
          response: { 200: ok({ type: 'object', properties: { ...pageProperties, body: str } }), ...errors(404, 503) },
        },
      },
      async request => ({ success: true, data: await appInfoService.publishedPage(request.params.slug) })
    );

    fastify.get(
      '/ads',
      {
        schema: {
          tags: TAGS,
          summary: 'List ad units',
          description: 'Google AdMob ad units that are turned on in the Studio Panel. An empty list means: show no ads.',
          querystring: { type: 'object', properties: { platform: { type: 'string', enum: Object.keys(AD_PLATFORMS) } } },
          response: {
            200: ok({
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: str,
                  name: str,
                  platform: { type: 'string', enum: Object.keys(AD_PLATFORMS) },
                  format: { type: 'string', enum: Object.keys(AD_FORMATS) },
                  placement: { type: 'string', enum: Object.keys(AD_PLACEMENTS) },
                  unitId: str,
                },
              },
            }),
            ...errors(400, 503),
          },
        },
      },
      async request => ({ success: true, data: await adUnitService.listForApp(request.query) })
    );
  };
}
