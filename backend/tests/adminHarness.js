import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoActivityTracker } from '../src/services/activityService.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';

export const ADMIN = { email: 'admin@gmail.com', password: '123456' };

/** Starts one in-memory MongoDB for a test file. */
export function useDatabase(name) {
  let mongod;
  test.before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(name));
  });
  test.after(async () => {
    await mongoose.disconnect();
    await mongod?.stop();
  });
}

/** An empty database, the app on it, a signed-in admin, and helpers to call it. */
export async function startApp(t, { services = {}, config: extra = {} } = {}) {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true, paymentDevMode: true, ...extra };
  const authServices = createAuthServices({
    store: createMongoAuthStore(),
    config,
    otpSender: { send: async () => {} },
    activity: createMongoActivityTracker({ logger: { warn() {} } }),
  });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const contentServices = createContentServices({ config, authServices, mailer: null, ...services });
  const app = await buildApp({ config, authServices, contentServices, getDbStatus: () => 'connected' });
  t.after(() => app.close());

  const call = async (method, url, { payload, token } = {}) => {
    const response = await app.inject({ method, url: `/api${url}`, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: response.statusCode, body: response.json() };
  };
  const must = async (method, url, options) => {
    const response = await call(method, url, options);
    assert.ok(response.status < 300, `${method} ${url}: ${JSON.stringify(response.body)}`);
    return response.body.data;
  };
  const token = (await must('POST', '/admin/auth/login', { payload: ADMIN })).token;
  const signUp = async (contact, fullName) => {
    const sent = await must('POST', '/app/auth/send-otp', { payload: { purpose: 'signup', fullName, ...contact } });
    const { verificationToken } = await must('POST', '/app/auth/verify-otp', { payload: { ...contact, otp: sent.devOtp } });
    return must('POST', '/app/auth/register', { payload: { verificationToken } });
  };
  return {
    call,
    must,
    signUp,
    /** The same calls as the signed-in admin; `refused` returns the status and error code. */
    admin: (method, url, payload) => must(method, `/admin${url}`, { token, payload }),
    refused: async (method, url, payload) => {
      const { status, body } = await call(method, `/admin${url}`, { token, payload });
      return `${status} ${body.code}`;
    },
  };
}
