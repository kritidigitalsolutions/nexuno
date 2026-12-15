import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { DeviceToken } from '../src/models/DeviceToken.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';
import { seedCatalogData } from '../src/seeds/catalogSeed.js';
import { seedAppSupportData } from '../src/seeds/seed.js';

const collectionPath = new URL('../../doc/bhiyu-app-api.postman.json', import.meta.url);
// What a tester would pick in Postman's Body → binary for each upload type.
const SAMPLE_FILES = {
  image: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(56, 7)]),
  video: Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(500, 9)]),
  subtitle: Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nNamaste\n'),
};
// Needs a Firebase ID token from a real Google sign-in on a device (covered in google.test.js).
const SKIP = new Set(['Continue with Google']);

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_app_collection_test'));
});
test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

/** Runs a request's Postman test script with the parts of `pm` the collection uses. */
function runScript(entry, response, values) {
  const script = entry.event?.find(event => event.listen === 'test')?.script.exec.join('\n');
  if (!script) return;
  const body = (response.headers['content-type'] || '').includes('json') ? response.json() : null;
  const pm = {
    test: (_name, fn) => fn(),
    response: {
      code: response.statusCode,
      json: () => body,
      to: { have: { status: code => assert.equal(response.statusCode, code, `${entry.name}: expected ${code}, got ${response.statusCode}: ${response.body}`) } },
    },
    collectionVariables: { set: (key, value) => { values[key] = value; }, get: key => values[key] },
    // No environment selected in the replay.
    environment: { has: () => false, set: () => {} },
    expect: actual => ({
      to: {
        include: item => assert.ok(actual.includes(item), `${entry.name}: ${item} not in ${actual}`),
        eql: expected => assert.deepEqual(actual, expected, `${entry.name}: expected ${JSON.stringify(expected)}`),
      },
    }),
  };
  new Function('pm', script)(pm);
}

test('doc/bhiyu-app-api.postman.json runs top to bottom against the app (local uploads included)', async t => {
  const collection = JSON.parse(readFileSync(collectionPath, 'utf8'));
  assert.equal(collection.info.schema, 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json');

  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  // Same defaults the server seeds on start: categories, plans, Terms & Conditions, FAQs.
  await seedCatalogData();
  await seedAppSupportData();
  const uploadsDir = mkdtempSync(path.join(tmpdir(), 'bhiyu-uploads-'));
  t.after(() => rmSync(uploadsDir, { recursive: true, force: true }));
  const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true, uploadsDir };
  const authServices = createAuthServices({ store: createMongoAuthStore(), config, otpSender: { send: async () => {} } });
  await authServices.admin.ensureBootstrapAdmin({ email: 'admin@gmail.com', password: '123456' });
  // Stand-in for Firebase Cloud Messaging, as on a server with the Firebase service account.
  const pushes = [];
  const messaging = {
    async sendEachForMulticast(message) {
      pushes.push(message);
      return { successCount: message.tokens.length, failureCount: 0, responses: message.tokens.map(() => ({ success: true })) };
    },
  };
  const contentServices = createContentServices({ config, authServices, messaging });
  const app = await buildApp({ config, authServices, contentServices, getDbStatus: () => 'connected' });
  t.after(() => app.close());

  const values = Object.fromEntries(collection.variable.map(item => [item.key, item.value]));
  const resolve = text => text.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');
  let count = 0;
  // Postman's cookie jar: the HttpOnly refresh cookie goes back to /api/app/auth by itself.
  let jar = null;

  for (const folder of collection.item) {
    for (const entry of folder.item) {
      if (SKIP.has(entry.name)) continue;
      const { request } = entry;
      const headers = Object.fromEntries(request.header.map(header => [header.key.toLowerCase(), resolve(header.value)]));
      // Tokens are in the Authorization tab (Bearer Token), as Postman sends them.
      assert.equal(headers.authorization, undefined, `${entry.name}: put the token in the Authorization tab, not a header`);
      const bearer = request.auth?.type === 'bearer' ? request.auth.bearer.find(item => item.key === 'token')?.value : null;
      if (bearer) headers.authorization = `Bearer ${resolve(bearer)}`;
      else assert.equal(request.auth?.type, 'noauth', `${entry.name}: set No Auth so a collection token is not sent`);
      let payload;
      if (request.body?.mode === 'raw') payload = JSON.parse(resolve(request.body.raw));
      if (request.body?.mode === 'file') {
        const type = new URL(resolve(request.url.raw).replace('{{baseUrl}}', 'http://x')).searchParams.get('type');
        payload = SAMPLE_FILES[type];
      }
      const response = await app.inject({
        method: request.method,
        url: resolve(request.url.raw.replace('{{baseUrl}}', '/api')),
        payload,
        headers: { host: 'api.test:8080', ...headers, ...(jar && request.url.raw.includes('/app/auth/') ? { cookie: jar } : {}) },
      });
      const cookie = [].concat(response.headers['set-cookie'] || []).find(value => value.startsWith('bhiyu_refresh_token='));
      if (cookie) jar = cookie.split(';')[0];
      assert.ok(response.statusCode < 400, `${folder.name} → ${entry.name} returned ${response.statusCode}: ${response.body}`);
      runScript(entry, response, values);
      count += 1;
    }
  }

  assert.ok(count >= 75, `ran ${count} requests`);
  // The setup uploaded to local storage; cleanup removed every file again.
  for (const folder of ['images', 'videos', 'subtitles']) {
    const dir = path.join(uploadsDir, 'content', folder);
    assert.deepEqual(existsSync(dir) ? readdirSync(dir) : [], [], `${folder} left behind`);
  }
  // The Change Password script moved {{password}} to {{newPassword}}.
  assert.equal(values.password, values.newPassword);
  // Send Test Push reached FCM with the registered token, and the token was removed before logout.
  assert.ok(pushes.some(message => message.tokens.includes(values.fcmToken) && message.data.type === 'test'));
  assert.equal(await DeviceToken.countDocuments({}), 0);
});
