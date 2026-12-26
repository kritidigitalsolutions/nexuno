import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError.js';
import { AppUser } from '../models/AppUser.js';
import { DEVICE_PLATFORMS, DeviceToken } from '../models/DeviceToken.js';
import { Subscription } from '../models/Subscription.js';
import { readPreferences } from './preferencesService.js';
import { isObjectId } from './subscriptionService.js';

/** Most devices kept per account; the least recently seen beyond this are dropped. */
export const MAX_DEVICES_PER_USER = 10;
/** FCM accepts at most 500 tokens per multicast request. */
const BATCH_SIZE = 500;
/** Per-token errors that mean the token will never work again (app uninstalled, token rotated). */
const DEAD_TOKEN_CODES = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);

/** Notification type → the My Space notification setting that turns its push on or off. */
export const PUSH_PREFERENCE_FOR_TYPE = {
  new_releases: 'newReleases',
  episodes: 'newEpisodes',
  continue_watching: 'continueWatching',
  subscriptions: 'billing',
  offers: 'offers',
};

const APP_NAME = 'bhiyu-push';

/** Firebase Admin messaging client for the service account (the same one used for Google sign-in). */
export function createFirebaseMessaging(serviceAccount) {
  const app =
    getApps().find(item => item.name === APP_NAME) ||
    initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id }, APP_NAME);
  return getMessaging(app);
}

const toIso = value => (value ? new Date(value).toISOString() : null);
const chunks = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

function formatDevice(row) {
  return {
    platform: row.platform || null,
    deviceId: row.deviceId || null,
    appVersion: row.appVersion || null,
    lastSeenAt: toIso(row.lastSeenAt),
  };
}

/** Does this user want a push for this notification type? ("All notifications" off → none.) */
export function wantsPush(user, type, defaults) {
  const settings = readPreferences(user, defaults).notifications;
  if (!settings.all) return false;
  const key = PUSH_PREFERENCE_FOR_TYPE[type];
  return key ? settings[key] !== false : true;
}

/**
 * Push notifications through Firebase Cloud Messaging.
 *
 * The app gets its FCM token from the Firebase Messaging SDK (getToken / onTokenRefresh) and
 * registers it here; the server never creates tokens. Pushes go out when a Studio Panel
 * notification is published, to the users in its audience whose notification settings allow it.
 * Tokens FCM reports as dead are deleted.
 *
 * `messaging` is a firebase-admin Messaging (or a stand-in with sendEachForMulticast). Without
 * one, devices are still saved but sending answers 503 PUSH_NOT_CONFIGURED.
 */
