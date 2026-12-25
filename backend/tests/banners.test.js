import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';
import { Banner } from '../src/models/Banner.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };
const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(20, 3)]);
const https = url => ({ kind: 'url', url });

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_banners_test'));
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
  const files = () => (existsSync(path.join(uploadsDir, 'banners')) ? readdirSync(path.join(uploadsDir, 'banners')) : []);
  const title = async payload => {
    const response = await call('POST', '/api/admin/titles', { token: admin, payload });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.data;
  };
  return { call, admin, files, title };
}

const publishedFilm = {
  name: 'Tiranga',
  type: 'Film',
  status: 'Published',
  genre: 'Drama',
  synopsis: 'A gripping story.',
  releaseDate: '2026-01-10',
  rating: 'U/A 13+',
  language: 'Hindi',
  runtime: 120,
  access: 'Free',
  assets: {
    poster: https('https://cdn.example.com/p.jpg'),
    thumbnail: https('https://cdn.example.com/t.jpg'),
    main: { kind: 'url', url: 'https://cdn.example.com/tiranga.m3u8', format: 'hls' },
  },
};

test('Studio Panel uploads banners with a tap action; the app gets them in order', async t => {
  const { call, admin, files, title } = await setup(t);
  const film = await title(publishedFilm);
  const draftTitle = await title({ name: 'Coming soon', type: 'Film' });
  const add = payload => call('POST', '/api/admin/banners', { token: admin, payload });

  assert.equal((await call('POST', '/api/admin/banners', { payload: { name: 'X', imageUrl: 'https://cdn.example.com/x.png' } })).status, 401);

  const premiere = await add({ name: 'Weekend premiere', headline: 'Watch Tiranga now', image: `data:image/png;base64,${PNG.toString('base64')}`, linkType: 'content', contentId: film.id });
  assert.equal(premiere.status, 201, JSON.stringify(premiere.body));
  assert.equal(premiere.body.data.priority, 1);
  assert.equal(premiere.body.data.contentTitle, 'Tiranga');
  assert.equal(premiere.body.data.imageUrl, `http://api.test:8080/api/media/banners/${premiere.body.data.id}`);
  assert.equal(files().length, 1);

  const sale = (await add({ name: 'Festive offer', imageUrl: 'https://cdn.example.com/offer.webp', linkType: 'url', linkUrl: 'https://bhiyu.example/offer' })).body.data;
  // Added at priority 1: the others move down.
  const plain = (await add({ name: 'Brand', imageUrl: 'https://cdn.example.com/brand.webp', priority: 1 })).body.data;
  assert.equal(plain.priority, 1);
  await add({ name: 'Draft banner', status: 'Draft', imageUrl: 'https://cdn.example.com/d.webp' });
  await add({ name: 'Unreleased', imageUrl: 'https://cdn.example.com/u.webp', linkType: 'content', contentId: draftTitle.id });

  const adminList = (await call('GET', '/api/admin/banners', { token: admin })).body.data;
  assert.deepEqual(adminList.map(b => [b.name, b.priority]), [['Brand', 1], ['Weekend premiere', 2], ['Festive offer', 3], ['Draft banner', 4], ['Unreleased', 5]]);

  // App: Published only, and a banner whose title is not visible yet is left out.
  const list = await call('GET', '/api/app/banners');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.map(b => b.title), ['Brand', 'Weekend premiere', 'Festive offer']);
  const [brand, linked, offer] = list.body.data;
  assert.deepEqual(brand.action, { type: 'none' });
  assert.deepEqual(linked.action, { type: 'content', contentId: film.id, slug: film.slug, contentType: 'film', title: 'Tiranga' });
  assert.equal(linked.headline, 'Watch Tiranga now');
  assert.deepEqual(offer.action, { type: 'url', url: 'https://bhiyu.example/offer' });
  assert.equal((await call('GET', `/api/app/contents/${linked.action.contentId}`)).status !== 404, true);

  // Image file
  const image = await call('GET', `/api/media/banners/${linked.id}`);
  assert.equal(image.status, 200);
  assert.equal(image.raw.headers['content-type'], 'image/png');
  assert.deepEqual(image.raw.rawPayload, PNG);
  assert.equal((await call('GET', `/api/media/banners/${offer.id}`)).raw.headers.location, 'https://cdn.example.com/offer.webp');

  // Move to the end, switch the link and the artwork.
  const moved = await call('PATCH', `/api/admin/banners/${premiere.body.data.id}`, {
    token: admin,
    payload: { priority: 99, linkType: 'url', linkUrl: 'https://bhiyu.example/tiranga', image: WEBP.toString('base64') },
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.data.priority, 5);
  assert.equal(moved.body.data.contentId, null);
  assert.equal(files().length, 1);
  assert.match(files()[0], /\.webp$/);
  assert.deepEqual((await call('GET', '/api/app/banners')).body.data.map(b => b.title), ['Brand', 'Festive offer', 'Weekend premiere']);

  // Delete closes the gap and removes the file.
  assert.equal((await call('DELETE', `/api/admin/banners/${premiere.body.data.id}`, { token: admin })).status, 200);
  assert.deepEqual(files(), []);
  const after = (await call('GET', '/api/admin/banners', { token: admin })).body.data;
  assert.deepEqual(after.map(b => b.priority), [1, 2, 3, 4]);
  assert.equal(sale.linkType, 'url');
});

