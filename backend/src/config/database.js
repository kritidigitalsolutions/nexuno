import mongoose from 'mongoose';

const CONNECTION_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Connects Mongoose to MongoDB using the provided connection string.
 */
export async function connectDatabase(mongodbUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(mongodbUri, {
    serverSelectionTimeoutMS: 2000,
  });
  return mongoose.connection;
}

/**
 * Gracefully closes the active Mongoose connection.
 */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

/**
 * Returns a human-readable connection state for health checks.
 */
export function getDatabaseStatus() {
  return CONNECTION_STATES[mongoose.connection.readyState] || 'unknown';
}