export function createPushService({ messaging = null, androidChannelId = '', defaults = async () => undefined, now = () => Date.now(), logger = null } = {}) {
  function requireMessaging() {
    if (!messaging) {
      throw new ServiceUnavailableError(
        'Push notifications are not set up on this server. Add the Firebase service account and restart.',
        'PUSH_NOT_CONFIGURED'
      );
    }
  }

  function buildMessage({ title, body, data = {} }) {
    const stringData = Object.fromEntries(
      Object.entries(data)
        .filter(([, value]) => value !== undefined && value !== null)
        .map(([key, value]) => [key, String(value)])
    );
    return {
      notification: { title, body },
      data: { click_action: 'FLUTTER_NOTIFICATION_CLICK', ...stringData },
      // As the reference backend's fcm.service: wake the device, Flutter click action, iOS priority 10.
      android: {
        priority: 'high',
        notification: { sound: 'default', clickAction: 'FLUTTER_NOTIFICATION_CLICK', ...(androidChannelId ? { channelId: androidChannelId } : {}) },
      },
      apns: { headers: { 'apns-priority': '10' }, payload: { aps: { sound: 'default', 'mutable-content': 1 } } },
    };
  }

  /**
   * Keeps app_users.fcmToken / fcmTokenUpdatedAt (the reference backend's fields) on the user's
   * most recently seen device, or empty when none is left.
   */
  async function syncUserTokens(userIds) {
    const ids = [...new Set(userIds.filter(Boolean).map(String))];
    await Promise.all(ids.map(async id => {
      const latest = await DeviceToken.findOne({ user: id }, 'token lastSeenAt').sort({ lastSeenAt: -1 }).lean();
      await AppUser.updateOne(
        { _id: id },
        { $set: { fcmToken: latest?.token ?? '', fcmTokenUpdatedAt: latest?.lastSeenAt ?? null } }
      );
    }));
  }

  /** Deletes tokens (any owner) and updates the owners' fcmToken. */
  async function deleteTokens(filter) {
    const owners = await DeviceToken.distinct('user', filter);
    const { deletedCount } = await DeviceToken.deleteMany(filter);
    if (deletedCount) await syncUserTokens(owners);
    return deletedCount;
  }

  /** Sends one message to many tokens in batches of 500 and deletes the dead tokens. */
  async function sendToTokens(tokens, message) {
    requireMessaging();
    const result = { tokens: tokens.length, successCount: 0, failureCount: 0, removedTokens: 0 };
    for (const batch of chunks(tokens, BATCH_SIZE)) {
      const response = await messaging.sendEachForMulticast({ ...message, tokens: batch });
      result.successCount += response.successCount;
      result.failureCount += response.failureCount;
      const dead = batch.filter((_, i) => !response.responses[i]?.success && DEAD_TOKEN_CODES.has(response.responses[i]?.error?.code));
      if (dead.length) {
        result.removedTokens += await deleteTokens({ token: { $in: dead } });
      }
    }
    return result;
  }

  async function tokensOf(userIds) {
    const rows = await DeviceToken.find({ user: { $in: userIds } }, 'token').lean();
    return rows.map(row => row.token);
  }

  /** Users with a device who should get this notification: audience, active account, settings. */
  async function recipients(notification) {
    const withDevices = await DeviceToken.distinct('user');
    if (!withDevices.length) return [];
    let users = await AppUser.find({ _id: { $in: withDevices }, status: 'active' }, 'preferences').lean();
    const settings = await defaults();
    users = users.filter(user => wantsPush(user, notification.type, settings));
    if (notification.audience === 'subscribers' && users.length) {
      const subscribed = await Subscription.distinct('user', {
        user: { $in: users.map(user => user._id) },
        status: 'active',
        endDate: { $gt: new Date(now()) },
      });
      const ids = new Set(subscribed.map(String));
      users = users.filter(user => ids.has(String(user._id)));
    }
    return users.map(user => user._id);
  }

  return {
    configured: Boolean(messaging),

    /** Saves this install's token for the user (moves it from another account if needed). */
    async registerDevice(userId, { fcmToken, platform, deviceId, appVersion } = {}) {
      const token = String(fcmToken || '').trim();
      if (!token) throw new ValidationError('Send the FCM token from the Firebase Messaging SDK.', 'FCM_TOKEN_REQUIRED');
      if (token.length > 4096) throw new ValidationError('The device token is too long.');
      const os = platform ? String(platform).trim().toLowerCase() : '';
      if (os && !DEVICE_PLATFORMS.includes(os)) throw new ValidationError(`platform must be one of: ${DEVICE_PLATFORMS.join(', ')}.`);
      const install = String(deviceId || '').trim().slice(0, 200);

      const previousOwner = (await DeviceToken.findOne({ token }, 'user').lean())?.user;
      const row = await DeviceToken.findOneAndUpdate(
        { token },
        {
          $set: {
            user: userId,
            platform: os,
            deviceId: install,
            appVersion: String(appVersion || '').trim().slice(0, 40),
            lastSeenAt: new Date(now()),
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();

      // A refreshed token replaces the old one of the same install.
      if (install) await DeviceToken.deleteMany({ user: userId, deviceId: install, token: { $ne: token } });
      const extra = await DeviceToken.find({ user: userId }, '_id').sort({ lastSeenAt: -1 }).skip(MAX_DEVICES_PER_USER).lean();
      if (extra.length) await DeviceToken.deleteMany({ _id: { $in: extra.map(item => item._id) } });
      await syncUserTokens([userId, previousOwner]);

      return formatDevice(row);
    },

    /**
     * Removes this install's token (call before signing out). With no token, removes the
     * install's tokens by deviceId, or every token of the account when neither is sent.
     */
    async removeDevice(userId, { fcmToken, deviceId } = {}) {
      const token = String(fcmToken || '').trim();
      const install = String(deviceId || '').trim();
      const filter = { user: userId };
      if (token) filter.token = token;
      else if (install) filter.deviceId = install;
      return { removed: await deleteTokens(filter) };
    },

    /** Logout: forgets this token, whoever it belongs to now. */
    async removeToken(fcmToken) {
      return { removed: await deleteTokens({ token: String(fcmToken || '').trim() }) };
    },

    async listDevices(userId) {
      const rows = await DeviceToken.find({ user: userId }).sort({ lastSeenAt: -1 }).lean();
      return rows.map(formatDevice);
    },

    /** Delete Account. */
    async removeAllDevices(userId) {
      await DeviceToken.deleteMany({ user: userId });
    },

    /**
     * Push for a published Studio Panel notification. Never throws: the outcome is returned and
     * saved on the notification (`status`: sent, no_recipients, not_configured or failed).
     */
    async sendNotification(notification) {
      const at = new Date(now());
      let outcome;
      try {
        if (!messaging) {
          outcome = { status: 'not_configured', users: 0, tokens: 0, successCount: 0, failureCount: 0, removedTokens: 0 };
        } else {
          const users = await recipients(notification);
          const tokens = users.length ? await tokensOf(users) : [];
          if (!tokens.length) {
            outcome = { status: 'no_recipients', users: 0, tokens: 0, successCount: 0, failureCount: 0, removedTokens: 0 };
          } else {
            const message = buildMessage({
              title: notification.title,
              body: notification.message,
              data: {
                notificationId: String(notification._id),
                type: notification.type,
                contentId: notification.content ? String(notification.content) : '',
              },
            });
            outcome = { status: 'sent', users: users.length, ...(await sendToTokens(tokens, message)) };
          }
        }
      } catch (error) {
        logger?.error?.({ err: error }, 'Push notification failed');
        outcome = { status: 'failed', users: 0, tokens: 0, successCount: 0, failureCount: 0, removedTokens: 0, error: 'Firebase did not accept the push.' };
      }
      return { ...outcome, sentAt: at.toISOString() };
    },

    /** Studio Panel test push: to one user's devices, or to one raw token. */
    async sendTest({ userId, fcmToken, title, body, data } = {}) {
      requireMessaging();
      let tokens;
      if (fcmToken) tokens = [String(fcmToken).trim()];
      else {
        if (!isObjectId(userId) || !(await AppUser.exists({ _id: userId }))) {
          throw new NotFoundError('This user was not found.', 'USER_NOT_FOUND');
        }
        tokens = await tokensOf([userId]);
        if (!tokens.length) throw new NotFoundError('This user has no registered device. Open the app and sign in first.', 'NO_DEVICES');
      }
      const message = buildMessage({ title: String(title).trim(), body: String(body).trim(), data: { type: 'test', ...data } });
      try {
        return await sendToTokens(tokens, message);
      } catch (error) {
        logger?.error?.({ err: error }, 'Test push failed');
        throw new ServiceUnavailableError(`Firebase did not accept the push (${error?.code || 'unknown error'}).`, 'PUSH_FAILED');
      }
    },
  };
}
