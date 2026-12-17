import dns from 'node:dns';
import mongoose from 'mongoose';

const CONNECTION_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const PUBLIC_DNS_SERVERS = ['8.8.8.8', '1.1.1.1'];

function isSrvDnsError(error) {
  const message = String(error?.message || '');
  return message.includes('querySrv') || message.includes('queryTxt');
}

/**
 * Connects Mongoose to MongoDB using the provided connection string.
 */
export async function connectDatabase(mongodbUri) {
  mongoose.set('strictQuery', true);
  const isSrv = String(mongodbUri || '').startsWith('mongodb+srv://');
  const options = {
    serverSelectionTimeoutMS: isSrv ? 10000 : 2000,
  };

  try {
    await mongoose.connect(mongodbUri, options);
  } catch (error) {
    // On Windows, Node's c-ares resolver can default to 127.0.0.1 and reject SRV lookups for Atlas.
    if (!isSrv || !isSrvDnsError(error)) throw error;
    dns.setServers(PUBLIC_DNS_SERVERS);
    await mongoose.connect(mongodbUri, options);
  }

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
