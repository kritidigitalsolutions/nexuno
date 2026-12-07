import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Parses comma-separated CORS origins from env configuration.
 * Returns `true` when wildcard `*` is configured so Fastify allows all origins in local dev.
 */
function parseCorsOrigin(rawOrigin) {
  const value = (rawOrigin || '').trim();
  if (!value || value === '*') return true;
  const origins = value
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : true;
}

/**
 * Loads normalized runtime configuration from environment variables with optional overrides.
 */
export function loadConfig(overrides = {}) {
  const portValue = overrides.port ?? process.env.PORT ?? 8080;
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid PORT value: "${portValue}". Expected an integer between 0 and 65535.`);
  }

  const envMongoUri = (process.env.MONGODB_URI || '').trim();

  return {
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development',
    port,
    host: overrides.host ?? process.env.HOST ?? '0.0.0.0',
    mongodbUri: overrides.mongodbUri ?? (envMongoUri || 'mongodb://127.0.0.1:27017/bhiyu_universum'),
    corsOrigin: overrides.corsOrigin ?? parseCorsOrigin(process.env.CORS_ORIGIN),
    autoSeed: overrides.autoSeed ?? (process.env.AUTO_SEED ?? 'true').toLowerCase() !== 'false',
    localFallback:
      overrides.localFallback ??
      (process.env.LOCAL_DB_FALLBACK ?? (process.env.NODE_ENV === 'production' ? 'false' : 'true')).toLowerCase() !==
        'false',
    localDataPath: overrides.localDataPath ?? path.resolve(__dirname, '../../.data/app-support.json'),
  };
}
