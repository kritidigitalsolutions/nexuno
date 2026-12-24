import { readBearerToken, readCookie, USER_REFRESH_COOKIE, userRefreshCookie } from '../auth/httpAuth.js';
import { errors } from '../docs/apiDocs.js';
import { COUNTRIES, PROFILE_AVATARS, PROFILE_TYPES } from '../models/AppUser.js';
import { requestBaseUrl } from '../services/avatarService.js';

const avatarField = {
  type: 'string',
  minLength: 1,
  maxLength: 40,
  description: `\`id\` of an avatar from GET /api/app/avatars (or a built-in id: ${PROFILE_AVATARS.join(', ')}). Unknown id → \`400 AVATAR_NOT_FOUND\`.`,
  examples: ['675a1c2e9f1b2c3d4e5f6a7b'],
};

/*
 * App user endpoints under /api/app, following the app screens.
 *
 * Sign Up: POST /auth/send-otp → POST /auth/verify-otp → POST /auth/register (Create Password)
 *          → POST /auth/profile-setup (Set up your profile)
 * Login:   POST /auth/send-otp → POST /auth/verify-otp → POST /auth/login (Enter Password)
 *          or POST /auth/reset-password (Forgot Password)
 * Profile: GET /profile, PUT /profile (Edit Profile + Update Information in one API)
 * Google:  POST /auth/google (Continue with Google: sign in and sign up)
 * Tokens:  POST /auth/refresh-token, POST /auth/logout
 *
 * Signed-in calls use `Authorization: Bearer <token>` (the access token, in the response body).
 * The refresh token is never in the body: it is set as the HttpOnly `bhiyu_refresh_token` cookie.
 * When the access token expires (401 TOKEN_EXPIRED), POST /auth/refresh-token sends the cookie
 * back and gets a new access token in `token` (and a new refresh cookie).
 *
 * The schemas below validate requests, shape responses and generate the Swagger docs (/api/docs).
 */

const AUTH_TAG = ['User Auth'];
const PROFILE_TAG = ['User Profile'];

const nullableString = (description, example) => ({
  type: 'string',
  nullable: true,
  description,
  ...(example !== undefined ? { examples: [example] } : {}),
});

const contact = {
  countryCode: { type: 'string', maxLength: 5, default: '+91', description: 'Mobile country code', examples: ['+91'] },
  mobile: { type: 'string', maxLength: 20, description: 'Mobile number (10 digits for +91). Send this OR email.', examples: ['9876543210'] },
  email: { type: 'string', maxLength: 254, description: 'Email address. Send this OR mobile.', examples: ['anaya@gmail.com'] },
};

const purpose = { type: 'string', enum: ['signup', 'login'], description: '`signup` for Sign Up, `login` for Login and Forgot Password' };

const userSchema = {
  type: 'object',
  description: 'The signed-in user',
  properties: {
    id: { type: 'string' },
    accountId: { type: 'string', examples: ['BHY-102486'] },
    fullName: { type: 'string', examples: ['Anaya Sharma'] },
    email: nullableString('Email address', 'anaya@email.com'),
    countryCode: nullableString('Mobile country code', '+91'),
    mobile: nullableString('Mobile number', '9876543210'),
    country: { type: 'string', examples: ['India'] },
    profile: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Profile name', examples: ['Anaya'] },
        avatar: nullableString('Chosen avatar id (from GET /api/app/avatars)', '675a1c2e9f1b2c3d4e5f6a7b'),
        avatarUrl: nullableString('Image of the chosen avatar (null for the built-in avatar-1 … avatar-6)', 'https://api.example.com/api/media/avatars/675a1c2e9f1b2c3d4e5f6a7b'),
        type: { type: 'string', examples: ['Personal'] },
        dateOfBirth: nullableString('YYYY-MM-DD', '1998-04-21'),
      },
    },
    profileSetupRequired: { type: 'boolean', description: 'true → show "Set up your profile"' },
    hasPassword: { type: 'boolean', description: 'false for Continue with Google accounts until a password is set (Forgot Password)' },
    googleLinked: { type: 'boolean', description: 'true once Continue with Google has been used' },
    createdAt: nullableString('ISO date-time'),
    lastLoginAt: nullableString('ISO date-time'),
  },
};

