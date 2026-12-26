import { readParentalPin, viewerOf } from '../auth/httpAuth.js';
import { errors } from '../docs/apiDocs.js';
import { objectId, ok, okMessage, plan, planOrNull, subscription, subscriptionOrNull } from '../docs/catalogSchemas.js';
import { AGE_RATINGS } from '../models/Content.js';
import { APP_LANGUAGES, SUBTITLE_OPTIONS, VIDEO_QUALITY_OPTIONS } from '../services/preferencesService.js';
import { OTP_LENGTH } from '../services/userAuthService.js';

const PLANS = ['Subscription & Billing'];
const NOTIFICATIONS = ['Notifications'];
const SETTINGS = ['Account & Preferences'];
const security = [{ userToken: [] }];
const preferences = ok({ $ref: 'Preferences#' });
const bool = { type: 'boolean' };

/**
 * My Space: plans and payments, billing history, notifications, preferences and account deletion.
 * Preferences work with either store; plans, billing and notifications need MongoDB.
 * Push device tokens are in routes/pushRoutes.js.
 */
export function createAppAccountRoutes({
  accountService,
  subscriptionService,
  notificationService,
  preferencesService,
  profileService,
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
      async request => ({ success: true, data: await notificationService.list(viewerOf(request), request.query) })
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
      async request => ({ success: true, data: await notificationService.markAllRead(viewerOf(request)) })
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
        await notificationService.markRead(viewerOf(request), request.params.id);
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
        await notificationService.remove(viewerOf(request), request.params.id);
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
        data: await notificationService.removeAll(viewerOf(request), request.query),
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
            response: { 200: preferences, ...errors(400, 401, 403, 429) },
          },
        },
        async request => ({
          success: true,
          message: 'Your preferences have been saved.',
          data: await save(userId(request), request.body, request),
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
      'Parental Controls, for the whole account. With `enabled` on, titles above `allowedRating` do not play (`403 CONTENT_RESTRICTED`).\n\n"Set PIN for Kids & Teens": send `enabled: true`, `kidsProfileLock: true` and a 4-digit `pin`. Going from a Kids or Teen profile to an Adult one then needs the PIN. The PIN is never returned; `pinSet` says there is one. The lock works only with `enabled` on, and needs a PIN (`400 PARENTAL_PIN_NOT_SET`).\n\nWhile the lock is on, a Kids or Teen profile must send the current PIN in the `X-Parental-Pin` header to change anything here: `403 PARENTAL_PIN_REQUIRED` / `PARENTAL_PIN_INVALID`, `429 PARENTAL_PIN_LOCKED`. An Adult profile can set a new PIN without the old one.',
      {
        enabled: bool,
        allowedRating: {
          type: 'string',
          maxLength: 20,
          description: `${AGE_RATINGS.join(' | ')}. The app's labels also work: "All Ages", "All" and "Kids" are saved as U, "A - Adults" as A. The response has the saved rating.`,
          examples: ['U/A 13+'],
        },
        kidsProfileLock: bool,
        pin: { type: 'string', maxLength: 20, description: 'New parental PIN, 4 digits (`400 INVALID_PIN_FORMAT`). Leave it out to keep the saved one.', examples: ['1234'] },
      },
      async (id, body, request) => {
        await profileService.assertUnlocked(request.auth, readParentalPin(request));
        return preferencesService.updateParental(id, body);
      }
    );

    fastify.post(
      '/preferences/parental/forgot-pin',
      {
        schema: {
          tags: SETTINGS,
          summary: 'Forgot PIN: send the code',
          description:
            'Sends a 6-digit code to the mobile number or email of the account. No PIN is needed, so it works from a Kids or Teen profile. Without `channel` it goes to the mobile number when there is one. `channels` in the answer lists what else can be used, for a "Send to email instead" link.\n\nCall again to resend (after 30 seconds, else `429 OTP_RESEND_TOO_SOON`). The code is valid for 5 minutes. Then call Reset PIN.\n\nErrors: `400 PARENTAL_PIN_NOT_SET` (no PIN to reset), `400 OTP_CHANNEL_UNAVAILABLE`, `429 OTP_TOO_MANY_ATTEMPTS`, `503 OTP_DELIVERY_FAILED`.',
          security,
          body: {
            type: ['object', 'null'],
            properties: { channel: { type: 'string', enum: ['mobile', 'email'], description: 'Optional' } },
          },
          response: {
            200: ok({
              type: 'object',
              properties: {
                channel: { type: 'string', enum: ['mobile', 'email'] },
                destination: { type: 'string', description: 'Partly hidden', examples: ['+91 ******3210'] },
                channels: { type: 'array', items: { type: 'string', enum: ['mobile', 'email'] } },
                otpLength: { type: 'integer', examples: [OTP_LENGTH] },
                expiresInSeconds: { type: 'integer', examples: [300] },
                resendAfterSeconds: { type: 'integer', examples: [30] },
                devOtp: { type: 'string', description: 'Development only' },
              },
            }),
            ...errors(400, 401, 403, 429, 503),
          },
        },
      },
      async request => {
        const data = await accountService.forgotPin(userId(request), { channel: request.body?.channel });
        return { success: true, message: `We sent a code to ${data.destination}.`, data };
      }
    );

    fastify.post(
      '/preferences/parental/reset-pin',
      {
        schema: {
          tags: SETTINGS,
          summary: 'Forgot PIN: set the new PIN',
          description:
            'The code from Forgot PIN and the new 4-digit PIN. The old PIN stops working at once and a lock after wrong tries ends. Other Parental Controls stay as they are, and the active profile does not change.\n\nErrors: `400 INVALID_PIN_FORMAT` (does not use up a try), `400 OTP_INVALID` (`details.attemptsRemaining`), `400 OTP_EXPIRED`, `404 OTP_NOT_FOUND`, `429 OTP_TOO_MANY_ATTEMPTS`.',
          security,
          body: {
            type: 'object',
            required: ['otp', 'pin'],
            properties: {
              otp: { type: 'string', minLength: OTP_LENGTH, maxLength: OTP_LENGTH, examples: ['482136'] },
              pin: { type: 'string', maxLength: 20, description: 'New PIN, 4 digits', examples: ['5678'] },
            },
          },
          response: {
            200: ok({ type: 'object', properties: { pinConfigured: bool, kidsProfileLock: bool } }),
            ...errors(400, 401, 403, 404, 429),
          },
        },
      },
      async request => ({
        success: true,
        message: 'Your Parental PIN has been changed.',
        data: await accountService.resetPin(userId(request), request.body),
      })
    );

    savePreferences(
      '/preferences/theme',
      'Theme',
      '"Turn on Light theme" toggle.',
      { theme: { type: 'string', enum: ['dark', 'light'] } },
      (id, body) => preferencesService.updateTheme(id, body.theme)
    );

    // Privacy & Security
    fastify.delete(
      '/account',
      {
        schema: {
          tags: SETTINGS,
          summary: 'Delete Account',
          description:
            'Privacy & Security → Delete Account. Signs out everywhere and deletes the account, its profiles with their My List and history, notification reads and push devices. An active plan is cancelled. Payment records are kept for accounting.',
          security,
          response: { 200: okMessage, ...errors(401, 403) },
        },
      },
      async request => {
        const id = userId(request);
        await accountService.deleteAccount(id, { database: requireDatabase.isAvailable() });
        return { success: true, message: 'Your account has been deleted.' };
      }
    );
  };
}
