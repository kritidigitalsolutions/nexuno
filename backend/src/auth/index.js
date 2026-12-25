import { createAdminAuthService } from '../services/adminAuthService.js';
import { createUserAuthService } from '../services/userAuthService.js';
import { createAvatarService } from '../services/avatarService.js';
import { createMemoryAuthStore } from '../storage/authStore.js';
import { createDevJwtSecret, createJwtService } from './jwt.js';
import { createFirebaseGoogleVerifier } from './google.js';
import {
  createConsoleOtpSender,
  createOtpRouter,
  createSmsGatewayHubSender,
  createSmtpEmailSender,
  missingSmsSettings,
} from './providers.js';
import { createSessionService } from './sessions.js';

export const DEFAULT_ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
// 7 days, as the reference backend's JWT_EXPIRE; the refresh token then keeps the user signed in.
export const DEFAULT_USER_ACCESS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_USER_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Default OTP delivery: email OTPs go over SMTP when EMAIL_USER / EMAIL_PASS are set, mobile OTPs
 * through SMSGatewayHub when the SMS_GH_* settings are. Outside production, codes for a channel
 * without a real sender are written to the server log. In production such a channel answers 503.
 */
export function createDefaultOtpSender(config = {}, logger = console) {
  const isProduction = config.nodeEnv === 'production';
  const consoleSender = isProduction ? null : createConsoleOtpSender(logger);
  const smtp = config.email?.user && config.email?.pass ? createSmtpEmailSender(config.email) : null;
  const sms = missingSmsSettings(config.sms).length === 0 ? createSmsGatewayHubSender({ ...config.sms, logger }) : null;
  return createOtpRouter({ email: smtp ?? consoleSender, mobile: sms ?? consoleSender });
}

/**
 * Builds the admin and app-user auth services over one auth store.
 *
 * When `exposeDevOtp` is on (never in production), send-otp responses also include `devOtp` so the
 * flow can be tested from Postman and Swagger.
 */
export function createAuthServices({
  store = createMemoryAuthStore(),
  config = {},
  otpSender,
  googleVerifier,
  activity,
  // Studio Panel avatars for profile save (MongoDB; ignored without a connection).
  avatars = createAvatarService(),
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
    otpSender: otpSender === undefined ? createDefaultOtpSender(config, logger) : otpSender,
    exposeDevOtp: !isProduction && Boolean(config.exposeDevOtp ?? true),
    activity,
    avatars,
    logger,
    googleVerifier:
      googleVerifier !== undefined
        ? googleVerifier
        : config.firebaseServiceAccount
          ? createFirebaseGoogleVerifier({ serviceAccount: config.firebaseServiceAccount })
          : null,
    now,
  });

  return { store, sessions, admin, user };
}