// The refresh token is not here: it is the HttpOnly `bhiyu_refresh_token` cookie (Set-Cookie).
const tokenProperties = {
  token: { type: 'string', description: 'Access token. Send as `Authorization: Bearer <token>`. Valid 7 days.' },
  tokenType: { type: 'string', examples: ['Bearer'] },
  expiresAt: { type: 'string', description: 'When the access token expires (ISO date-time)' },
};
const REFRESH_COOKIE_NOTE =
  '\n\nThe refresh token is **not** in the body: the response sets the HttpOnly cookie `bhiyu_refresh_token` (30 days, path `/api/app/auth`). Keep cookies for this server (Flutter: `dio_cookie_manager` + `PersistCookieJar`; Postman does it by itself).';

const envelope = (data, message = true) => ({
  type: 'object',
  properties: {
    success: { type: 'boolean', examples: [true] },
    ...(message ? { message: { type: 'string' } } : {}),
    data,
  },
});

const sessionResponse = envelope({
  type: 'object',
  properties: { ...tokenProperties, profileSetupRequired: { type: 'boolean' }, user: userSchema },
});

const userResponse = envelope(userSchema);
const messageResponse = { type: 'object', properties: { success: { type: 'boolean' }, message: { type: 'string' } } };

const passwordFields = {
  verificationToken: { type: 'string', minLength: 1, maxLength: 100, description: 'From Verify OTP' },
  password: {
    type: 'string',
    maxLength: 128,
    description: 'At least 8 characters with letters, numbers and symbols',
    examples: ['Bhiyu@123'],
  },
  confirmPassword: { type: 'string', maxLength: 128, description: 'Must match password', examples: ['Bhiyu@123'] },
};

const meta = request => ({ userAgent: request.headers['user-agent'] });

/** Optional on every sign-in, as in the reference backend: this device's FCM token for push. */
const deviceFields = {
  fcmToken: { type: 'string', maxLength: 4096, description: 'Optional: FirebaseMessaging.instance.getToken(), saved for push notifications' },
  platform: { type: 'string', maxLength: 20, description: 'Optional: android | ios | web' },
  deviceId: { type: 'string', maxLength: 200, description: "Optional: the app's install id" },
};

