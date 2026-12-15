import { errors } from '../docs/apiDocs.js';
import { objectId, ok } from '../docs/catalogSchemas.js';
import { ValidationError } from '../errors/AppError.js';
import { DEVICE_PLATFORMS } from '../models/DeviceToken.js';

const APP_TAGS = ['Push Notifications'];
const ADMIN_TAGS = ['Admin Push'];
const str = { type: 'string' };
const nstr = { type: ['string', 'null'] };
const int = { type: 'integer' };

const device = {
  type: 'object',
  properties: { platform: nstr, deviceId: nstr, appVersion: nstr, lastSeenAt: nstr },
};
const sendResult = {
  type: 'object',
  properties: { tokens: int, successCount: int, failureCount: int, removedTokens: int },
};
const registerBody = {
  type: 'object',
  required: ['fcmToken'],
  properties: {
    fcmToken: { type: 'string', maxLength: 4096, description: 'Token from FirebaseMessaging.instance.getToken()' },
    platform: { type: 'string', maxLength: 20, description: `${DEVICE_PLATFORMS.join(' | ')} (any letter case)` },
    deviceId: { type: 'string', maxLength: 200, description: "The app's own install id; a refreshed token replaces the old one of this install" },
    appVersion: { type: 'string', maxLength: 40 },
  },
};

/**
 * Firebase Cloud Messaging: the app registers its FCM token here; the Studio Panel sends pushes.
 * The token itself is created on the device by the Firebase Messaging SDK, never by the server.
 */
