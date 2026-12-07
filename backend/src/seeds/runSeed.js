import { loadConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { seedAppSupportData } from './seed.js';

async function main() {
  const overwrite = process.argv.includes('--overwrite');
  const config = loadConfig();

  await connectDatabase(config.mongodbUri);
  try {
    const result = await seedAppSupportData({ overwrite });
    console.log('Seed complete:', result);
  } finally {
    await disconnectDatabase();
  }
}

main().catch(error => {
  console.error('Failed to seed app data:', error);
  process.exitCode = 1;
});
