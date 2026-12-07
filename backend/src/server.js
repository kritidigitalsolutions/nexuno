import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from './config/database.js';
import { seedAppSupportData } from './seeds/seed.js';
import { createAppSupportService } from './services/appSupportService.js';
import { createLocalSupportStore } from './storage/localSupportStore.js';
import { buildApp } from './app.js';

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
    console.warn(
      `MongoDB unavailable at ${maskMongoUri(config.mongodbUri)} — using local file store (${localStore.filePath}) for development.`
    );
  }

  if (config.autoSeed) {
    const seedResult = await seedAppSupportData(seedTargets);
    if (seedResult.termsSeeded || seedResult.faqsCreated > 0) {
      console.log('Seeded initial app data:', seedResult);
    }
  }

  const app = await buildApp({
    config,
    appSupportService,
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
  app.log.info(`Bhiyu backend listening on ${address}`);
}

startServer().catch(async error => {
  if (!isMongoUnavailableError(error)) {
    console.error('Failed to start Bhiyu backend:', error);
  }
  await disconnectDatabase();
  process.exit(1);
});
