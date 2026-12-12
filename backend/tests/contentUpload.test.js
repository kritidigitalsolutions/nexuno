import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };
const PASSWORD = 'Bhiyu@123';
const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true };
export const SAMPLE_FILES = {
  image: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(56, 7)]),
  video: Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(500, 9)]),
  subtitle: Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nNamaste\n'),
};
const CONTENT_TYPES = { image: 'image/png', video: 'video/mp4', subtitle: 'text/vtt' };

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_upload_test'));
});
test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

async function setup(t) {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  const uploadsDir = mkdtempSync(path.join(tmpdir(), 'bhiyu-uploads-'));
  t.after(() => rmSync(uploadsDir, { recursive: true, force: true }));
  const fullConfig = { ...config, uploadsDir };
  const authServices = createAuthServices({ store: createMongoAuthStore(), config: fullConfig, otpSender: { send: async () => {} } });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const app = await buildApp({ config: fullConfig, authServices, contentServices: createContentServices({ config: fullConfig, authServices }), getDbStatus: () => 'connected' });
  t.after(() => app.close());
  const call = async (method, url, { payload, token, headers = {} } = {}) => {
    const response = await app.inject({ method, url, payload, headers: { host: 'api.test:8080', ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    const json = (response.headers['content-type'] || '').includes('json') ? response.json() : null;
    return { status: response.statusCode, body: json, raw: response };
  };
  const admin = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).body.data.token;
  const upload = (type, data = SAMPLE_FILES[type], contentType = CONTENT_TYPES[type], name = `sample-${type}`) =>
    call('POST', `/api/admin/uploads?type=${type}&name=${name}`, { token: admin, payload: data, headers: { 'content-type': contentType } });
  const files = folder => (existsSync(path.join(uploadsDir, 'content', folder)) ? readdirSync(path.join(uploadsDir, 'content', folder)) : []);
  return { call, admin, upload, files };
}

async function signUp(call) {
  const contact = { countryCode: '+91', mobile: '9876500001' };
  const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Anaya', ...contact } });
  const verified = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...contact, otp: sent.body.data.devOtp } });
  const registered = await call('POST', '/api/app/auth/register', { payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD, confirmPassword: PASSWORD } });
  return registered.body.data.token;
}

test('uploads title media locally and the app plays it from this server', async t => {
  const { call, admin, upload, files } = await setup(t);
  assert.equal((await call('POST', '/api/admin/uploads?type=image', { payload: SAMPLE_FILES.image, headers: { 'content-type': 'image/png' } })).status, 401);

  const poster = await upload('image');
  assert.equal(poster.status, 201, JSON.stringify(poster.body));
  assert.equal(poster.body.data.kind, 'url');
  assert.equal(poster.body.data.format, 'image');
  assert.match(poster.body.data.url, /^http:\/\/api\.test:8080\/api\/media\/uploads\/images\/[a-f0-9-]{36}\.png$/);
  const video = (await upload('video')).body.data;
  assert.equal(video.format, 'file');
  assert.equal(video.contentType, 'video/mp4');
  assert.equal(video.size, SAMPLE_FILES.video.length);
  const subtitle = (await upload('subtitle')).body.data;
  assert.equal(subtitle.format, 'vtt');
  assert.equal(files('videos').length, 1);

  // The returned asset goes straight into the title.
  const asset = ({ kind, url, format }) => ({ kind, url, format });
  const created = await call('POST', '/api/admin/titles', {
    token: admin,
    payload: {
      name: 'Local Film', type: 'Film', status: 'Published', genre: 'Drama', synopsis: 'Uploaded to this server.',
      releaseDate: '2026-01-10', rating: 'U/A 13+', language: 'Hindi', runtime: 90, access: 'Free',
      assets: { poster: asset(poster.body.data), thumbnail: asset(poster.body.data), main: asset(video) },
      subtitles: [{ language: 'Hindi', label: 'Hindi', file: asset(subtitle) }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const token = await signUp(call);
  const play = await call('GET', `/api/app/contents/${created.body.data.id}/play`, { token });
  assert.equal(play.status, 200, JSON.stringify(play.body));
  assert.equal(JSON.stringify(play.body.data).includes(video.url), true);

  // Served with Range support.
  const mediaPath = new URL(video.url).pathname;
  const whole = await call('GET', mediaPath);
  assert.equal(whole.status, 200);
  assert.equal(whole.raw.headers['content-type'], 'video/mp4');
  assert.equal(whole.raw.headers['accept-ranges'], 'bytes');
  assert.deepEqual(whole.raw.rawPayload, SAMPLE_FILES.video);
  const part = await call('GET', mediaPath, { headers: { range: 'bytes=4-11' } });
  assert.equal(part.status, 206);
  assert.equal(part.raw.headers['content-range'], `bytes 4-11/${SAMPLE_FILES.video.length}`);
  assert.equal(part.raw.rawPayload.toString('ascii'), 'ftypisom');
  assert.equal((await call('GET', mediaPath, { headers: { range: 'bytes=99999-' } })).status, 416);
  assert.equal((await call('GET', '/api/media/uploads/videos/../../x.mp4')).status, 404);

  // Delete
  const removed = await call('DELETE', `/api/admin/uploads/${video.path}`, { token: admin });
  assert.equal(removed.status, 200);
  assert.deepEqual(files('videos'), []);
  assert.equal((await call('GET', mediaPath)).status, 404);
});

test('upload input is checked', async t => {
  const { upload, files } = await setup(t);
  assert.equal((await upload('poster')).body.code, 'VALIDATION_ERROR');
  assert.equal((await upload('video', SAMPLE_FILES.image, 'video/mp4')).body.code, 'UPLOAD_INVALID_TYPE');
  assert.equal((await upload('image', Buffer.from('<svg onload="x()"/>'), 'image/svg+xml')).body.code, 'UPLOAD_INVALID_TYPE');
  assert.equal((await upload('subtitle', Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nHi'), 'text/plain')).body.code, 'UPLOAD_INVALID_TYPE');
  const tooBig = await upload('subtitle', Buffer.concat([SAMPLE_FILES.subtitle, Buffer.alloc(2 * 1024 * 1024)]), 'text/vtt');
  assert.equal(tooBig.status, 413);
  assert.equal(tooBig.body.code, 'UPLOAD_TOO_LARGE');
  // Without Content-Length (chunked) the limit is checked while streaming.
  const chunked = await upload('subtitle', Readable.from([SAMPLE_FILES.subtitle, Buffer.alloc(1024 * 1024), Buffer.alloc(1024 * 1024 + 10)]), 'text/vtt');
  assert.equal(chunked.status, 413);
  assert.equal(chunked.body.code, 'UPLOAD_TOO_LARGE');
  // Refused files leave nothing behind.
  assert.deepEqual([...files('images'), ...files('videos'), ...files('subtitles')], []);
});