export function createPushRoutes({ pushService, notificationService, guards, requireDatabase }) {
  return async function pushRoutes(fastify) {
    const asUser = { preHandler: [guards.requireUser, requireDatabase] };
    const asAdmin = { preHandler: [guards.requireAdmin, requireDatabase] };
    const userId = request => request.auth.user.id;
    const userSecurity = [{ userToken: [] }];
    const adminSecurity = [{ adminToken: [] }];

    const register = async request => {
      const body = request.body;
      // Old app builds send { fcmToken: "" } on logout through PUT.
      if (!String(body.fcmToken).trim()) {
        const { removed } = await pushService.removeDevice(userId(request), { deviceId: body.deviceId });
        return { success: true, message: 'Device token removed.', data: { removed } };
      }
      const data = await pushService.registerDevice(userId(request), body);
      return { success: true, message: 'Device token saved.', data };
    };

    fastify.post(
      '/app/device-token',
      {
        ...asUser,
        schema: {
          tags: APP_TAGS,
          summary: 'Register FCM token',
          description: [
            'Saves this device\'s Firebase Cloud Messaging token so the user gets push notifications.',
            '',
            'The token is created **in the app** by the Firebase Messaging SDK — the server cannot generate it:',
            '1. `await FirebaseMessaging.instance.requestPermission()`',
            '2. `final token = await FirebaseMessaging.instance.getToken()` → send it here after login / sign up / app start',
            '3. `FirebaseMessaging.instance.onTokenRefresh.listen(...)` → send the new token here again',
            '',
            'A user can have several devices (up to 10). Sending the same token again just updates it; when another account signs in on the same device the token moves to that account.',
          ].join('\n'),
          security: userSecurity,
          body: registerBody,
          response: { 200: ok(device), ...errors(400, 401, 503) },
        },
      },
      register
    );

    // "Connect FCM token to user", as in the reference backend (PATCH|POST /fcm-token): the token
    // may come as fcmToken, fcm_token or token.
    const connectSchema = {
      tags: APP_TAGS,
      description: [
        'Connects this device\'s FCM token to the signed-in user. Same as POST /api/app/device-token, with the reference backend\'s body names: send the token as `fcmToken`, `fcm_token` or `token`.',
        '',
        'Get the token in the app: `await FirebaseMessaging.instance.getToken()`; call again on `onTokenRefresh`. POST and PATCH do the same.',
      ].join('\n'),
      security: userSecurity,
      body: {
        type: 'object',
        properties: {
          fcmToken: { type: 'string', maxLength: 4096 },
          fcm_token: { type: 'string', maxLength: 4096 },
          token: { type: 'string', maxLength: 4096 },
          platform: registerBody.properties.platform,
          deviceId: registerBody.properties.deviceId,
          appVersion: registerBody.properties.appVersion,
        },
      },
      response: {
        200: ok({ type: 'object', properties: { userId: str, hasFcmToken: { type: 'boolean' }, ...device.properties } }),
        ...errors(400, 401, 503),
      },
    };
    const connect = async request => {
      const { fcmToken, fcm_token: fcmTokenSnake, token, ...rest } = request.body || {};
      const value = [fcmToken, fcmTokenSnake, token].map(item => String(item ?? '').trim()).find(Boolean);
      if (!value) throw new ValidationError('FCM token is required in request body (fcmToken, fcm_token, or token).', 'FCM_TOKEN_REQUIRED');
      const device = await pushService.registerDevice(userId(request), { ...rest, fcmToken: value });
      return {
        success: true,
        message: 'FCM token connected to user successfully',
        data: { userId: userId(request), hasFcmToken: true, ...device },
      };
    };
    // Same API at the reference backend's path (/api/user/fcm-token) and with the app's /api/app prefix.
    for (const path of ['/app/fcm-token', '/user/fcm-token']) {
      fastify.post(path, { ...asUser, schema: { ...connectSchema, summary: `Connect FCM token (POST ${path})` } }, connect);
      fastify.patch(path, { ...asUser, schema: { ...connectSchema, summary: `Connect FCM token (PATCH ${path})` } }, connect);
    }

    fastify.put(
      '/app/device-token',
      {
        ...asUser,
        schema: {
          tags: APP_TAGS,
          summary: 'Register FCM token (old)',
          description: 'Same as POST /api/app/device-token, kept for older app builds. An empty `fcmToken` removes this device (or all of the account\'s devices without `deviceId`).',
          security: userSecurity,
          body: { ...registerBody, properties: { ...registerBody.properties, fcmToken: { type: 'string', maxLength: 4096 } } },
          response: { 200: ok({ type: 'object', properties: { ...device.properties, removed: int } }), ...errors(400, 401, 503) },
        },
      },
      register
    );

    fastify.delete(
      '/app/device-token',
      {
        ...asUser,
        schema: {
          tags: APP_TAGS,
          summary: 'Remove FCM token',
          description:
            'Call **before** POST /api/app/auth/logout so this device stops getting pushes for the account. Send `fcmToken` (or `deviceId`); with an empty body every device of the account is removed.',
          security: userSecurity,
          body: {
            type: ['object', 'null'],
            properties: { fcmToken: { type: 'string', maxLength: 4096 }, deviceId: { type: 'string', maxLength: 200 } },
          },
          response: { 200: ok({ type: 'object', properties: { removed: int } }), ...errors(401, 503) },
        },
      },
      async request => {
        const data = await pushService.removeDevice(userId(request), request.body || {});
        return { success: true, message: 'Device token removed.', data };
      }
    );

    fastify.get(
      '/app/devices',
      {
        ...asUser,
        schema: {
          tags: APP_TAGS,
          summary: 'My devices',
          description: 'Devices registered for push on this account, most recently seen first.',
          security: userSecurity,
          response: { 200: ok({ type: 'array', items: device }), ...errors(401, 503) },
        },
      },
      async request => ({ success: true, data: await pushService.listDevices(userId(request)) })
    );

    // Studio Panel
    fastify.get(
      '/admin/push/status',
      {
        ...asAdmin,
        schema: {
          tags: ADMIN_TAGS,
          summary: 'Push status',
          description: '`configured` is false when the server has no Firebase service account (pushes are not sent).',
          security: adminSecurity,
          response: { 200: ok({ type: 'object', properties: { configured: { type: 'boolean' } } }), ...errors(401) },
        },
      },
      async () => ({ success: true, data: { configured: pushService.configured } })
    );

    fastify.post(
      '/admin/push/test',
      {
        ...asAdmin,
        schema: {
          tags: ADMIN_TAGS,
          summary: 'Send test push',
          description:
            'Sends a push to every device of one viewer (`userId`) or to one raw `fcmToken` — to check the Firebase setup in the app. `data` values are sent as strings in the message data.',
          security: adminSecurity,
          body: {
            type: 'object',
            required: ['title', 'body'],
            properties: {
              userId: objectId,
              fcmToken: { type: 'string', minLength: 1, maxLength: 4096 },
              title: { type: 'string', minLength: 1, maxLength: 120 },
              body: { type: 'string', minLength: 1, maxLength: 500 },
              // patternProperties (not additionalProperties): the app-wide Ajv removes additional properties.
              data: { type: 'object', maxProperties: 20, patternProperties: { '^[A-Za-z0-9_.-]{1,40}$': { type: ['string', 'number', 'boolean'] } } },
            },
          },
          response: { 200: ok(sendResult), ...errors(400, 401, 404, 503) },
        },
      },
      async request => {
        const { userId: id, fcmToken } = request.body;
        if (!id && !fcmToken) throw new ValidationError('Send userId or fcmToken.');
        const data = await pushService.sendTest(request.body);
        return { success: true, message: `Sent to ${data.successCount} of ${data.tokens} device(s).`, data };
      }
    );

    fastify.post(
      '/admin/notifications/:id/push',
      {
        ...asAdmin,
        schema: {
          tags: ADMIN_TAGS,
          summary: 'Send notification as push',
          description:
            'Publishing a notification already sends its push once. This sends it again to the audience\'s devices whose notification settings allow its type. `push` in the answer has the outcome.',
          security: adminSecurity,
          params: { type: 'object', required: ['id'], properties: { id: objectId } },
          response: { 200: ok({ $ref: 'AdminNotification#' }), ...errors(400, 401, 404, 503) },
        },
      },
      async request => ({ success: true, data: await notificationService.adminSendPush(request.params.id) })
    );
  };
}
