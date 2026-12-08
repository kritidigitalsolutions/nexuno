import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { AppError } from './errors/AppError.js';
import { createAppSupportService } from './services/appSupportService.js';
import { createHealthRoutes } from './routes/healthRoutes.js';
import { createAppSupportRoutes } from './routes/appSupportRoutes.js';
import { createAuthServices } from './auth/index.js';
import { createAuthGuards } from './auth/httpAuth.js';
import { createAdminAuthRoutes } from './routes/adminAuthRoutes.js';
import { createUserAuthRoutes } from './routes/userAuthRoutes.js';

/**
 * Builds and configures the Fastify application instance.
 */
export async function buildApp({
  config = {},
  appSupportService = createAppSupportService(),
  authServices = createAuthServices({ config }),
  getDbStatus,
  logger = false,
} = {}) {
  const fastify = Fastify({
    logger,
    ajv: {
      customOptions: {
        coerceTypes: true,
        removeAdditional: 'all',
      },
    },
  });

  await fastify.register(helmet, {
    contentSecurityPolicy: false,
  });

  await fastify.register(cors, {
    origin: config.corsOrigin ?? true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'HEAD', 'OPTIONS'],
  });

  fastify.decorateRequest('auth', null);

  fastify.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      if (error.details?.retryAfterSeconds) reply.header('retry-after', String(error.details.retryAfterSeconds));
      return reply.status(error.statusCode).send({
        success: false,
        message: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      });
    }

    if (error.validation) {
      return reply.status(400).send({
        success: false,
        message: error.message,
        code: 'VALIDATION_ERROR',
      });
    }

    request.log.error(error);
    return reply.status(error.statusCode || 500).send({
      success: false,
      message: 'An unexpected server error occurred.',
      code: 'INTERNAL_ERROR',
    });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      success: false,
      message: `Route ${request.method} ${request.url} was not found.`,
      code: 'ROUTE_NOT_FOUND',
    });
  });

  await fastify.register(createHealthRoutes(getDbStatus), { prefix: '/api' });
  await fastify.register(createAppSupportRoutes(appSupportService), { prefix: '/api/app' });

  const guards = createAuthGuards({
    adminAuthService: authServices.admin,
    userAuthService: authServices.user,
  });
  await fastify.register(
    createAdminAuthRoutes({
      adminAuthService: authServices.admin,
      guards,
      cookieSecure: config.cookieSecure ?? config.nodeEnv === 'production',
    }),
    { prefix: '/api/admin/auth' }
  );
  await fastify.register(createUserAuthRoutes({ userAuthService: authServices.user, guards }), {
    prefix: '/api/app/auth',
  });

  return fastify;
}