test('each banner goes to the profile types chosen in the Studio Panel', async t => {
  const { call, admin, title } = await setup(t);
  const film = await title({ ...publishedFilm, name: 'Cartoon', rating: 'U' });
  const mature = await title({ ...publishedFilm, name: 'Custody', rating: 'A' });
  const add = async (name, audience, link = {}) => {
    const response = await call('POST', '/api/admin/banners', { token: admin, payload: { name, imageUrl: 'https://cdn.example.com/b.webp', audience, ...link } });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.data;
  };
  const opens = content => ({ linkType: 'content', contentId: content.id });
  const kidsOffer = await add('Kids offer', ['Kids'], { linkType: 'url', linkUrl: 'https://bhiyu.example/kids' });
  await add('Teen brand', ['Teen']);
  const both = await add('Kids and Teen', ['Teen', 'Kids', 'Kids'], opens(film));
  const adult = await add('Adult only', ['Adult'], opens(film));
  const wrong = await add('Custody for all', ['Kids', 'Teen', 'Adult'], opens(mature));

  // The Studio Panel sees the choice, and who the title's age rating still keeps out.
  assert.deepEqual([both.audience, both.hiddenFrom, both.contentRating], [['Kids', 'Teen'], [], 'U']);
  assert.deepEqual([wrong.audience, wrong.hiddenFrom, wrong.contentRating], [['Kids', 'Teen', 'Adult'], ['Kids', 'Teen'], 'A']);

  const contact = { email: 'anaya@example.com' };
  const otp = (await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Anaya', ...contact } })).body.data.devOtp;
  const { verificationToken } = (await call('POST', '/api/app/auth/verify-otp', { payload: { ...contact, otp } })).body.data;
  const { token, user } = (await call('POST', '/api/app/auth/register', { payload: { verificationToken } })).body.data;
  const seenBy = async type => {
    const id = type === 'Adult' ? user.id : (await call('POST', '/api/app/profiles', { token, payload: { name: `My ${type}`, type } })).body.data.id;
    assert.equal((await call('POST', `/api/app/profiles/${id}/select`, { token })).status, 200);
    const list = await call('GET', '/api/app/banners', { token });
    assert.equal(list.status, 200);
    return list.body.data.map(banner => banner.title);
  };
  assert.deepEqual(await seenBy('Kids'), ['Kids offer', 'Kids and Teen']);
  assert.deepEqual(await seenBy('Teen'), ['Teen brand', 'Kids and Teen']);
  assert.deepEqual(await seenBy('Adult'), ['Adult only', 'Custody for all']);
  assert.deepEqual((await call('GET', '/api/app/banners')).body.data.map(banner => banner.title), ['Adult only', 'Custody for all'], 'a guest gets the Adult banners');

  const patch = payload => call('PATCH', `/api/admin/banners/${adult.id}`, { token: admin, payload });
  assert.deepEqual((await patch({ audience: ['Adult', 'Kids'] })).body.data.audience, ['Kids', 'Adult']);
  assert.deepEqual(await seenBy('Kids'), ['Kids offer', 'Kids and Teen', 'Adult only']);
  assert.equal((await patch({ audience: [] })).body.code, 'BANNER_AUDIENCE_REQUIRED');
  assert.equal((await patch({ audience: ['Babies'] })).status, 400);

  // Banners saved before the choice existed: a title's rating decides, other banners stay with Adult.
  await Banner.updateMany({ _id: { $in: [both.id, kidsOffer.id] } }, { $unset: { audience: 1 } });
  const old = (await call('GET', '/api/admin/banners', { token: admin })).body.data;
  assert.deepEqual(['Kids and Teen', 'Kids offer'].map(name => old.find(banner => banner.name === name).audience), [['Kids', 'Teen', 'Adult'], ['Adult']]);
  assert.deepEqual(await seenBy('Kids'), ['Kids and Teen', 'Adult only']);
});

test('banner input is checked', async t => {
  const { call, admin } = await setup(t);
  const add = payload => call('POST', '/api/admin/banners', { token: admin, payload });
  const art = { imageUrl: 'https://cdn.example.com/a.webp' };
  assert.equal((await add({ name: 'No art' })).body.code, 'BANNER_IMAGE_REQUIRED');
  assert.equal((await add({ name: 'Bad art', image: Buffer.from('<svg/>').toString('base64') })).body.code, 'BANNER_IMAGE_INVALID');
  assert.equal((await add({ name: 'No title', ...art, linkType: 'content' })).body.code, 'BANNER_CONTENT_NOT_FOUND');
  assert.equal((await add({ name: 'Missing title', ...art, linkType: 'content', contentId: '675a1c2e9f1b2c3d4e5f6a7b' })).body.code, 'BANNER_CONTENT_NOT_FOUND');
  assert.equal((await add({ name: 'No link', ...art, linkType: 'url' })).body.code, 'BANNER_LINK_INVALID');
  assert.equal((await add({ name: 'Http link', ...art, linkType: 'url', linkUrl: 'http://bhiyu.example' })).body.code, 'BANNER_LINK_INVALID');
  const big = Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]);
  assert.equal((await add({ name: 'Big', image: big.toString('base64') })).body.code, 'BANNER_IMAGE_TOO_LARGE');
});

test('doc/postman.json "08. Banners" runs top to bottom', async t => {
  const collection = JSON.parse(readFileSync(new URL('../../doc/postman.json', import.meta.url), 'utf8'));
  const folder = collection.item.find(item => item.name === '08. Banners');
  const { call, admin, title } = await setup(t);
  const film = await title(publishedFilm);
  const values = { ...Object.fromEntries(collection.variable.map(item => [item.key, item.value])), adminToken: admin, contentId: film.id };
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
    if (name === 'Admin - Add Banner (upload, opens a title)') values.bannerId = res.body.data.id;
  }
});
