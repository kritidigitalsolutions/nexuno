import { adminSessionCookie, readAdminToken } from '../auth/httpAuth.js';
import { errors } from '../docs/apiDocs.js';

const TAGS = ['Admin Auth'];

const adminSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    email: { type: 'string' },
    role: { type: 'string' },
    status: { type: 'string' },
    lastLoginAt: { type: ['string', 'null'] },
    createdAt: { type: ['string', 'null'] },
  },
};

const messageSchema = {
  type: 'object',
  properties: { success: { type: 'boolean' }, message: { type: 'string' } },
};

/**
 * Registers Studio Panel admin auth endpoints under /api/admin/auth.
 * Sign-in returns a Bearer token and also sets an HttpOnly session cookie for the admin web app.
 */
export function createAdminAuthRoutes({ adminAuthService, guards, cookieSecure = false }) {
  const maxAgeSeconds = adminAuthService.sessionTtlMs / 1000;

  return async function adminAuthRoutes(fastify) {
    /**
     * POST /api/admin/auth/login
     */
    fastify.post(
      '/login',
      {
        schema: {
          tags: TAGS,
          summary: 'Admin Login',
          description:
            'Studio Panel sign in. Returns a Bearer token and sets the HttpOnly `bhiyu_admin_session` cookie (8 hours). 5 wrong passwords lock the account for 15 minutes (`429 ADMIN_LOCKED`).',
          body: {
            type: 'object',
            required: ['email', 'password'],
            properties: {
              email: { type: 'string', minLength: 3, maxLength: 254 },
              password: { type: 'string', minLength: 1, maxLength: 256 },
            },
          },
          response: {
            ...errors(400, 401, 403, 429),
            200: {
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
                    admin: adminSchema,
                  },
                },
              },
            },
          },
        },
      },
      async (request, reply) => {
        const data = await adminAuthService.login(request.body, { userAgent: request.headers['user-agent'] });
        reply.header('set-cookie', adminSessionCookie(data.token, { maxAgeSeconds, secure: cookieSecure }));
        return { success: true, message: 'Signed in to Nexuno Studio.', data };
      }
    );

    /**
     * GET /api/admin/auth/me
     */
    fastify.get(
      '/me',
      {
        preHandler: guards.requireAdmin,
        schema: {
          tags: TAGS,
          summary: 'Get Admin',
          description: 'The signed-in admin.',
          security: [{ adminToken: [] }],
          response: {
            200: { type: 'object', properties: { success: { type: 'boolean' }, data: adminSchema } },
            ...errors(401),
          },
        },
      },
      async request => ({ success: true, data: request.auth.admin })
    );

    /**
     * POST /api/admin/auth/logout — always succeeds and clears the cookie.
     */
    const logoutSchema = {
      tags: TAGS,
      summary: 'Admin Logout',
      description: 'Ends the admin session and clears the cookie. Always returns 200.',
      security: [{ adminToken: [] }],
      response: { 200: messageSchema },
    };
    fastify.post('/logout', { schema: logoutSchema }, async (request, reply) => {
      await adminAuthService.logout(readAdminToken(request));
      reply.header('set-cookie', adminSessionCookie(null, { maxAgeSeconds: 0, secure: cookieSecure }));
      return { success: true, message: 'Signed out.' };
    });

    /**
     * PUT /api/admin/auth/credentials — Profile → Admin sign-in (email / password change).
     */
    fastify.put(
      '/credentials',
      {
        preHandler: guards.requireAdmin,
        schema: {
          tags: TAGS,
          summary: 'Change Admin Email / Password',
          description:
            'Profile → Admin sign-in. Leave `newPassword` empty to keep the password (min 8 characters). A password change signs out other sessions.',
          security: [{ adminToken: [] }],
          body: {
            type: 'object',
            required: ['currentPassword'],
            properties: {
              name: { type: 'string', maxLength: 120, description: 'Shown in the panel; optional' },
              email: { type: 'string', minLength: 3, maxLength: 254 },
              currentPassword: { type: 'string', minLength: 1, maxLength: 256 },
              newPassword: { type: 'string', maxLength: 256 },
              confirmPassword: { type: 'string', maxLength: 256 },
            },
          },
          response: {
            200: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                data: {
                  type: 'object',
                  properties: { admin: adminSchema, passwordChanged: { type: 'boolean' } },
                },
              },
            },
            ...errors(400, 401, 409),
          },
        },
      },
      async request => {
        const data = await adminAuthService.updateCredentials(
          request.auth.admin.id,
          request.body,
          request.auth.token
        );
        return {
          success: true,
          message: data.passwordChanged
            ? 'Admin sign-in details saved. Other sessions were signed out.'
            : 'Admin sign-in details saved.',
          data,
        };
      }
    );
  };
}
