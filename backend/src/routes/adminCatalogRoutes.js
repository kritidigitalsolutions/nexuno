import { errors } from '../docs/apiDocs.js';
import { adminTitleBody, objectId, ok, okMessage } from '../docs/catalogSchemas.js';
import { PLAN_ICONS } from '../models/Plan.js';

const CATALOG = ['Admin Catalog'];
const MEMBERSHIP = ['Admin Membership'];
const security = [{ adminToken: [] }];
const idParam = { type: 'object', required: ['id'], properties: { id: objectId } };
const listOf = ref => ok({ type: 'array', items: { $ref: `${ref}#` } });
const one = ref => ok({ $ref: `${ref}#` });

/**
 * Studio Panel APIs for the catalog (titles, categories) and membership (plans, notifications,
 * users, subscriptions). Bodies use the Studio Panel's field names (see frontend
 * catalogRepository / managementRepository). Every route needs an admin session.
 */
export function createAdminCatalogRoutes({
  adminCatalogService,
  adminManagementService,
  notificationService,
  guards,
  requireDatabase,
}) {
  return async function adminCatalogRoutes(fastify) {
    fastify.addHook('preHandler', guards.requireAdmin);
    fastify.addHook('preHandler', requireDatabase);
    const adminId = request => request.auth.admin.id;

    // Titles
    fastify.get(
      '/titles',
      {
        schema: {
          tags: CATALOG,
          summary: 'List titles',
          security,
          querystring: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['Film', 'Series', 'Documentary', 'Short'] },
              status: { type: 'string', enum: ['Draft', 'Scheduled', 'Published'] },
              q: { type: 'string', maxLength: 80 },
            },
          },
          response: { 200: listOf('AdminTitle'), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await adminCatalogService.listTitles(request.query) })
    );

    fastify.get(
      '/titles/:id',
      { schema: { tags: CATALOG, summary: 'Get title', security, params: idParam, response: { 200: one('AdminTitle'), ...errors(401, 404) } } },
      async request => ({ success: true, data: await adminCatalogService.getTitle(request.params.id) })
    );

    fastify.post(
      '/titles',
      {
        schema: {
          tags: CATALOG,
          summary: 'Create title',
          description:
            'Body is the Studio Panel title. `Draft` needs only `name`; `Scheduled` / `Published` need details, artwork and video (`400 TITLE_NOT_READY`, `details.section` names the editor tab). ' +
            'Media is `{ "kind": "url", "url": "https://...", "format": "hls" }`.',
          security,
          body: { ...adminTitleBody, required: ['name'] },
          response: { 201: one('AdminTitle'), ...errors(400, 401) },
        },
      },
      async (request, reply) => {
        reply.status(201);
        return { success: true, data: await adminCatalogService.createTitle(request.body, adminId(request)) };
      }
    );

    fastify.patch(
      '/titles/:id',
      {
        schema: {
          tags: CATALOG,
          summary: 'Save title',
          description:
            'Saves the title from the editor (fields not sent keep their values). Episodes and subtitles are replaced by the lists sent.\n\n' +
            'Send the title `etag` as the `If-Match` header so a stale copy is refused (`412 CONTENT_CONFLICT`).',
          security,
          params: idParam,
          body: adminTitleBody,
          response: { 200: one('AdminTitle'), ...errors(400, 401, 404, 412) },
        },
      },
      async request => ({
        success: true,
        data: await adminCatalogService.updateTitle(request.params.id, request.body, request.headers['if-match']),
      })
    );

    fastify.delete(
      '/titles/:id',
      {
        schema: {
          tags: CATALOG,
          summary: 'Delete title',
          description: 'Deletes the title, its episodes, and its entries in My List, history and categories. Optional `If-Match: <etag>` header.',
          security,
          params: idParam,
          response: { 200: okMessage, ...errors(401, 404, 412) },
        },
      },
      async request => {
        await adminCatalogService.deleteTitle(request.params.id, request.headers['if-match']);
        return { success: true, message: 'The title has been deleted.' };
      }
    );

    // Categories
    const categoryBody = {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 60, examples: ['Originals'] },
        slug: { type: 'string', maxLength: 80 },
        description: { type: 'string', maxLength: 300 },
        order: { type: 'integer', minimum: 1 },
        state: { type: 'string', enum: ['Visible', 'Hidden'] },
        curatedTitleIds: { type: 'array', items: objectId, maxItems: 100, description: 'Titles pinned to the front of the row, in order' },
      },
    };

    fastify.get(
      '/categories',
      { schema: { tags: CATALOG, summary: 'List categories', security, response: { 200: listOf('AdminCategory'), ...errors(401) } } },
      async () => ({ success: true, data: await adminCatalogService.listCategories() })
    );

    fastify.post(
      '/categories',
      {
        schema: {
          tags: CATALOG,
          summary: 'Create category',
          security,
          body: { ...categoryBody, required: ['name'] },
          response: { 201: one('AdminCategory'), ...errors(400, 401, 409) },
        },
      },
      async (request, reply) => {
        reply.status(201);
        return { success: true, data: await adminCatalogService.createCategory(request.body) };
      }
    );

    // Registered before /categories/:id so "order" is not read as an id.
    fastify.put(
      '/categories/order',
      {
        schema: {
          tags: CATALOG,
          summary: 'Reorder categories',
          description: 'Send every category id once, in the new order. Returns the categories in that order.',
          security,
          body: {
            type: 'object',
            required: ['categoryIds'],
            properties: { categoryIds: { type: 'array', items: objectId, maxItems: 200 } },
          },
          response: { 200: listOf('AdminCategory'), ...errors(400, 401) },
        },
      },
      async request => ({ success: true, data: await adminCatalogService.reorderCategories(request.body.categoryIds) })
    );

    fastify.patch(
      '/categories/:id',
      {
        schema: {
          tags: CATALOG,
          summary: 'Update category',
          security,
          params: idParam,
          body: categoryBody,
          response: { 200: one('AdminCategory'), ...errors(400, 401, 404, 409) },
        },
      },
      async request => ({ success: true, data: await adminCatalogService.updateCategory(request.params.id, request.body) })
    );

    fastify.delete(
      '/categories/:id',
      {
        schema: {
          tags: CATALOG,
          summary: 'Delete category',
          description: 'Titles in it stay in the catalog.',
          security,
          params: idParam,
          response: { 200: okMessage, ...errors(401, 404) },
        },
      },
      async request => {
        await adminCatalogService.deleteCategory(request.params.id);
        return { success: true, message: 'The category has been deleted.' };
      }
    );

    // Plans
    const planBody = {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 60, examples: ['Premium'] },
        amount: { type: 'number', minimum: 0, examples: [299] },
        cycle: { type: 'string', enum: ['Monthly', 'Yearly'] },
        durationDays: { type: 'integer', minimum: 1, description: 'Defaults to 30 (Monthly) or 365 (Yearly)' },
        quality: { type: 'string', enum: ['360p', '480p', '720p', '1080p', '4K'] },
        screens: { type: 'integer', minimum: 1 },
        devices: { type: 'integer', minimum: 1 },
        downloads: { type: 'boolean' },
        kids: { type: 'boolean' },
        maxProfiles: { type: ['integer', 'null'], description: 'Profiles per account on this plan (1 to 5); null = 5' },
        features: { type: 'array', items: { type: 'string', maxLength: 120 }, maxItems: 20 },
        recommended: { type: 'boolean' },
        icon: { type: 'string', enum: PLAN_ICONS },
        accentColor: { type: 'string', maxLength: 7, examples: ['#3b82f6'] },
        sortOrder: { type: 'integer' },
        state: { type: 'string', enum: ['Active', 'Archived'] },
        description: { type: 'string', maxLength: 300 },
      },
    };

    fastify.get(
      '/plans',
      { schema: { tags: MEMBERSHIP, summary: 'List plans', security, response: { 200: listOf('AdminPlan'), ...errors(401) } } },
      async () => ({ success: true, data: await adminManagementService.listPlans() })
    );

    fastify.post(
      '/plans',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Create plan',
          security,
          body: { ...planBody, required: ['name', 'amount'] },
          response: { 201: one('AdminPlan'), ...errors(400, 401, 409) },
        },
      },
      async (request, reply) => {
        reply.status(201);
        return { success: true, data: await adminManagementService.createPlan(request.body) };
      }
    );

    fastify.patch(
      '/plans/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Update plan',
          description: 'Set `state: Archived` to hide a plan from the app. Existing subscriptions keep running.',
          security,
          params: idParam,
          body: planBody,
          response: { 200: one('AdminPlan'), ...errors(400, 401, 404, 409) },
        },
      },
      async request => ({ success: true, data: await adminManagementService.updatePlan(request.params.id, request.body) })
    );

    fastify.delete(
      '/plans/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Delete plan',
          description: 'Refused while viewers are on the plan (`409 PLAN_IN_USE`): set `state: Archived` instead. Payment history keeps the plan name.',
          security,
          params: idParam,
          response: { 200: okMessage, ...errors(401, 404, 409) },
        },
      },
      async request => {
        await adminManagementService.deletePlan(request.params.id);
        return { success: true, message: 'The plan has been deleted.' };
      }
    );

    // Notifications
    const notificationBody = {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 120, examples: ['New movie released'] },
        message: { type: 'string', maxLength: 500, examples: ['A new movie is available to watch on Nexuno.'] },
        type: { type: 'string', enum: ['New Releases', 'Episodes', 'Subscriptions', 'Offers', 'Continue Watching'] },
        audience: { type: 'string', enum: ['All users', 'Subscribers'] },
        state: { type: 'string', enum: ['Draft', 'Published'] },
        contentId: { type: ['string', 'null'], maxLength: 24, description: 'Title to open from the notification' },
      },
    };

    fastify.get(
      '/notifications',
      { schema: { tags: MEMBERSHIP, summary: 'List notifications', security, response: { 200: listOf('AdminNotification'), ...errors(401) } } },
      async () => ({ success: true, data: await notificationService.adminList() })
    );

    fastify.post(
      '/notifications',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Create notification',
          description: '`state: Published` shows it in the app right away.',
          security,
          body: { ...notificationBody, required: ['name', 'message'] },
          response: { 201: one('AdminNotification'), ...errors(400, 401) },
        },
      },
      async (request, reply) => {
        reply.status(201);
        return { success: true, data: await notificationService.adminCreate(request.body) };
      }
    );

    fastify.patch(
      '/notifications/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Update notification',
          security,
          params: idParam,
          body: notificationBody,
          response: { 200: one('AdminNotification'), ...errors(400, 401, 404) },
        },
      },
      async request => ({ success: true, data: await notificationService.adminUpdate(request.params.id, request.body) })
    );

    fastify.delete(
      '/notifications/:id',
      { schema: { tags: MEMBERSHIP, summary: 'Delete notification', security, params: idParam, response: { 200: okMessage, ...errors(401, 404) } } },
      async request => {
        await notificationService.adminDelete(request.params.id);
        return { success: true, message: 'The notification has been deleted.' };
      }
    );

    // Users
    fastify.get(
      '/users',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'List viewers',
          description: 'Search by name, email, mobile or account id.',
          security,
          querystring: {
            type: 'object',
            properties: {
              q: { type: 'string', maxLength: 80 },
              state: { type: 'string', enum: ['Active', 'Suspended'] },
              page: { type: 'integer', minimum: 1, default: 1 },
              limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
            },
          },
          response: {
            200: ok({
              type: 'object',
              properties: {
                items: { type: 'array', items: { $ref: 'AdminViewer#' } },
                total: { type: 'integer' },
                page: { type: 'integer' },
                limit: { type: 'integer' },
              },
            }),
            ...errors(401),
          },
        },
      },
      async request => ({ success: true, data: await adminManagementService.listUsers(request.query) })
    );

    fastify.get(
      '/users/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'View viewer',
          description:
            'Everything stored about one viewer: details, profiles, watchlist, watch history, payments, devices, sign-ins and settings.',
          security,
          params: idParam,
          response: { 200: one('AdminViewerDetail'), ...errors(401, 404) },
        },
      },
      async request => ({ success: true, data: await adminManagementService.getUser(request.params.id) })
    );

    fastify.patch(
      '/users/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Edit, block or unblock viewer',
          description:
            'Send only what changed. `state: Suspended` blocks the account and signs it out everywhere. The viewer signs in with `email` or `mobile`: an empty one is removed, but one must remain. `profiles` changes the name or type of existing profiles.',
          security,
          params: idParam,
          body: {
            type: 'object',
            minProperties: 1,
            properties: {
              state: { type: 'string', enum: ['Active', 'Suspended'] },
              name: { type: 'string', maxLength: 80 },
              email: { type: 'string', maxLength: 254 },
              countryCode: { type: 'string', maxLength: 5, examples: ['+91'] },
              mobile: { type: 'string', maxLength: 20 },
              country: { type: 'string', maxLength: 40 },
              dateOfBirth: { type: 'string', maxLength: 10, description: 'YYYY-MM-DD, or empty to clear' },
              language: { type: 'string', maxLength: 20, description: 'App language' },
              profiles: {
                type: 'array',
                maxItems: 5,
                items: {
                  type: 'object',
                  required: ['id'],
                  properties: {
                    id: objectId,
                    name: { type: 'string', maxLength: 80 },
                    type: { type: 'string', maxLength: 20, description: 'Kids | Teen | Adult' },
                  },
                },
              },
            },
          },
          response: { 200: one('AdminViewer'), ...errors(400, 401, 404, 409) },
        },
      },
      async request => ({ success: true, data: await adminManagementService.updateUser(request.params.id, request.body) })
    );

    fastify.delete(
      '/users/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Delete viewer',
          description:
            'Deletes the account with its profiles, watchlist, watch history and devices, and signs it out everywhere. An active plan is cancelled; payment records and the sign-in log are kept.',
          security,
          params: idParam,
          response: { 200: okMessage, ...errors(401, 404) },
        },
      },
      async request => {
        await adminManagementService.deleteUser(request.params.id);
        return { success: true, message: 'Viewer account deleted.' };
      }
    );

    // Subscriptions
    fastify.get(
      '/subscriptions',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'List subscriptions',
          security,
          querystring: {
            type: 'object',
            properties: {
              state: { type: 'string', enum: ['Pending', 'Active', 'Canceled', 'Expired', 'Failed'] },
              userId: objectId,
            },
          },
          response: { 200: listOf('AdminSubscription'), ...errors(400, 401) },
        },
      },
      async request => ({ success: true, data: await adminManagementService.listSubscriptions(request.query) })
    );

    fastify.post(
      '/subscriptions',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Give a viewer a plan',
          description: 'Viewer plan editor: activates the plan now without payment and replaces the current plan.',
          security,
          body: { type: 'object', required: ['userId', 'planId'], properties: { userId: objectId, planId: objectId } },
          response: { 201: one('AdminSubscription'), ...errors(400, 401, 404) },
        },
      },
      async (request, reply) => {
        reply.status(201);
        return { success: true, data: await adminManagementService.grantSubscription(request.body, adminId(request)) };
      }
    );

    fastify.patch(
      '/subscriptions/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Change subscription',
          description:
            '`expiresAt` moves the end of a running plan. `state: Canceled` ends it now, without a refund. `state: Active` starts a cancelled or expired one again (send a future `expiresAt` when it is over) and replaces the plan the viewer has now.',
          security,
          params: idParam,
          body: {
            type: 'object',
            minProperties: 1,
            properties: {
              state: { type: 'string', enum: ['Active', 'Canceled'] },
              expiresAt: { type: 'string', maxLength: 40, examples: ['2027-01-31'], description: 'Date (end of that day in India) or full date and time' },
            },
          },
          response: { 200: one('AdminSubscription'), ...errors(400, 401, 404, 409) },
        },
      },
      async request => ({ success: true, data: await adminManagementService.updateSubscription(request.params.id, request.body) })
    );

    fastify.delete(
      '/subscriptions/:id',
      {
        schema: {
          tags: MEMBERSHIP,
          summary: 'Delete subscription record',
          description: 'Also removes it from the viewer\'s payment history. A running plan must be cancelled first (`409 SUBSCRIPTION_ACTIVE`).',
          security,
          params: idParam,
          response: { 200: okMessage, ...errors(401, 404, 409) },
        },
      },
      async request => {
        await adminManagementService.deleteSubscription(request.params.id);
        return { success: true, message: 'The subscription record has been deleted.' };
      }
    );
  };
}
