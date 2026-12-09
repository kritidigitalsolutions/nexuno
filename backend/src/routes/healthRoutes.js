import { getDatabaseStatus } from '../config/database.js';

/**
 * Registers service health check endpoint with customizable DB status reporter.
 */
export function createHealthRoutes(resolveDbStatus = getDatabaseStatus) {
  return async function healthRoutes(fastify) {
    fastify.get(
      '/health',
      {
        schema: {
          tags: ['Health'],
          summary: 'Health check',
          description: 'Service and database status.',
          response: {
            200: {
              type: 'object',
              properties: {
                status: { type: 'string' },
                service: { type: 'string' },
                database: { type: 'string' },
                timestamp: { type: 'string' },
              },
            },
          },
        },
      },
      async () => ({
        status: 'ok',
        service: 'bhiyu-backend',
        database: resolveDbStatus(),
        timestamp: new Date().toISOString(),
      })
    );
  };
}

export const healthRoutes = createHealthRoutes();
