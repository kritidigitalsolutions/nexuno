import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { AppError } from './errors/AppError.js';
import { createAppSupportService } from './services/appSupportService.js';
import { createHealthRoutes } from './routes/healthRoutes.js';
import { createAppSupportRoutes } from './routes/appSupportRoutes.js';

/**
 * Builds and configures the Fastify application instance.
 */
export async function buildApp({
  config = {},
  appSupportService = createAppSupportService(),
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
    methods: ['GET', 'POST', 'HEAD', 'OPTIONS'],
  });

  fastify.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        success: false,
        message: error.message,
        code: error.code,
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

  return fastify;
}
