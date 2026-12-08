import { createAdminAuthService } from '../services/adminAuthService.js';
import { createUserAuthService } from '../services/userAuthService.js';
import { createMemoryAuthStore } from '../storage/authStore.js';
import { createConsoleOtpSender, createGoogleTokenVerifier } from './providers.js';
import { createSessionService } from './sessions.js';

export const DEFAULT_ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const DEFAULT_USER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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
  verifyGoogleIdToken,
  logger = console,
  now = () => Date.now(),
} = {}) {
  const isProduction = config.nodeEnv === 'production';
  const sessions = createSessionService(store, { now });

  const admin = createAdminAuthService({
    store,
    sessions,
    sessionTtlMs: config.adminSessionTtlMs ?? DEFAULT_ADMIN_SESSION_TTL_MS,
    now,
  });

  const user = createUserAuthService({
    store,
    sessions,
    sessionTtlMs: config.userSessionTtlMs ?? DEFAULT_USER_SESSION_TTL_MS,
    otpSender: otpSender === undefined ? (isProduction ? null : createConsoleOtpSender(logger)) : otpSender,
    verifyGoogleIdToken:
      verifyGoogleIdToken === undefined ? createGoogleTokenVerifier(config.googleClientIds) : verifyGoogleIdToken,
    exposeDevOtp: !isProduction && Boolean(config.exposeDevOtp ?? true),
    otpPolicy: config.otpPolicy,
    now,
  });

  return { store, sessions, admin, user };
}
