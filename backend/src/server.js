import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from './config/database.js';
import { runOnce } from './models/AppConfig.js';
import { backfillWatchTime } from './models/WatchTime.js';
import { seedAppSupportData } from './seeds/seed.js';
import { seedCatalogData } from './seeds/catalogSeed.js';
import { createAppSupportService } from './services/appSupportService.js';
import { createLocalSupportStore } from './storage/localSupportStore.js';
import { buildApp } from './app.js';
import { createAuthServices } from './auth/index.js';
import { createMemoryAuthStore, createMongoAuthStore } from './storage/authStore.js';
import { createMongoActivityTracker } from './services/activityService.js';
import { createSmsGatewayHubSender, createSmtpEmailSender, missingSmsSettings } from './auth/providers.js';

function maskMongoUri(uri) {
  return String(uri).replace(/\/\/([^:@]+):([^@]+)@/, '//$1:***@');
}

function isMongoUnavailableError(error) {
  return (
    error?.name === 'MongooseServerSelectionError' ||
    String(error?.message).includes('ECONNREFUSED')
  );
}

async function startServer() {
  const config = loadConfig();
  let storageMode = 'mongodb';
  let seedTargets;
  let appSupportService;
  let authStore;

  try {
    await connectDatabase(config.mongodbUri);
  } catch (error) {
    if (!config.localFallback || !isMongoUnavailableError(error)) {
      if (isMongoUnavailableError(error)) {
        console.error(`\nCould not connect to MongoDB at ${maskMongoUri(config.mongodbUri)}.`);
        console.error('Make sure MongoDB is running locally (port 27017) OR set MONGODB_URI in backend/.env.\n');
      }
      throw error;
    }

    await disconnectDatabase();
    const localStore = createLocalSupportStore(config.localDataPath);
    storageMode = 'local-file';
    seedTargets = localStore;
    appSupportService = createAppSupportService(localStore);
    authStore = createMemoryAuthStore({ filePath: config.authDataPath });
    console.warn(
      `MongoDB unavailable at ${maskMongoUri(config.mongodbUri)} — using local file store (${localStore.filePath}) for development.`
    );
  }

  if (storageMode === 'mongodb') {
    // Once per database: default records deleted in the Studio Panel must not come back on a restart.
    if (config.autoSeed) {
      const seeded = await runOnce('defaultRecords', async () => ({ ...(await seedAppSupportData()), ...(await seedCatalogData()) }));
      if (seeded) console.log('Added the default records that were missing:', seeded);
    }
    const hours = await runOnce('watchTime', backfillWatchTime);
    if (hours) console.log(`Analytics: counted the watch time saved so far (${hours} entries).`);
  } else if (config.autoSeed) {
    await seedAppSupportData(seedTargets);
  }

  const authServices = createAuthServices({
    store: authStore ?? createMongoAuthStore(),
    config,
    // Login logs and last-active tracking need MongoDB.
    activity: storageMode === 'mongodb' ? createMongoActivityTracker() : undefined,
  });
  const bootstrap = await authServices.admin.ensureBootstrapAdmin(config.bootstrapAdmin);
  if (bootstrap.created) {
    console.log(`Created the first Studio admin (${bootstrap.email}). Change its password from Profile → Admin sign-in.`);
  } else if (!config.bootstrapAdmin.email && config.nodeEnv === 'production') {
    console.warn('No ADMIN_EMAIL/ADMIN_PASSWORD set; skipped creating a first Studio admin.');
  }

  if (config.email.user && config.email.pass) {
    createSmtpEmailSender(config.email)
      .verify()
      .then(() => console.log(`Email OTP: SMTP ready (${config.email.host}, sending as ${config.email.user}).`))
      .catch(error => console.warn(`Email OTP: SMTP login failed (${error.code || error.message}). Check EMAIL_USER / EMAIL_PASS.`));
  } else {
    console.warn('Email OTP: EMAIL_USER / EMAIL_PASS not set; email codes are only printed in the server log.');
  }

  const missingSms = missingSmsSettings(config.sms);
  if (missingSms.length === 0) {
    createSmsGatewayHubSender(config.sms)
      .verify()
      .then(balance => console.log(`Mobile OTP: SMSGatewayHub ready (sender ${config.sms.senderId}, balance ${balance}).`))
      .catch(error => console.warn(`Mobile OTP: SMSGatewayHub check failed (${error.message}). Check the SMS_GH_* settings.`));
  } else {
    console.warn(`Mobile OTP: no SMS is sent; missing ${missingSms.join(', ')}.`);
  }

  const app = await buildApp({
    config,
    appSupportService,
    authServices,
    getDbStatus: () => (storageMode === 'local-file' ? 'local-file' : getDatabaseStatus()),
    logger: config.nodeEnv !== 'test',
  });

  const shutdown = async signal => {
    app.log.info(`Received ${signal}, shutting down server...`);
    await app.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  const address = await app.listen({ port: config.port, host: config.host });
  app.log.info(`Nexuno backend listening on ${address}`);
}

startServer().catch(async error => {
  if (!isMongoUnavailableError(error)) {
    console.error('Failed to start Nexuno backend:', error);
  }
  await disconnectDatabase();
  process.exit(1);
});
