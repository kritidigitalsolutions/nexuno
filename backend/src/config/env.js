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

function hoursToMs(value, fallbackHours) {
  const hours = Number(value);
  return (Number.isFinite(hours) && hours > 0 ? hours : fallbackHours) * 60 * 60 * 1000;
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
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  return {
    nodeEnv,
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
    authDataPath: overrides.authDataPath ?? path.resolve(__dirname, '../../.data/auth.json'),

    // Auth
    adminSessionTtlMs: hoursToMs(overrides.adminSessionHours ?? process.env.ADMIN_SESSION_HOURS, 8),
    userSessionTtlMs: hoursToMs(overrides.userSessionHours ?? process.env.USER_SESSION_HOURS, 24 * 30),
    cookieSecure: overrides.cookieSecure ?? isProduction,
    googleClientIds: (overrides.googleClientIds ?? process.env.GOOGLE_CLIENT_IDS ?? '')
      .toString()
      .split(',')
      .map(id => id.trim())
      .filter(Boolean),
    // Return the OTP in API responses (never in production) so the flow can be tested without SMS/email.
    exposeDevOtp: !isProduction && (overrides.exposeDevOtp ?? (process.env.OTP_DEV_MODE ?? 'true').toLowerCase() !== 'false'),
    // First Studio admin, created only when no admin exists. Outside production it falls back to the
    // same local demo login the Studio Panel uses; production requires ADMIN_EMAIL and ADMIN_PASSWORD.
    bootstrapAdmin: {
      email: overrides.adminEmail ?? (process.env.ADMIN_EMAIL || (isProduction ? '' : 'admin@gmail.com')),
      password: overrides.adminPassword ?? (process.env.ADMIN_PASSWORD || (isProduction ? '' : '123456')),
      name: process.env.ADMIN_NAME || 'Bhiyu Studio',
    },
  };
}
