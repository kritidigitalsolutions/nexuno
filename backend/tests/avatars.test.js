import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };
const PASSWORD = 'Bhiyu@123';
const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true };
// Smallest valid PNG signature + IHDR start; the API checks the file signature, not the pixels.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const pngDataUrl = `data:image/png;base64,${PNG.toString('base64')}`;

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_avatars_test'));
});
test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

async function setup(t, extraConfig = {}) {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  const uploadsDir = mkdtempSync(path.join(tmpdir(), 'bhiyu-uploads-'));
  t.after(() => rmSync(uploadsDir, { recursive: true, force: true }));
  const fullConfig = { ...config, uploadsDir, ...extraConfig };
  const authServices = createAuthServices({ store: createMongoAuthStore(), config: fullConfig, otpSender: { send: async () => {} } });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const contentServices = createContentServices({ config: fullConfig, authServices });
  const app = await buildApp({ config: fullConfig, authServices, contentServices, getDbStatus: () => 'connected' });
  t.after(() => app.close());

  const call = async (method, url, { payload, token, headers = {} } = {}) => {
    const response = await app.inject({
      method,
      url,
      payload,
      headers: { host: 'api.test:8080', ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    const json = (response.headers['content-type'] || '').includes('json') ? response.json() : null;
    return { status: response.statusCode, body: json, raw: response };
  };
  const admin = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).body.data.token;

  async function signUp() {
    const contact = { countryCode: '+91', mobile: '9876543210' };
    const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Anaya', ...contact } });
    const verified = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...contact, otp: sent.body.data.devOtp } });
    const registered = await call('POST', '/api/app/auth/register', {
      payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD, confirmPassword: PASSWORD },
    });
    assert.equal(registered.status, 201, JSON.stringify(registered.body));
    return registered.body.data.token;
  }
  const files = () => (existsSync(path.join(uploadsDir, 'avatars')) ? readdirSync(path.join(uploadsDir, 'avatars')) : []);
  return { call, admin, signUp, files };
}

test('Studio Panel uploads avatars; the app lists Published ones and saves the choice on the profile', async t => {
  const { call, admin, signUp, files } = await setup(t);

  assert.equal((await call('POST', '/api/admin/avatars', { payload: { name: 'X', imageUrl: 'https://cdn.example.com/x.png' } })).status, 401);

  const uploaded = await call('POST', '/api/admin/avatars', { token: admin, payload: { name: 'Explorer', category: 'Kids', sortOrder: 2, image: pngDataUrl } });
  assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
  const explorer = uploaded.body.data;
  assert.equal(explorer.source, 'upload');
  assert.equal(explorer.status, 'Published');
  assert.equal(explorer.imageUrl, `http://api.test:8080/api/media/avatars/${explorer.id}`);
  // The file is kept in the uploads folder, not in MongoDB.
  assert.deepEqual(files().length, 1);
  assert.match(files()[0], new RegExp(`^${explorer.id}-[a-z0-9]+\\.png$`));

  const linked = (await call('POST', '/api/admin/avatars', { token: admin, payload: { name: 'Pilot', sortOrder: 1, imageUrl: 'https://cdn.example.com/pilot.png' } })).body.data;
  await call('POST', '/api/admin/avatars', { token: admin, payload: { name: 'Hidden', status: 'Draft', imageUrl: 'https://cdn.example.com/h.png' } });

  // App list: Published only, in sortOrder; no sign-in needed.
  const list = await call('GET', '/api/app/avatars');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.map(avatar => avatar.name), ['Pilot', 'Explorer']);
  assert.deepEqual(Object.keys(list.body.data[0]).sort(), ['category', 'id', 'imageUrl', 'name']);
  assert.deepEqual((await call('GET', '/api/app/avatars?category=Kids')).body.data.map(avatar => avatar.name), ['Explorer']);
  assert.equal((await call('GET', '/api/admin/avatars', { token: admin })).body.data.length, 3);

  // Image file
  const image = await call('GET', `/api/media/avatars/${explorer.id}`);
  assert.equal(image.status, 200);
  assert.equal(image.raw.headers['content-type'], 'image/png');
  assert.equal(image.raw.headers['cross-origin-resource-policy'], 'cross-origin');
  assert.deepEqual(image.raw.rawPayload, PNG);
  assert.equal((await call('GET', `/api/media/avatars/${explorer.id}`, { headers: { 'if-none-match': image.raw.headers.etag } })).status, 304);
  const redirect = await call('GET', `/api/media/avatars/${linked.id}`);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.raw.headers.location, 'https://cdn.example.com/pilot.png');

  // Save the choice on the profile.
  const token = await signUp();
  const setupResult = await call('POST', '/api/app/auth/profile-setup', { token, payload: { avatar: explorer.id, fullName: 'Anaya' } });
  assert.equal(setupResult.status, 200, JSON.stringify(setupResult.body));
  assert.equal(setupResult.body.data.profile.avatar, explorer.id);
  assert.equal(setupResult.body.data.profile.avatarUrl, explorer.imageUrl);

  const edited = await call('PUT', '/api/app/profile', { token, payload: { avatar: linked.id } });
  assert.equal(edited.body.data.profile.avatarUrl, 'https://cdn.example.com/pilot.png');

  // Built-in ids still work; unknown or Draft avatars are refused.
  assert.equal((await call('PUT', '/api/app/profile', { token, payload: { avatar: 'avatar-2' } })).body.data.profile.avatarUrl, null);
  const hidden = (await call('GET', '/api/admin/avatars', { token: admin })).body.data.find(avatar => avatar.name === 'Hidden');
  for (const avatar of [hidden.id, '675a1c2e9f1b2c3d4e5f6a7b', 'nope']) {
    const refused = await call('PUT', '/api/app/profile', { token, payload: { avatar } });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.code, 'AVATAR_NOT_FOUND');
  }

  // New artwork reaches profiles that use the avatar; deleting it clears them.
  await call('PUT', '/api/app/profile', { token, payload: { avatar: linked.id } });
  const replaced = await call('PATCH', `/api/admin/avatars/${linked.id}`, { token: admin, payload: { imageUrl: 'https://cdn.example.com/pilot-2.png' } });
  assert.equal(replaced.status, 200);
  assert.equal((await call('GET', '/api/app/profile', { token })).body.data.profile.avatarUrl, 'https://cdn.example.com/pilot-2.png');
  const deleted = await call('DELETE', `/api/admin/avatars/${linked.id}`, { token: admin });
  assert.equal(deleted.body.data.profilesCleared, 1);
  const profile = (await call('GET', '/api/app/profile', { token })).body.data.profile;
  assert.equal(profile.avatar, null);
  assert.equal(profile.avatarUrl, null);
  assert.equal((await call('GET', `/api/media/avatars/${linked.id}`)).status, 404);

  // Replacing an upload swaps the file; deleting removes it.
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16, 2)]);
  const swapped = await call('PATCH', `/api/admin/avatars/${explorer.id}`, { token: admin, payload: { image: jpeg.toString('base64') } });
  assert.equal(swapped.status, 200);
  assert.equal(files().length, 1);
  assert.match(files()[0], /\.jpg$/);
  const served = await call('GET', `/api/media/avatars/${explorer.id}`);
  assert.equal(served.raw.headers['content-type'], 'image/jpeg');
  assert.deepEqual(served.raw.rawPayload, jpeg);
  await call('DELETE', `/api/admin/avatars/${explorer.id}`, { token: admin });
  assert.deepEqual(files(), []);
});

