import { createAdminAuthService } from '../services/adminAuthService.js';
import { createUserAuthService } from '../services/userAuthService.js';
import { createMemoryAuthStore } from '../storage/authStore.js';
import { createDevJwtSecret, createJwtService } from './jwt.js';
import { createConsoleOtpSender } from './providers.js';
import { createSessionService } from './sessions.js';

export const DEFAULT_ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const DEFAULT_USER_ACCESS_TTL_MS = 60 * 60 * 1000;
export const DEFAULT_USER_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Builds the admin and app-user auth services over one auth store.
 *
 * Outside production the OTP sender logs codes to the server log and, when `exposeDevOtp` is on,
 * the send/resend responses include `devOtp` so the flow can be tested from Postman. In production
 * no sender is set by default, so OTP endpoints answer 503 until a real SMS/email sender is passed.
 */
export function createAuthServices({
  store = createMemoryAuthStore(),
  config = {},
  otpSender,
  activity,
  logger = console,
  now = () => Date.now(),
} = {}) {
  const isProduction = config.nodeEnv === 'production';
  const jwt = createJwtService({ secret: config.jwtSecret || createDevJwtSecret() });
  const sessions = createSessionService(store, { jwt, now });

  const admin = createAdminAuthService({
    store,
    sessions,
    sessionTtlMs: config.adminSessionTtlMs ?? DEFAULT_ADMIN_SESSION_TTL_MS,
    now,
  });

  const user = createUserAuthService({
    store,
    sessions,
    accessTtlMs: config.userAccessTtlMs ?? DEFAULT_USER_ACCESS_TTL_MS,
    refreshTtlMs: config.userRefreshTtlMs ?? DEFAULT_USER_REFRESH_TTL_MS,
    otpSender: otpSender === undefined ? (isProduction ? null : createConsoleOtpSender(logger)) : otpSender,
    exposeDevOtp: !isProduction && Boolean(config.exposeDevOtp ?? true),
    activity,
    now,
  });

  return { store, sessions, admin, user };
}