export function createUserAuthRoutes({
  userAuthService,
  guards,
  publicBaseUrl,
  pushService = null,
  isDatabaseAvailable = () => false,
  cookieSecure = false,
}) {
  return async function userAuthRoutes(fastify) {
    /**
     * Moves the refresh token from the session into the HttpOnly cookie; the body keeps the access
     * token only (token, tokenType, expiresAt).
     */
    function withRefreshCookie(reply, data) {
      const { refreshToken, refreshExpiresAt, ...rest } = data;
      if (refreshToken) {
        const maxAgeSeconds = (new Date(refreshExpiresAt).getTime() - Date.now()) / 1000;
        reply.header('set-cookie', userRefreshCookie(refreshToken, { maxAgeSeconds, secure: cookieSecure }));
      }
      return rest;
    }
    const clearRefreshCookie = reply => reply.header('set-cookie', userRefreshCookie(null, { maxAgeSeconds: 0, secure: cookieSecure }));
    const refreshCookieOf = request => readCookie(request.headers.cookie, USER_REFRESH_COOKIE);

    const pushReady = () => Boolean(pushService) && isDatabaseAvailable();

    /** Saves the FCM token sent with a sign-in. A bad token never fails the sign-in. */
    async function saveDevice(request, data) {
      const { fcmToken, platform, deviceId } = request.body || {};
      if (!String(fcmToken || '').trim() || !data?.user?.id || !pushReady()) return;
      try {
        await pushService.registerDevice(data.user.id, { fcmToken, platform, deviceId });
      } catch (error) {
        request.log.warn({ err: error }, 'FCM token from sign-in was not saved');
      }
    }

    const baseUrl = request => requestBaseUrl(request, publicBaseUrl);
    fastify.post(
      '/auth/send-otp',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Send OTP (Sign Up / Login / Forgot Password)',
          description: [
            '"Send Sign Up OTP" / "Send Login OTP". Send `countryCode` + `mobile` **or** `email`. `fullName` is required for signup.',
            '',
            'Call again to resend a new code (after 30 seconds, else `429 OTP_RESEND_TOO_SOON`). Code: 4 digits, valid 5 minutes.',
            '',
            'Errors: `404 ACCOUNT_NOT_FOUND` (login, not registered), `409 ACCOUNT_EXISTS` (signup, already registered).',
          ].join('\n'),
          body: {
            type: 'object',
            required: ['purpose'],
            properties: { purpose, fullName: { type: 'string', maxLength: 120, examples: ['Anaya Sharma'] }, ...contact },
            examples: [{ purpose: 'signup', fullName: 'Anaya Sharma', countryCode: '+91', mobile: '9876543210' }],
          },
          response: {
            200: envelope({
              type: 'object',
              properties: {
                destination: { type: 'string', examples: ['+91 9876543210'] },
                otpLength: { type: 'number', examples: [4] },
                expiresInSeconds: { type: 'number', examples: [300] },
                resendAfterSeconds: { type: 'number', examples: [30] },
                devOtp: { type: 'string', description: 'The code. Only outside production.', examples: ['4821'] },
              },
            }),
            ...errors(400, 404, 409, 429, 503),
          },
        },
      },
      async request => {
        const data = await userAuthService.sendOtp(request.body);
        return { success: true, message: `We've sent a 4-digit verification code to ${data.destination}.`, data };
      }
    );

    fastify.post(
      '/auth/verify-otp',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Verify OTP',
          description:
            '"Verify & Continue". Same mobile/email as Send OTP; the newest code sent to it is checked (`purpose` is optional). Returns `verificationToken` (valid 10 minutes) and `purpose` / `isNewUser`: `signup` → Create Password (register), `login` → Enter Password (login) or Reset Password. Verifying the same code again gives a new token.\n\nErrors: `400 OTP_INVALID` (`details.attemptsRemaining`), `400 OTP_EXPIRED`, `404 OTP_NOT_FOUND`, `429 OTP_TOO_MANY_ATTEMPTS`.',
          body: {
            type: 'object',
            required: ['otp'],
            properties: { purpose, otp: { type: 'string', minLength: 4, maxLength: 4, examples: ['4821'] }, ...contact },
            examples: [{ purpose: 'signup', countryCode: '+91', mobile: '9876543210', otp: '4821' }],
          },
          response: {
            200: envelope({
              type: 'object',
              properties: {
                verificationToken: { type: 'string' },
                expiresInSeconds: { type: 'number', examples: [600] },
                purpose: { type: 'string', enum: ['signup', 'login'], description: 'Which Send OTP this code came from' },
                isNewUser: { type: 'boolean', description: 'true → Create Password (register); false → Enter Password (login)' },
              },
            }),
            ...errors(400, 404, 429),
          },
        },
      },
      async request => {
        const data = await userAuthService.verifyOtp(request.body);
        return { success: true, message: 'Code verified.', data };
      }
    );

    fastify.post(
      '/auth/register',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Create Password (Sign Up)',
          description:
            '"Create Password" → Continue. Use the `verificationToken` from Verify OTP (purpose `signup`). Creates the account and returns tokens.\n\nErrors: `400 WEAK_PASSWORD`, `400 PASSWORD_MISMATCH`, `401 VERIFICATION_EXPIRED`, `409 ACCOUNT_EXISTS`.' + REFRESH_COOKIE_NOTE,
          body: { type: 'object', required: ['verificationToken', 'password', 'confirmPassword'], properties: { ...passwordFields, ...deviceFields } },
          response: { 201: sessionResponse, ...errors(400, 401, 409) },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.register(request.body, meta(request));
        await saveDevice(request, data);
        return reply.status(201).send({ success: true, message: 'Your account has been created.', data: withRefreshCookie(reply, data) });
      }
    );

    fastify.post(
      '/auth/login',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Enter Password (Login)',
          description:
            '"Enter Password" → Sign In. Use the `verificationToken` from Verify OTP (purpose `login`).\n\nErrors: `401 INVALID_PASSWORD` (`details.attemptsRemaining`), `429 TOO_MANY_PASSWORD_ATTEMPTS` (request a new OTP), `401 VERIFICATION_EXPIRED`.' + REFRESH_COOKIE_NOTE,
          body: {
            type: 'object',
            required: ['verificationToken', 'password'],
            properties: { verificationToken: passwordFields.verificationToken, password: passwordFields.password, ...deviceFields },
          },
          response: { 200: sessionResponse, ...errors(400, 401, 403, 404, 429) },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.login(request.body, meta(request));
        await saveDevice(request, data);
        return { success: true, message: 'Welcome back to Nexuno.', data: withRefreshCookie(reply, data) };
      }
    );

    fastify.post(
      '/auth/google',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Continue with Google (Sign In / Sign Up)',
          description: [
            'One API for Google sign in and sign up.',
            '',
            '**App flow**',
            '1. Sign in with Google in the app through **Firebase Authentication** (Google provider, Firebase project `bhiyu-58b03`).',
            '2. Get the Firebase **ID token**: `await FirebaseAuth.instance.currentUser!.getIdToken()` (Flutter) / `user.getIdToken(false)` (Android).',
            '3. Send it here as `idToken`. Do not send the Google access token or the Google ID token from GoogleSignIn directly.',
            '',
            'Returns the same `token` as Login (refresh token in the cookie). `isNewUser: true` means a new account was created; when `profileSetupRequired` is true, show "Set up your profile".',
            'If an account with the same email already exists (signed up with email OTP), it is linked to Google and signed in.',
            '',
            'Errors: `401 GOOGLE_TOKEN_INVALID`, `401 GOOGLE_TOKEN_EXPIRED` (get a fresh ID token), `400 GOOGLE_EMAIL_REQUIRED`, `403 ACCOUNT_SUSPENDED`, `409 GOOGLE_ACCOUNT_MISMATCH`, `503 GOOGLE_SIGN_IN_NOT_CONFIGURED`.',
          ].join('\n'),
          body: {
            type: 'object',
            required: ['idToken'],
            properties: {
              idToken: { type: 'string', minLength: 20, maxLength: 4096, description: 'Firebase ID token after Google sign-in' },
              ...deviceFields,
            },
          },
          response: {
            200: envelope({
              type: 'object',
              properties: {
                ...tokenProperties,
                isNewUser: { type: 'boolean', description: 'true when this call created the account' },
                profileSetupRequired: { type: 'boolean' },
                user: userSchema,
              },
            }),
            ...errors(400, 401, 403, 409, 503),
          },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.googleSignIn(request.body, meta(request));
        await saveDevice(request, data);
        return { success: true, message: data.isNewUser ? 'Welcome to Nexuno.' : 'Welcome back to Nexuno.', data: withRefreshCookie(reply, data) };
      }
    );

    fastify.post(
      '/auth/reset-password',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Reset Password (Forgot Password)',
          description:
            '"Forgot Password?". Use the `verificationToken` from Verify OTP with purpose `login`. Sets the new password, signs out other devices and returns new tokens.' + REFRESH_COOKIE_NOTE,
          body: { type: 'object', required: ['verificationToken', 'password', 'confirmPassword'], properties: { ...passwordFields, ...deviceFields } },
          response: { 200: sessionResponse, ...errors(400, 401, 403, 404) },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.resetPassword(request.body, meta(request));
        await saveDevice(request, data);
        return { success: true, message: 'Your password has been changed.', data: withRefreshCookie(reply, data) };
      }
    );

    fastify.post(
      '/auth/refresh-token',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Refresh Token',
          description:
            'Call when an API returns `401 TOKEN_EXPIRED`. No body and no Authorization header: the HttpOnly `bhiyu_refresh_token` cookie from login / sign up is sent automatically.\n\nReturns the new access token in `token` (use it as `Authorization: Bearer <token>`) and sets a new refresh cookie; the old refresh token stops working. `401 REFRESH_TOKEN_REQUIRED` (no cookie) / `401 REFRESH_TOKEN_INVALID` → log in again.',
          security: [{ refreshCookie: [] }],
          response: { 200: envelope({ type: 'object', properties: tokenProperties }), ...errors(401) },
        },
      },
      async (request, reply) => {
        // Cookie first; a Bearer refresh token still works for clients without a cookie store.
        const data = await userAuthService.refreshToken(refreshCookieOf(request) || readBearerToken(request));
        return { success: true, message: 'Token refreshed.', data: withRefreshCookie(reply, data) };
      }
    );

    fastify.post(
      '/auth/logout',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Logout',
          description:
            'Ends the session and clears the refresh cookie. Works with the access token (Bearer) or with just the refresh cookie (after the access token has expired). Always returns 200.\n\nSend this device\'s `fcmToken` (optional) so it stops getting push notifications for the account, as the reference backend\'s logout clears it.',
          security: [{ userToken: [] }, { refreshCookie: [] }],
          body: { type: ['object', 'null'], properties: { fcmToken: deviceFields.fcmToken } },
          response: { 200: messageResponse },
        },
      },
      async (request, reply) => {
        const fcmToken = String(request.body?.fcmToken || '').trim();
        if (fcmToken && pushReady()) await pushService.removeToken(fcmToken);
        await userAuthService.logout(readBearerToken(request));
        await userAuthService.logout(refreshCookieOf(request));
        clearRefreshCookie(reply);
        return { success: true, message: 'Signed out.' };
      }
    );

    fastify.post(
      '/auth/profile-setup',
      {
        preHandler: guards.requireUser,
        schema: {
          tags: PROFILE_TAG,
          summary: 'Set up your profile',
          description:
            '"Set up your profile" → Continue (after sign up, when `profileSetupRequired` is true). `avatar` is the `id` the user picked from GET /api/app/avatars.',
          security: [{ userToken: [] }],
          body: {
            type: 'object',
            required: ['avatar', 'fullName'],
            properties: {
              avatar: avatarField,
              fullName: { type: 'string', maxLength: 120, examples: ['Anaya'] },
              profileType: {
                type: ['string', 'null'],
                maxLength: 20,
                default: 'Personal',
                description: `${PROFILE_TYPES.join(' | ')} (any letter case; empty → Personal)`,
                examples: ['Personal'],
              },
            },
          },
          response: { 200: userResponse, ...errors(400, 401) },
        },
      },
      async request => {
        const data = await userAuthService.setupProfile(request.auth.user.id, request.body, { baseUrl: baseUrl(request) });
        return { success: true, message: 'Your profile is ready.', data };
      }
    );

    fastify.get(
      '/profile',
      {
        preHandler: guards.requireUser,
        schema: {
          tags: PROFILE_TAG,
          summary: 'Get Profile',
          description: 'Account ID, account details and profile — for the account details and Edit Profile screens.',
          security: [{ userToken: [] }],
          response: { 200: envelope(userSchema, false), ...errors(401) },
        },
      },
      async request => ({ success: true, data: await userAuthService.getProfile(request.auth.user.id) })
    );

    fastify.put(
      '/profile',
      {
        preHandler: guards.requireUser,
        schema: {
          tags: PROFILE_TAG,
          summary: 'Edit Profile',
          description:
            'One API for "Edit Profile" (Save Changes) and "Update Information". Send only the fields that changed.\n\nErrors: `409 EMAIL_TAKEN`, `409 MOBILE_TAKEN`.',
          security: [{ userToken: [] }],
          body: {
            type: 'object',
            properties: {
              fullName: { type: 'string', maxLength: 120, examples: ['Anaya Sharma'] },
              profileName: { type: 'string', maxLength: 120, examples: ['Anaya'] },
              avatar: avatarField,
              email: { ...contact.email, description: 'Email address' },
              countryCode: { type: 'string', maxLength: 5, examples: ['+91'] },
              mobile: { ...contact.mobile, description: 'Mobile number' },
              country: { type: 'string', enum: COUNTRIES },
              dateOfBirth: { type: 'string', maxLength: 10, description: 'YYYY-MM-DD', examples: ['1998-04-21'] },
            },
          },
          response: { 200: userResponse, ...errors(400, 401, 409) },
        },
      },
      async request => {
        const data = await userAuthService.editProfile(request.auth.user.id, request.body, { baseUrl: baseUrl(request) });
        return { success: true, message: 'Your profile has been saved.', data };
      }
    );
  };
}
