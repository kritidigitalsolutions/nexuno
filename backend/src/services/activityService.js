import { AppUser } from '../models/AppUser.js';
import { UserLoginLog } from '../models/UserLoginLog.js';

const TOUCH_INTERVAL_MS = 2 * 60 * 1000;
const MAX_CACHED_USERS = 5000;

/**
 * Login logs and "last active" tracking, as in the reference backend's isAuth middleware:
 * every sign-in writes a UserLoginLog row and bumps loginCount, and authenticated requests update
 * lastActiveAt at most once every 2 minutes per user. Writes are fire-and-forget, so a logging
 * failure never fails the request.
 */
export function createMongoActivityTracker({ now = () => Date.now(), logger = console } = {}) {
  const lastTouch = new Map();
  const ignore = error => logger.warn?.(`Activity tracking failed: ${error.message}`);

  return {
    recordLogin(user, event, meta = {}) {
      const at = new Date(now());
      lastTouch.set(String(user.id), at.getTime());
      return Promise.all([
        UserLoginLog.create({
          userId: user.id,
          name: user.fullName || '',
          mobile: user.mobile ? `${user.countryCode || ''}${user.mobile}` : '',
          email: user.email || '',
          event,
          authProvider: meta.authProvider === 'google' ? 'google' : 'otp',
          ipAddress: String(meta.ip || ''),
          userAgent: String(meta.userAgent || '').slice(0, 300),
          loginAt: at,
          lastActiveAt: at,
        }),
        AppUser.updateOne({ _id: user.id }, { $set: { lastActiveAt: at }, $inc: { loginCount: 1 } }),
      ]).catch(ignore);
    },

    touch(userId) {
      const id = String(userId);
      const at = now();
      if (at - (lastTouch.get(id) || 0) < TOUCH_INTERVAL_MS) return;
      if (lastTouch.size > MAX_CACHED_USERS) lastTouch.clear();
      lastTouch.set(id, at);
      const date = new Date(at);
      AppUser.updateOne({ _id: id }, { $set: { lastActiveAt: date } }).catch(ignore);
      UserLoginLog.findOne({ userId: id })
        .sort({ loginAt: -1 })
        .then(log => {
          if (!log) return undefined;
          log.lastActiveAt = date;
          log.sessionDurationSec = Math.max(0, Math.round((at - log.loginAt.getTime()) / 1000));
          return log.save();
        })
        .catch(ignore);
    },
  };
}

/** Used with the local file store, which has no login log. */
export const noopActivityTracker = { recordLogin() {}, touch() {} };
