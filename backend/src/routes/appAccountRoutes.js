import { errors } from '../docs/apiDocs.js';
import { objectId, ok, okMessage, plan, planOrNull, subscription, subscriptionOrNull } from '../docs/catalogSchemas.js';
import { AGE_RATINGS } from '../models/Content.js';
import { APP_LANGUAGES, SUBTITLE_OPTIONS, VIDEO_QUALITY_OPTIONS } from '../services/preferencesService.js';

const PLANS = ['Subscription & Billing'];
const NOTIFICATIONS = ['Notifications'];
const SETTINGS = ['Account & Preferences'];
const security = [{ userToken: [] }];
const preferences = ok({ $ref: 'Preferences#' });
const bool = { type: 'boolean' };

/**
 * My Space: plans and payments, billing history, notifications, preferences and account security.
 * Preferences and password work with either store; plans, billing and notifications need MongoDB.
 * Push device tokens are in routes/pushRoutes.js.
 */
export function createAppAccountRoutes({
  subscriptionService,
  notificationService,
  preferencesService,
  libraryService,
  pushService,
  userAuthService,
  guards,
  requireDatabase,
}) {
  return async function appAccountRoutes(fastify) {
    fastify.addHook('preHandler', guards.requireUser);
    const userId = request => request.auth.user.id;
    const withDb = { preHandler: requireDatabase };

    // Subscription & Plans
    fastify.get(
      '/plans',
      {
        ...withDb,
        schema: {
          tags: PLANS,
          summary: 'Plans',
          description: '"Choose Your Plan" list.',
          security,
          response: { 200: ok({ type: 'array', items: plan }), ...errors(401) },
        },
      },
      async () => ({ success: true, data: await subscriptionService.listPlans() })
    );

    fastify.get(
      '/subscription',
      {
        ...withDb,
        schema: {
          tags: PLANS,
          summary: 'Current plan',
          description: '"Current plan" card: status, next billing date and amount. `subscription` is null without a plan.',
          security,
          response: {
            200: ok({ type: 'object', properties: { subscription: subscriptionOrNull, plan: planOrNull } }),
            ...errors(401),
          },
        },
      },
      async request => ({ success: true, data: await subscriptionService.current(userId(request)) })
    );

    fastify.get(
      '/plans/:planId/quote',
      {
        ...withDb,
        schema: {
          tags: PLANS,
          summary: 'Billing details',
          description: 'Plan amount, taxes and total payable for the selected plan.',
          security,
          params: { type: 'object', required: ['planId'], properties: { planId: objectId } },
          response: {
            200: ok({
              type: 'object',
              properties: {
                plan,
                amount: { type: 'number' },
                taxPercent: { type: 'number' },
                taxAmount: { type: 'number' },
                totalAmount: { type: 'number' },
                currency: { type: 'string' },
              },
            }),
            ...errors(401, 404),
          },
        },
      },
      async request => ({ success: true, data: await subscriptionService.quote(request.params.planId) })
    );

    fastify.post(
      '/subscription/checkout',
      {
        ...withDb,
        schema: {
          tags: PLANS,
          summary: 'Continue to Payment',
          description:
            'Creates the payment. With `gateway: razorpay`, open Razorpay Checkout with `razorpay.keyId` and `razorpay.orderId`, then call Verify Payment with its result. ' +
            'With `gateway: dev` (local testing only) call Verify Payment with just the subscriptionId.\n\nErrors: `503 PAYMENTS_NOT_CONFIGURED`.',
          security,
          body: {
            type: 'object',
            required: ['planId'],
            properties: {
              planId: objectId,
              paymentMethod: { type: 'string', enum: ['upi', 'card', 'netbanking'], default: 'upi' },
              upiId: { type: 'string', maxLength: 100, examples: ['anaya@okaxis'] },
            },
          },
          response: {
            200: ok({
              type: 'object',
              properties: {
                subscriptionId: { type: 'string' },
                amount: { type: 'number' },
                taxAmount: { type: 'number' },
                totalAmount: { type: 'number' },
                currency: { type: 'string' },
                gateway: { type: 'string', enum: ['razorpay', 'dev'] },
                razorpay: {
                  type: ['object', 'null'],
                  properties: {
                    keyId: { type: 'string' },
                    orderId: { type: 'string' },
                    amount: { type: 'integer', description: 'In paise' },
                    currency: { type: 'string' },
                  },
                },
              },
            }),
            ...errors(400, 401, 404, 503),
          },
        },
      },
      async request => ({ success: true, data: await subscriptionService.checkout(userId(request), request.body) })
    );

    fastify.post(
      '/subscription/verify',
      {
        ...withDb,
        schema: {
          tags: PLANS,
          summary: 'Verify Payment',
          description:
            'Checks the Razorpay signature and activates the plan. Errors: `402 PAYMENT_VERIFICATION_FAILED`, `409 PAYMENT_ALREADY_PROCESSED`.',
          security,
          body: {
            type: 'object',
            required: ['subscriptionId'],
            properties: {
              subscriptionId: objectId,
              razorpayOrderId: { type: 'string', maxLength: 100 },
              razorpayPaymentId: { type: 'string', maxLength: 100 },
              razorpaySignature: { type: 'string', maxLength: 200 },
            },
          },
          response: { 200: ok(subscription), ...errors(400, 401, 402, 404, 409) },
        },
      },
      async request => ({
        success: true,
        message: 'Your plan is active.',
        data: await subscriptionService.verify(userId(request), request.body),
      })
    );

    fastify.get(
      '/billing',
      {
        ...withDb,
        schema: {
          tags: PLANS,
          summary: 'Billing & Transactions',
          security,
          response: {
            200: ok({
              type: 'object',
              properties: {
                totalPaid: { type: 'number' },
                currency: { type: 'string' },
                transactions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      invoiceNumber: { type: ['string', 'null'] },
                      planName: { type: 'string' },
                      planCycle: { type: 'string' },
                      amount: { type: 'number' },
                      taxAmount: { type: 'number' },
                      totalAmount: { type: 'number' },
                      currency: { type: 'string' },
                      paymentMethod: { type: 'string' },
                      status: { type: 'string', enum: ['paid', 'failed'] },
                      paidAt: { type: ['string', 'null'] },
                      createdAt: { type: ['string', 'null'] },
                    },
                  },
                },
              },
            }),
            ...errors(401),
          },
        },
      },
      async request => ({ success: true, data: await subscriptionService.billing(userId(request)) })
    );

    // Notifications
    fastify.get(
      '/notifications',
      {
        ...withDb,
        schema: {
          tags: NOTIFICATIONS,
          summary: 'Notifications',
          description: 'Filter chips: `type` = new_releases, episodes, subscriptions, offers, continue_watching. Omit for All.',
          security,
          querystring: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['new_releases', 'episodes', 'subscriptions', 'offers', 'continue_watching'] },
              page: { type: 'integer', minimum: 1, default: 1 },
              limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
            },
          },
          response: {
            200: ok({
              type: 'object',
              properties: {
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      title: { type: 'string' },
                      message: { type: 'string' },
                      type: { type: 'string' },
                      contentId: { type: ['string', 'null'] },
                      publishedAt: { type: ['string', 'null'] },
                      read: bool,
                    },
                  },
                },
                total: { type: 'integer' },
                unreadCount: { type: 'integer' },
              },
            }),
            ...errors(400, 401),
          },
        },
      },
      async request => ({ success: true, data: await notificationService.list(userId(request), request.query) })
    );

    fastify.post(
      '/notifications/read-all',
      {
        ...withDb,
        schema: {
          tags: NOTIFICATIONS,
          summary: 'Mark all Read',
          security,
          response: { 200: ok({ type: 'object', properties: { marked: { type: 'integer' } } }), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await notificationService.markAllRead(userId(request)) })
    );

    fastify.post(
      '/notifications/:id/read',
      {
        ...withDb,
        schema: {
          tags: NOTIFICATIONS,
          summary: 'Mark one as read',
          security,
          params: { type: 'object', required: ['id'], properties: { id: objectId } },
          response: { 200: okMessage, ...errors(401, 404) },
        },
      },
      async request => {
        await notificationService.markRead(userId(request), request.params.id);
        return { success: true, message: 'Marked as read.' };
      }
    );

    fastify.delete(
      '/notifications/:id',
      {
        ...withDb,
        schema: {
          tags: NOTIFICATIONS,
          summary: 'Delete a notification',
          description:
            'Removes the notification from this user\'s Notifications screen only (other users still see it). It no longer counts as unread.',
          security,
          params: { type: 'object', required: ['id'], properties: { id: objectId } },
          response: { 200: okMessage, ...errors(401, 404) },
        },
      },
      async request => {
        await notificationService.remove(userId(request), request.params.id);
        return { success: true, message: 'Notification deleted.' };
      }
    );

    fastify.delete(
      '/notifications',
      {
        ...withDb,
        schema: {
          tags: NOTIFICATIONS,
          summary: 'Clear all notifications',
          description:
            'Deletes every notification on this user\'s Notifications screen (or only one filter chip with `type`). Notifications published later still appear.',
          security,
          querystring: {
            type: 'object',
            properties: { type: { type: 'string', enum: ['new_releases', 'episodes', 'subscriptions', 'offers', 'continue_watching'] } },
          },
          response: {
            200: { type: 'object', properties: { success: bool, message: { type: 'string' }, data: { type: 'object', properties: { deleted: { type: 'integer' } } } } },
            ...errors(400, 401),
          },
        },
      },
      async request => ({
        success: true,
        message: 'Notifications cleared.',
        data: await notificationService.removeAll(userId(request), request.query),
      })
    );

    // Preferences
    fastify.get(
      '/preferences',
      {
        schema: {
          tags: SETTINGS,
          summary: 'Get preferences',
          description: 'Playback, Notification Settings, Language, Parental Controls and theme.',
          security,
          response: { 200: preferences, ...errors(401) },
        },
      },
      async request => ({ success: true, data: await preferencesService.get(userId(request)) })
    );

    const savePreferences = (path, summary, description, properties, save) =>
      fastify.put(
        path,
        {
          schema: {
            tags: SETTINGS,
            summary,
            description: `${description} Send only the fields that changed.`,
            security,
            body: { type: 'object', properties },
            response: { 200: preferences, ...errors(400, 401) },
          },
        },
        async request => ({
          success: true,
          message: 'Your preferences have been saved.',
          data: await save(userId(request), request.body),
        })
      );

    savePreferences(
      '/preferences/playback',
      'Playback Preferences',
      'Playback Preferences screen and the player settings sheets (quality, audio, subtitles).',
      {
        videoQuality: { type: 'string', enum: VIDEO_QUALITY_OPTIONS },
        autoplayNextEpisode: bool,
        skipIntro: bool,
        previewAutoplay: bool,
        pictureInPicture: bool,
        audioLanguage: { type: 'string', enum: APP_LANGUAGES },
        subtitleLanguage: { type: 'string', enum: SUBTITLE_OPTIONS },
        alwaysShowSubtitles: bool,
        dataSaver: bool,
      },
      (id, body) => preferencesService.updatePlayback(id, body)
    );

    savePreferences(
      '/preferences/notifications',
      'Notification Settings',
      'Which updates the user wants to receive.',
      { all: bool, newReleases: bool, newEpisodes: bool, continueWatching: bool, billing: bool, offers: bool },
      (id, body) => preferencesService.updateNotifications(id, body)
    );

    savePreferences(
      '/preferences/language',
      'Language Preferences',
      'App display language and content languages.',
      {
        appLanguage: { type: 'string', enum: APP_LANGUAGES },
        contentLanguages: { type: 'array', items: { type: 'string', enum: APP_LANGUAGES }, minItems: 1, maxItems: APP_LANGUAGES.length },
      },
      (id, body) => preferencesService.updateLanguage(id, body)
    );

    savePreferences(
      '/preferences/parental',
      'Parental Controls',
      'Parental Controls switches, allowed content rating, and "Save Parental PIN" (`pin`, 4 digits). Titles above the allowed rating then need the PIN to play.',
      {
        enabled: bool,
        allowedRating: { type: 'string', enum: AGE_RATINGS },
        requirePinForMature: bool,
        kidsProfileLock: bool,
        pin: { type: 'string', pattern: '^\\d{4}$', examples: ['1234'] },
      },
      (id, body) => preferencesService.updateParental(id, body)
    );

    savePreferences(
      '/preferences/theme',
      'Theme',
      '"Turn on Light theme" toggle.',
      { theme: { type: 'string', enum: ['dark', 'light'] } },
      (id, body) => preferencesService.updateTheme(id, body.theme)
    );

    // Privacy & Security
    fastify.post(
      '/auth/change-password',
      {
        schema: {
          tags: SETTINGS,
          summary: 'Change Password',
          description:
            'Privacy & Security → Change Password. Other devices are signed out; this one stays signed in.\n\nErrors: `401 INVALID_CURRENT_PASSWORD`, `400 WEAK_PASSWORD`, `400 PASSWORD_MISMATCH`.',
          security,
          body: {
            type: 'object',
            required: ['currentPassword', 'newPassword', 'confirmPassword'],
            properties: {
              currentPassword: { type: 'string', maxLength: 128 },
              newPassword: { type: 'string', maxLength: 128, examples: ['Bhiyu@456'] },
              confirmPassword: { type: 'string', maxLength: 128, examples: ['Bhiyu@456'] },
            },
          },
          response: { 200: okMessage, ...errors(400, 401) },
        },
      },
      async request => {
        await userAuthService.changePassword(userId(request), request.auth.token, request.body);
        return { success: true, message: 'Your password has been updated.' };
      }
    );

    fastify.delete(
      '/account',
      {
        schema: {
          tags: SETTINGS,
          summary: 'Delete Account',
          description:
            'Privacy & Security → Delete Account. Signs out everywhere and deletes the account, My List, history, notification reads and push devices. Payment records are kept for accounting.',
          security,
          response: { 200: okMessage, ...errors(401) },
        },
      },
      async request => {
        const id = userId(request);
        if (requireDatabase.isAvailable()) {
          await libraryService.deleteUserData(id);
          await pushService?.removeAllDevices(id);
        }
        await userAuthService.deleteAccount(id);
        return { success: true, message: 'Your account has been deleted.' };
      }
    );
  };
}
