import { adminSessionCookie, readAdminToken } from '../auth/httpAuth.js';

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
          body: {
            type: 'object',
            required: ['email', 'password'],
            properties: {
              email: { type: 'string', minLength: 3, maxLength: 254 },
              password: { type: 'string', minLength: 1, maxLength: 256 },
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
        return { success: true, message: 'Signed in to Bhiyu Studio.', data };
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
          response: {
            200: { type: 'object', properties: { success: { type: 'boolean' }, data: adminSchema } },
          },
        },
      },
      async request => ({ success: true, data: request.auth.admin })
    );

    /**
     * POST /api/admin/auth/logout — always succeeds and clears the cookie.
     */
    fastify.post('/logout', { schema: { response: { 200: messageSchema } } }, async (request, reply) => {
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
          body: {
            type: 'object',
            required: ['currentPassword'],
            properties: {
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
