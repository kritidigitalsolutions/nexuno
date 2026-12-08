import { PROFILE_AVATARS, PROFILE_TYPES } from '../models/AppUser.js';

const profileSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    avatar: { type: 'string' },
    type: { type: 'string' },
    isPrimary: { type: 'boolean' },
    createdAt: { type: ['string', 'null'] },
  },
};

const userSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    accountId: { type: 'string' },
    fullName: { type: 'string' },
    email: { type: ['string', 'null'] },
    countryCode: { type: ['string', 'null'] },
    mobile: { type: ['string', 'null'] },
    country: { type: 'string' },
    emailVerified: { type: 'boolean' },
    mobileVerified: { type: 'boolean' },
    authProviders: { type: 'array', items: { type: 'string' } },
    status: { type: 'string' },
    profileSetupRequired: { type: 'boolean' },
    profiles: { type: 'array', items: profileSchema },
    createdAt: { type: ['string', 'null'] },
    lastLoginAt: { type: ['string', 'null'] },
  },
};

const otpResponseSchema = {
  type: 'object',
  properties: {
    success: { type: 'boolean' },
    message: { type: 'string' },
    data: {
      type: 'object',
      properties: {
        requestId: { type: 'string' },
        channel: { type: 'string' },
        purpose: { type: 'string' },
        destination: { type: 'string' },
        otpLength: { type: 'number' },
        expiresInSeconds: { type: 'number' },
        resendAfterSeconds: { type: 'number' },
        resendsRemaining: { type: 'number' },
        devOtp: { type: 'string' },
      },
    },
  },
};

const sessionResponseSchema = {
  type: 'object',
  properties: {
    success: { type: 'boolean' },
    message: { type: 'string' },
    data: {
      type: 'object',
      properties: {
        token: { type: 'string' },
        tokenType: { type: 'string' },
        expiresAt: { type: 'string' },
        isNewUser: { type: 'boolean' },
        profileSetupRequired: { type: 'boolean' },
        user: userSchema,
      },
    },
  },
};

const userResponseSchema = {
  type: 'object',
  properties: { success: { type: 'boolean' }, message: { type: 'string' }, data: userSchema },
};

const userAgent = request => ({ userAgent: request.headers['user-agent'] });

/**
 * Registers consumer-app auth endpoints under /api/app/auth, following the app screens:
 * Welcome (Login / Sign Up) → Continue with Mobile / Email / Google → Verify your account →
 * Set up your profile. Authenticated calls use `Authorization: Bearer <token>`.
 */
export function createUserAuthRoutes({ userAuthService, guards }) {
  return async function userAuthRoutes(fastify) {
    /**
     * POST /api/app/auth/otp/send
     */
    fastify.post(
      '/otp/send',
      {
        schema: {
          body: {
            type: 'object',
            required: ['channel', 'purpose'],
            properties: {
              channel: { type: 'string', enum: ['mobile', 'email'] },
              purpose: { type: 'string', enum: ['login', 'signup'] },
              countryCode: { type: 'string', maxLength: 5, default: '+91' },
              mobile: { type: 'string', maxLength: 20 },
              email: { type: 'string', maxLength: 254 },
              fullName: { type: 'string', maxLength: 120 },
            },
          },
          response: { 200: otpResponseSchema },
        },
      },
      async request => {
        const data = await userAuthService.sendOtp(request.body);
        return { success: true, message: `We've sent a ${data.otpLength}-digit verification code to ${data.destination}.`, data };
      }
    );

    /**
     * POST /api/app/auth/otp/resend
     */
    fastify.post(
      '/otp/resend',
      {
        schema: {
          body: {
            type: 'object',
            required: ['requestId'],
            properties: { requestId: { type: 'string', minLength: 1, maxLength: 64 } },
          },
          response: { 200: otpResponseSchema },
        },
      },
      async request => {
        const data = await userAuthService.resendOtp(request.body);
        return { success: true, message: `A new code was sent to ${data.destination}.`, data };
      }
    );

    /**
     * POST /api/app/auth/otp/verify
     */
    fastify.post(
      '/otp/verify',
      {
        schema: {
          body: {
            type: 'object',
            required: ['requestId', 'otp'],
            properties: {
              requestId: { type: 'string', minLength: 1, maxLength: 64 },
              otp: { type: 'string', minLength: 4, maxLength: 4 },
            },
          },
          response: { 200: sessionResponseSchema, 201: sessionResponseSchema },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.verifyOtp(request.body, userAgent(request));
        return reply.status(data.isNewUser ? 201 : 200).send({
          success: true,
          message: data.isNewUser ? 'Your account has been created.' : 'Welcome back to Bhiyu.',
          data,
        });
      }
    );

    /**
     * POST /api/app/auth/google
     */
    fastify.post(
      '/google',
      {
        schema: {
          body: {
            type: 'object',
            required: ['idToken'],
            properties: { idToken: { type: 'string', minLength: 10, maxLength: 4096 } },
          },
          response: { 200: sessionResponseSchema, 201: sessionResponseSchema },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.signInWithGoogle(request.body, userAgent(request));
        return reply.status(data.isNewUser ? 201 : 200).send({
          success: true,
          message: data.isNewUser ? 'Your account has been created.' : 'Welcome back to Bhiyu.',
          data,
        });
      }
    );

    /**
     * GET /api/app/auth/profile-options — avatars and profile types for "Set up your profile".
     */
    fastify.get(
      '/profile-options',
      {
        schema: {
          response: {
            200: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                data: {
                  type: 'object',
                  properties: {
                    avatars: {
                      type: 'array',
                      items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' } } },
                    },
                    profileTypes: { type: 'array', items: { type: 'string' } },
                    defaultProfileType: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
      async () => ({ success: true, data: userAuthService.getProfileOptions() })
    );

    /**
     * POST /api/app/auth/profile-setup
     */
    fastify.post(
      '/profile-setup',
      {
        preHandler: guards.requireUser,
        schema: {
          body: {
            type: 'object',
            required: ['avatar', 'name'],
            properties: {
              avatar: { type: 'string', enum: PROFILE_AVATARS.map(item => item.id) },
              name: { type: 'string', minLength: 1, maxLength: 120 },
              profileType: { type: 'string', enum: PROFILE_TYPES, default: PROFILE_TYPES[0] },
            },
          },
          response: { 201: userResponseSchema },
        },
      },
      async (request, reply) => {
        const data = await userAuthService.setupProfile(request.auth.user.id, request.body);
        return reply.status(201).send({ success: true, message: 'Your profile is ready.', data });
      }
    );

    /**
     * GET /api/app/auth/me
     */
    fastify.get(
      '/me',
      { preHandler: guards.requireUser, schema: { response: { 200: userResponseSchema } } },
      async request => ({ success: true, data: request.auth.user })
    );

    /**
     * POST /api/app/auth/logout
     */
    fastify.post(
      '/logout',
      {
        preHandler: guards.requireUser,
        schema: {
          response: {
            200: { type: 'object', properties: { success: { type: 'boolean' }, message: { type: 'string' } } },
          },
        },
      },
      async request => {
        await userAuthService.logout(request.auth.token);
        return { success: true, message: 'Signed out.' };
      }
    );
  };
}
