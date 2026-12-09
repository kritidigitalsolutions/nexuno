import { readBearerToken } from '../auth/httpAuth.js';
import { errors } from '../docs/apiDocs.js';
import { COUNTRIES, PROFILE_AVATARS, PROFILE_TYPES } from '../models/AppUser.js';

/*
 * App user endpoints under /api/app, following the app screens.
 *
 * Sign Up: POST /auth/send-otp → POST /auth/verify-otp → POST /auth/register (Create Password)
 *          → POST /auth/profile-setup (Set up your profile)
 * Login:   POST /auth/send-otp → POST /auth/verify-otp → POST /auth/login (Enter Password)
 *          or POST /auth/reset-password (Forgot Password)
 * Profile: GET /profile, PUT /profile (Edit Profile + Update Information in one API)
 * Tokens:  POST /auth/refresh-token, POST /auth/logout
 *
 * Signed-in calls use `Authorization: Bearer <token>`. When it expires (401 TOKEN_EXPIRED), call
 * refresh-token with `Authorization: Bearer <refreshToken>` to get a new pair.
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
        avatar: nullableString(`One of ${PROFILE_AVATARS.join(', ')}`, 'avatar-3'),
        type: { type: 'string', examples: ['Personal'] },
        dateOfBirth: nullableString('YYYY-MM-DD', '1998-04-21'),
      },
    },
    profileSetupRequired: { type: 'boolean', description: 'true → show "Set up your profile"' },
    createdAt: nullableString('ISO date-time'),
    lastLoginAt: nullableString('ISO date-time'),
  },
};

const tokenProperties = {
  token: { type: 'string', description: 'Access token. Send as `Authorization: Bearer <token>`. Valid 1 hour.' },
  tokenType: { type: 'string', examples: ['Bearer'] },
  expiresAt: { type: 'string', description: 'When the access token expires (ISO date-time)' },
  refreshToken: { type: 'string', description: 'Refresh token for POST /api/app/auth/refresh-token. Valid 30 days.' },
  refreshExpiresAt: { type: 'string', description: 'When the refresh token expires (ISO date-time)' },
};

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

export function createUserAuthRoutes({ userAuthService, guards }) {
  return async function userAuthRoutes(fastify) {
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
            '"Verify & Continue". Same `purpose` and mobile/email as Send OTP. Returns `verificationToken` (valid 10 minutes) for Create Password, Enter Password or Reset Password.\n\nErrors: `400 OTP_INVALID` (`details.attemptsRemaining`), `400 OTP_EXPIRED`, `404 OTP_NOT_FOUND`, `429 OTP_TOO_MANY_ATTEMPTS`.',
          body: {
            type: 'object',
            required: ['purpose', 'otp'],
            properties: { purpose, otp: { type: 'string', minLength: 4, maxLength: 4, examples: ['4821'] }, ...contact },
            examples: [{ purpose: 'signup', countryCode: '+91', mobile: '9876543210', otp: '4821' }],
          },
          response: {
            200: envelope({
              type: 'object',
              properties: {
                verificationToken: { type: 'string' },
                expiresInSeconds: { type: 'number', examples: [600] },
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
            '"Create Password" → Continue. Use the `verificationToken` from Verify OTP (purpose `signup`). Creates the account and returns tokens.\n\nErrors: `400 WEAK_PASSWORD`, `400 PASSWORD_MISMATCH`, `401 VERIFICATION_EXPIRED`, `409 ACCOUNT_EXISTS`.',
          body: { type: 'object', required: ['verificationToken', 'password', 'confirmPassword'], properties: passwordFields },
          response: { 201: sessionResponse, ...errors(400, 401, 409) },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.register(request.body, meta(request));
        return reply.status(201).send({ success: true, message: 'Your account has been created.', data });
      }
    );

    fastify.post(
      '/auth/login',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Enter Password (Login)',
          description:
            '"Enter Password" → Sign In. Use the `verificationToken` from Verify OTP (purpose `login`).\n\nErrors: `401 INVALID_PASSWORD` (`details.attemptsRemaining`), `429 TOO_MANY_PASSWORD_ATTEMPTS` (request a new OTP), `401 VERIFICATION_EXPIRED`.',
          body: {
            type: 'object',
            required: ['verificationToken', 'password'],
            properties: { verificationToken: passwordFields.verificationToken, password: passwordFields.password },
          },
          response: { 200: sessionResponse, ...errors(400, 401, 403, 404, 429) },
        },
      },
      async request => {
        const data = await userAuthService.login(request.body, meta(request));
        return { success: true, message: 'Welcome back to Bhiyu.', data };
      }
    );

    fastify.post(
      '/auth/reset-password',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Reset Password (Forgot Password)',
          description:
            '"Forgot Password?". Use the `verificationToken` from Verify OTP with purpose `login`. Sets the new password, signs out other devices and returns new tokens.',
          body: { type: 'object', required: ['verificationToken', 'password', 'confirmPassword'], properties: passwordFields },
          response: { 200: sessionResponse, ...errors(400, 401, 403, 404) },
        },
      },
      async request => {
        const data = await userAuthService.resetPassword(request.body, meta(request));
        return { success: true, message: 'Your password has been changed.', data };
      }
    );

    fastify.post(
      '/auth/refresh-token',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Refresh Token',
          description:
            'Send the **refresh token** as `Authorization: Bearer <refreshToken>` (no body). Call when an API returns `401 TOKEN_EXPIRED`.\n\nReturns a new `token` and a new `refreshToken` — save both; the old refresh token stops working (`401 REFRESH_TOKEN_INVALID` → log in again).',
          security: [{ refreshToken: [] }],
          response: { 200: envelope({ type: 'object', properties: tokenProperties }), ...errors(401) },
        },
      },
      async request => {
        const data = await userAuthService.refreshToken(readBearerToken(request));
        return { success: true, message: 'Token refreshed.', data };
      }
    );

    fastify.post(
      '/auth/logout',
      {
        schema: {
          tags: AUTH_TAG,
          summary: 'Logout',
          description:
            'Ends the session. Bearer can be the access token or the refresh token (works after the access token has expired). Always returns 200.',
          security: [{ userToken: [] }, { refreshToken: [] }],
          response: { 200: messageResponse },
        },
      },
      async request => {
        await userAuthService.logout(readBearerToken(request));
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
          description: '"Set up your profile" → Continue (after sign up, when `profileSetupRequired` is true).',
          security: [{ userToken: [] }],
          body: {
            type: 'object',
            required: ['avatar', 'fullName'],
            properties: {
              avatar: { type: 'string', enum: PROFILE_AVATARS },
              fullName: { type: 'string', maxLength: 120, examples: ['Anaya'] },
              profileType: { type: 'string', enum: PROFILE_TYPES, default: 'Personal' },
            },
          },
          response: { 200: userResponse, ...errors(400, 401) },
        },
      },
      async request => {
        const data = await userAuthService.setupProfile(request.auth.user.id, request.body);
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
              avatar: { type: 'string', enum: PROFILE_AVATARS },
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
        const data = await userAuthService.editProfile(request.auth.user.id, request.body);
        return { success: true, message: 'Your profile has been saved.', data };
      }
    );
  };
}
