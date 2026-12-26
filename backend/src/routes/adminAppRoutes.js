import { errors } from '../docs/apiDocs.js';
import { adminTicketProperties, objectId, ok, okMessage } from '../docs/catalogSchemas.js';
import { AD_FORMATS, AD_PLACEMENTS, AD_PLATFORMS } from '../models/AdUnit.js';
import { PAGE_GROUPS } from '../models/AppPage.js';
import { FAQ_CATEGORIES } from '../models/Faq.js';
import { ANALYTICS_RANGES } from '../services/analyticsService.js';

const APP = ['Admin App Content'];
const SUPPORT = ['Admin Support'];
const REPORTS = ['Admin Reports'];
const security = [{ adminToken: [] }];
const idParam = { type: 'object', required: ['id'], properties: { id: objectId } };
const text = maxLength => ({ type: 'string', maxLength });
const publishState = { type: 'string', enum: ['Draft', 'Published'] };
const listOf = ref => ok({ type: 'array', items: { $ref: `${ref}#` } });
const one = ref => ok({ $ref: `${ref}#` });

/**
 * Studio Panel APIs behind Company Info, Legal Policies, Help & Support, Settings, Google AdMob,
 * Notifications (admin activity), Overview and Analytics. Every route needs an admin session.
 */
export function createAdminAppRoutes({
  appInfoService,
  adminSupportService,
  appSettingsService,
  adUnitService,
  analyticsService,
  adminActivityService,
  guards,
  requireDatabase,
}) {
  return async function adminAppRoutes(fastify) {
    fastify.addHook('preHandler', guards.requireAdmin);
    fastify.addHook('preHandler', requireDatabase);
    const adminId = request => request.auth.admin.id;

    /** List, add, edit and delete routes of one kind of record. */
    function records(path, { tags, noun, ref, body, required, list, create, update, remove, params = idParam, notes = {} }) {
      fastify.get(
        path,
        { schema: { tags, summary: `List ${noun}s`, security, response: { 200: listOf(ref), ...errors(401) } } },
        async () => ({ success: true, data: await list() })
      );
      fastify.post(
        path,
        {
          schema: {
            tags,
            summary: `Add ${noun}`,
            description: notes.create,
            security,
            body: { type: 'object', required, properties: body },
            response: { 201: one(ref), ...errors(400, 401, 409) },
          },
        },
        async (request, reply) => {
          reply.status(201);
          return { success: true, data: await create(request.body) };
        }
      );
      fastify.patch(
        `${path}/:id`,
        {
          schema: {
            tags,
            summary: `Edit ${noun}`,
            description: ['Send only what changed.', notes.update].filter(Boolean).join(' '),
            security,
            params,
            body: { type: 'object', minProperties: 1, properties: notes.updateBody ?? body },
            response: { 200: one(ref), ...errors(400, 401, 404, 409, 503) },
          },
        },
        async request => ({ success: true, data: await update(request.params.id, request.body) })
      );
      fastify.delete(
        `${path}/:id`,
        { schema: { tags, summary: `Delete ${noun}`, security, params, response: { 200: okMessage, ...errors(400, 401, 404) } } },
        async request => {
          await remove(request.params.id);
          return { success: true, message: `The ${noun} has been deleted.` };
        }
      );
    }

    // Company Info
    const companyBody = {
      name: text(120),
      legalName: text(160),
      email: text(254),
      phone: text(40),
      website: text(300),
      address: text(600),
      summary: text(2000),
    };
    fastify.get(
      '/company',
      { schema: { tags: APP, summary: 'Get company profile', security, response: { 200: one('Company'), ...errors(401) } } },
      async () => ({ success: true, data: await appInfoService.company() })
    );
    fastify.put(
      '/company',
      {
        schema: {
          tags: APP,
          summary: 'Save company profile',
          description: 'Send only what changed. The app reads it with `GET /api/app/company`; `email` is also the support email of Help & Support.',
          security,
          body: { type: 'object', minProperties: 1, properties: companyBody },
          response: { 200: one('Company'), ...errors(400, 401) },
        },
      },
      async request => ({ success: true, data: await appInfoService.saveCompany(request.body) })
    );

    // Company Info and Legal Policies pages
    records('/pages', {
      tags: APP,
      noun: 'page',
      ref: 'AdminPage',
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^([a-fA-F0-9]{24}|terms)$', description: 'Page id, or `terms`' } } },
      required: ['name'],
      body: {
        name: { ...text(160), examples: ['Privacy Policy'] },
        slug: { ...text(80), description: 'Address in the app; made from the name when not sent' },
        group: { type: 'string', enum: PAGE_GROUPS, description: '`info` = Company Info, `legal` = Legal Policies' },
        body: text(60000),
        state: publishState,
        order: { type: 'integer' },
      },
      list: () => appInfoService.listPages(),
      create: body => appInfoService.createPage(body),
      update: (id, body) => appInfoService.updatePage(id, body),
      remove: id => appInfoService.deletePage(id),
      notes: {
        update: 'The page `terms` is Terms & Conditions: it has numbered sections (`items`) instead of one text, and cannot be deleted.',
        updateBody: {
          name: text(160),
          slug: text(80),
          group: { type: 'string', enum: PAGE_GROUPS },
          body: text(60000),
          state: publishState,
          order: { type: 'integer' },
          intro: text(6000),
          items: {
            type: 'array',
            maxItems: 100,
            items: { type: 'object', required: ['title', 'text'], properties: { title: text(160), text: text(12000) } },
          },
          footer: text(6000),
          contactEmail: text(254),
          version: text(20),
          effectiveDate: text(40),
        },
      },
    });

    // Help & Support
    records('/faqs', {
      tags: SUPPORT,
      noun: 'FAQ',
      ref: 'AdminFaq',
      required: ['name', 'answer'],
      body: {
        name: { ...text(240), description: 'Question' },
        answer: text(4000),
        type: { type: 'string', enum: FAQ_CATEGORIES },
        state: publishState,
        order: { type: 'integer' },
      },
      list: () => adminSupportService.listFaqs(),
      create: body => adminSupportService.createFaq(body),
      update: (id, body) => adminSupportService.updateFaq(id, body),
      remove: id => adminSupportService.deleteFaq(id),
    });

    const ticketBody = {
      name: { ...text(160), description: 'Subject' },
      email: text(254),
      type: { type: 'string', enum: FAQ_CATEGORIES },
      message: text(4000),
      state: adminTicketProperties.state,
    };
    records('/support-tickets', {
      tags: SUPPORT,
      noun: 'support request',
      ref: 'AdminTicket',
      required: ['name', 'email', 'message'],
      body: ticketBody,
      list: () => adminSupportService.listTickets(),
      create: body => adminSupportService.createTicket(body),
      update: (id, body) => adminSupportService.updateTicket(id, body),
      remove: id => adminSupportService.deleteTicket(id),
      notes: {
        update:
          '`reply` saves the answer; with `sendReply: true` it is also emailed to the viewer. `503 EMAIL_NOT_CONFIGURED` when the server has no email account; nothing is saved when the email fails.',
        updateBody: { ...ticketBody, reply: text(4000), sendReply: { type: 'boolean' } },
      },
    });

    // Settings
    fastify.get(
      '/settings',
      {
        schema: {
          tags: APP,
          summary: 'Get default app settings',
          description: 'What a viewer has in My Space until they change it.',
          security,
          response: { 200: one('Preferences'), ...errors(401) },
        },
      },
      async () => ({ success: true, data: await appSettingsService.defaults() })
    );
    fastify.put(
      '/settings',
      {
        schema: {
          tags: APP,
          summary: 'Save default app settings',
          description: 'Send only what changed. A viewer who already changed a setting keeps their own choice.',
          security,
          body: { $ref: 'Preferences#' },
          response: { 200: one('Preferences'), ...errors(400, 401) },
        },
      },
      async request => ({ success: true, data: await appSettingsService.save(request.body) })
    );

    // Google AdMob
    records('/ad-units', {
      tags: APP,
      noun: 'ad unit',
      ref: 'AdminAdUnit',
      required: ['name', 'platform', 'format'],
      body: {
        name: { ...text(80), examples: ['Home banner'] },
        platform: { type: 'string', enum: Object.values(AD_PLATFORMS) },
        format: { type: 'string', enum: Object.values(AD_FORMATS) },
        placement: { type: 'string', enum: Object.values(AD_PLACEMENTS) },
        unitId: { ...text(80), examples: ['ca-app-pub-1234567890123456/1234567890'] },
        state: { type: 'string', enum: ['Active', 'Inactive'] },
      },
      list: () => adUnitService.list(),
      create: body => adUnitService.create(body),
      update: (id, body) => adUnitService.update(id, body),
      remove: id => adUnitService.remove(id),
      notes: { update: 'The app gets the active ones with `GET /api/app/ads`.' },
    });

    // Notifications (admin activity)
    const activityId = { type: 'string', maxLength: 40, examples: ['user:665f1c2e9b1d4a0012ab34cd'] };
    fastify.get(
      '/activity',
      {
        schema: {
          tags: REPORTS,
          summary: 'List recent activity',
          description: 'New accounts, sign-ins, plans, payments and support requests of the last 90 days, newest first, with this admin\'s read state.',
          security,
          querystring: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 300, default: 300 } } },
          response: {
            200: ok({
              type: 'object',
              properties: { items: { type: 'array', items: { $ref: 'AdminActivity#' } }, total: { type: 'integer' }, unreadCount: { type: 'integer' } },
            }),
            ...errors(401),
          },
        },
      },
      async request => ({ success: true, data: await adminActivityService.list(adminId(request), request.query) })
    );
    fastify.post(
      '/activity/read',
      {
        schema: {
          tags: REPORTS,
          summary: 'Mark activity as read',
          description: 'Send `ids`, or no body to mark everything as read.',
          security,
          body: { type: ['object', 'null'], properties: { ids: { type: 'array', items: activityId, minItems: 1, maxItems: 300 } } },
          response: { 200: okMessage, ...errors(400, 401) },
        },
      },
      async request => {
        await adminActivityService.markRead(adminId(request), request.body?.ids);
        return { success: true, message: 'Marked as read.' };
      }
    );
    fastify.delete(
      '/activity',
      { schema: { tags: REPORTS, summary: 'Clear activity', description: 'Empties this admin\'s list. No account, payment or request is deleted.', security, response: { 200: okMessage, ...errors(401) } } },
      async request => {
        await adminActivityService.clear(adminId(request));
        return { success: true, message: 'The list has been cleared.' };
      }
    );
    fastify.delete(
      '/activity/:id',
      {
        schema: {
          tags: REPORTS,
          summary: 'Remove an activity entry',
          description: 'Removes it from this admin\'s list only.',
          security,
          params: { type: 'object', required: ['id'], properties: { id: activityId } },
          response: { 200: okMessage, ...errors(400, 401) },
        },
      },
      async request => {
        await adminActivityService.remove(adminId(request), request.params.id);
        return { success: true, message: 'The entry has been removed.' };
      }
    );

    // Overview and Analytics
    const series = {
      type: 'object',
      properties: {
        total: { type: 'number' },
        points: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } } } },
      },
    };
    fastify.get(
      '/analytics',
      {
        schema: {
          tags: REPORTS,
          summary: 'Get analytics',
          description:
            'Watch hours, sign-ups and revenue (INR, taxes included) for the last 24 hours, 7 days, 30 days, 12 months or all time, in Indian time. Plans given by an admin and test payments are not revenue; `testPayments` is the total of the latter.',
          security,
          querystring: { type: 'object', properties: { range: { type: 'string', enum: ANALYTICS_RANGES, default: 'week' } } },
          response: {
            200: ok({
              type: 'object',
              properties: {
                range: { type: 'string' },
                activeSubscribers: { type: 'integer' },
                watch: { ...series, description: 'Hours' },
                signups: series,
                revenue: series,
                testPayments: { type: 'number' },
              },
            }),
            ...errors(400, 401),
          },
        },
      },
      async request => ({ success: true, data: await analyticsService.report(request.query.range) })
    );
  };
}