test('avatar uploads are checked', async t => {
  const { call, admin } = await setup(t, { publicBaseUrl: 'https://api.bhiyu.example' });
  const add = payload => call('POST', '/api/admin/avatars', { token: admin, payload });

  assert.equal((await add({ name: 'No art' })).body.code, 'AVATAR_IMAGE_REQUIRED');
  assert.equal((await add({ name: 'Script', image: `data:image/svg+xml;base64,${Buffer.from('<svg onload="x()"/>').toString('base64')}` })).body.code, 'AVATAR_IMAGE_INVALID');
  assert.equal((await add({ name: 'Plain http', imageUrl: 'http://cdn.example.com/a.png' })).body.code, 'AVATAR_IMAGE_INVALID');
  const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
  assert.equal((await add({ name: 'Big', image: big.toString('base64') })).body.code, 'AVATAR_IMAGE_TOO_LARGE');

  // PUBLIC_BASE_URL wins over the request host.
  const saved = await add({ name: 'Ok', image: PNG.toString('base64') });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.data.imageUrl, `https://api.bhiyu.example/api/media/avatars/${saved.body.data.id}`);
});

test('doc/postman.json "07. Avatars" runs top to bottom', async t => {
  const { readFileSync } = await import('node:fs');
  const collection = JSON.parse(readFileSync(new URL('../../doc/postman.json', import.meta.url), 'utf8'));
  const folder = collection.item.find(item => item.name === '07. Avatars');
  const { call, admin, signUp } = await setup(t);
  const values = { ...Object.fromEntries(collection.variable.map(item => [item.key, item.value])), adminToken: admin, userToken: await signUp() };
  const resolve = text => text.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');

  for (const { name, request } of folder.item) {
    // Tokens are in the request's Authorization tab (Bearer Token).
    const bearer = request.auth?.type === 'bearer' ? request.auth.bearer.find(item => item.key === 'token')?.value : null;
    const res = await call(request.method, resolve(request.url.raw.replace('{{baseUrl}}', '/api')), {
      payload: request.body?.raw ? JSON.parse(resolve(request.body.raw)) : undefined,
      headers: bearer ? { authorization: `Bearer ${resolve(bearer)}` } : {},
    });
    assert.ok(res.status < 400, `${name} returned ${res.status}: ${JSON.stringify(res.body)}`);
    // Same as the collection's test scripts.
    if (name === 'Admin - Add Avatar (upload)') values.avatarId = res.body.data.id;
    if (name === 'App - Get Avatars') values.avatarId = res.body.data[0].id;
    if (name === 'App - Save Avatar on Profile') assert.equal(res.body.data.profile.avatar, values.avatarId);
  }
});
