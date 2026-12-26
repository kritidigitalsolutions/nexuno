import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';
import { createMongoActivityTracker } from '../src/services/activityService.js';
import { AppUser } from '../src/models/AppUser.js';
import { AuthSession } from '../src/models/AuthSession.js';
import { Content } from '../src/models/Content.js';
import { DeviceToken } from '../src/models/DeviceToken.js';
import { Episode } from '../src/models/Episode.js';
import { Subscription } from '../src/models/Subscription.js';
import { UserLoginLog } from '../src/models/UserLoginLog.js';
import { Watchlist } from '../src/models/Watchlist.js';
import { WatchProgress } from '../src/models/WatchProgress.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_admin_users_test'));
});
test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

async function setup(t) {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true };
  const authServices = createAuthServices({
    store: createMongoAuthStore(),
    config,
    otpSender: { send: async () => {} },
    activity: createMongoActivityTracker({ logger: { warn() {} } }),
  });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const app = await buildApp({ config, authServices, contentServices: createContentServices({ config, authServices }), getDbStatus: () => 'connected' });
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
  const signIn = async (purpose, contact, fullName) => {
    const sent = await must('POST', '/app/auth/send-otp', { payload: { purpose, fullName, ...contact } });
    const { verificationToken } = await must('POST', '/app/auth/verify-otp', { payload: { ...contact, otp: sent.devOtp } });
    return must('POST', `/app/auth/${purpose === 'signup' ? 'register' : 'login'}`, { payload: { verificationToken } });
  };
  const admin = (await must('POST', '/admin/auth/login', { payload: ADMIN })).token;
  return { call, must, signIn, admin };
}

const ANAYA = { countryCode: '+91', mobile: '9876543210' };

/** A viewer with a kids profile, a list and history on both profiles, a plan, a device and an old PIN hash. */
async function seedViewer({ must, signIn, admin }) {
  const { token, user } = await signIn('signup', ANAYA, 'Anaya Sharma');
  const kids = await must('POST', '/app/profiles', { token, payload: { name: 'Aarav', type: 'Kids' } });
  const media = { poster: { url: 'https://cdn.example.com/p.jpg', format: 'image' } };
  const base = { status: 'published', synopsis: 'A story.', releaseDate: new Date('2026-01-10'), category: new mongoose.Types.ObjectId() };
  const [film, series] = await Content.insertMany([
    { ...base, title: 'Custody', slug: 'custody', type: 'film', ageRating: 'A', media },
    { ...base, title: 'Quest', slug: 'quest', type: 'series', ageRating: 'U', status: 'draft' },
  ]);
  const episode = await Episode.create({ contentId: series._id, seasonNumber: 1, episodeNumber: 2, title: 'The Map' });
  const deleted = new mongoose.Types.ObjectId();
  await Watchlist.insertMany([{ user: user.id, content: film._id }, { user: kids.id, content: series._id }]);
  await WatchProgress.insertMany([
    { user: user.id, content: film._id, positionSeconds: 30, durationSeconds: 120, lastWatchedAt: new Date('2026-12-02') },
    { user: kids.id, content: series._id, episode: episode._id, positionSeconds: 100, durationSeconds: 100, completed: true, lastWatchedAt: new Date('2026-12-03') },
    { user: user.id, content: deleted, positionSeconds: 5, lastWatchedAt: new Date('2026-12-01') },
  ]);
  await DeviceToken.create({ user: user.id, token: 'secret-fcm-token', platform: 'android', appVersion: '1.4.0' });
  await AppUser.updateOne({ _id: user.id }, { $set: { 'preferences.parental': { enabled: true, pinHash: 'secret-pin-hash' }, parentalPinHash: 'secret-new-pin-hash', googleId: 'secret-google-id' } });
  const plan = await must('POST', '/admin/plans', { token: admin, payload: { name: 'Premium', amount: 299 } });
  await must('POST', '/admin/subscriptions', { token: admin, payload: { userId: user.id, planId: plan.id } });
  return { token, id: user.id, kids };
}

test('View shows everything about a viewer, for every profile, and no secrets', async t => {
  const api = await setup(t);
  const viewer = await seedViewer(api);
  const detail = await api.must('GET', `/admin/users/${viewer.id}`, { token: api.admin });

  assert.equal(detail.name, 'Anaya Sharma');
  assert.equal(detail.mobile, '+91 9876543210');
  assert.deepEqual([detail.countryCode, detail.mobileNumber], ['+91', '9876543210']);
  assert.equal(detail.plan, 'Premium');
  assert.equal(detail.googleLinked, true);
  assert.equal(detail.signedInDevices, 1);
  assert.deepEqual(
    detail.profiles.map(item => [item.id, item.name, item.type, item.maxRating, item.isMain]),
    [[viewer.id, 'Anaya Sharma', 'Adult', 'A', true], [viewer.kids.id, 'Aarav', 'Kids', 'U/A 7+', false]]
  );
  // Drafts and titles over a profile's rating are listed too; a deleted title has no name.
  assert.deepEqual(detail.watchlist.map(item => [item.title, item.profileId]).sort(), [['Custody', viewer.id], ['Quest', viewer.kids.id]]);
  assert.deepEqual(
    detail.watchHistory.map(item => [item.title, item.type, item.completed, item.episode?.title ?? null]),
    [['Quest', 'series', true, 'The Map'], ['Custody', 'film', false, null], [null, null, false, null]]
  );
  assert.equal(detail.watchHistory[1].posterUrl, 'https://cdn.example.com/p.jpg');
  assert.deepEqual(detail.payments.map(item => [item.planName, item.state]), [['Premium', 'Active']]);
  assert.deepEqual(detail.devices.map(item => [item.platform, item.appVersion]), [['android', '1.4.0']]);
  assert.deepEqual(detail.logins.map(item => [item.event, item.provider]), [['signup', 'otp']]);
  assert.equal(detail.preferences.parental.enabled, true);
  assert.equal(detail.preferences.playback.videoQuality, 'Auto');
  assert.doesNotMatch(JSON.stringify(detail), /secret-|pinHash|tokenHash/);
});

test('Edit saves details, language and profiles; the viewer signs in with the new number', async t => {
  const api = await setup(t);
  const { call, must, signIn, admin } = api;
  const viewer = await seedViewer(api);
  const url = `/admin/users/${viewer.id}`;
  const saved = await must('PATCH', url, {
    token: admin,
    payload: {
      name: 'Anaya S', email: 'Anaya@Example.com', countryCode: '+91', mobile: '98765 00000', country: 'India', dateOfBirth: '1998-04-21', language: 'Tamil',
      profiles: [{ id: viewer.id, name: 'Mum' }, { id: viewer.kids.id, type: 'Teen' }],
    },
  });
  assert.deepEqual([saved.name, saved.email, saved.mobile, saved.language, saved.state, saved.plan], ['Anaya S', 'anaya@example.com', '+91 9876500000', 'Tamil', 'Active', 'Premium']);
  const detail = await must('GET', url, { token: admin });
  assert.deepEqual([detail.country, detail.dateOfBirth], ['India', '1998-04-21']);
  assert.deepEqual(detail.profiles.map(item => [item.name, item.type]), [['Mum', 'Adult'], ['Aarav', 'Teen']]);
  assert.equal(detail.preferences.parental.enabled, true, 'other settings are kept');
  assert.equal((await signIn('login', { countryCode: '+91', mobile: '9876500000' })).user.id, viewer.id);

  // Refused changes save nothing, not even the valid part.
  await signIn('signup', { email: 'rohan@example.com' }, 'Rohan Das');
  const before = await AppUser.findById(viewer.id).lean();
  for (const [payload, status, code] of [
    [{ email: 'rohan@example.com', language: 'Hindi' }, 409, 'EMAIL_TAKEN'],
    [{ email: '', mobile: '', language: 'Hindi' }, 400, 'VALIDATION_ERROR'],
    [{ name: 'New name', language: 'Klingon' }, 400, 'VALIDATION_ERROR'],
    [{ name: 'New name', profiles: [{ id: viewer.kids.id, type: 'Baby' }] }, 400, 'PROFILE_TYPE_INVALID'],
    [{ name: 'New name', profiles: [{ id: '64b000000000000000000000', name: 'Nobody' }] }, 404, 'PROFILE_NOT_FOUND'],
    [{ mobile: '123', state: 'Suspended' }, 400, 'VALIDATION_ERROR'],
  ]) {
    const refused = await call('PATCH', url, { token: admin, payload });
    assert.deepEqual([refused.status, refused.body.code], [status, code], JSON.stringify(payload));
  }
  const after = await AppUser.findById(viewer.id).lean();
  // lastActiveAt can still arrive from the sign-in above.
  for (const user of [before, after]) for (const key of ['lastActiveAt', 'updatedAt', 'loginCount']) delete user[key];
  assert.deepEqual(after, before);

  const noEmail = await must('PATCH', url, { token: admin, payload: { email: '' } });
  assert.equal(noEmail.email, '');
});

test('Delete removes the viewer and their data, cancels the plan and keeps the payment', async t => {
  const api = await setup(t);
  const { call, must, signIn, admin } = api;
  const viewer = await seedViewer(api);
  const other = await signIn('signup', { email: 'rohan@example.com' }, 'Rohan Das');
  await Watchlist.create({ user: other.user.id, content: new mongoose.Types.ObjectId() });

  const url = `/admin/users/${viewer.id}`;
  for (const token of [undefined, viewer.token]) {
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      assert.equal((await call(method, url, { token, payload: method === 'PATCH' ? { name: 'Hacker' } : undefined })).status, 401, method);
    }
  }
  assert.equal((await call('DELETE', url, { token: admin })).status, 200);

  assert.deepEqual((await must('GET', '/admin/users', { token: admin })).items.map(item => item.name), ['Rohan Das']);
  assert.equal((await call('GET', '/app/profile', { token: viewer.token })).status, 401, 'signed out');
  assert.equal(await WatchProgress.countDocuments(), 0);
  assert.equal(await Watchlist.countDocuments(), 1, 'only the other viewer’s list is left');
  assert.equal(await DeviceToken.countDocuments(), 0);
  assert.equal(await AuthSession.countDocuments({ subjectType: 'user', subjectId: viewer.id }), 0);
  assert.deepEqual((await Subscription.find().lean()).map(row => [row.status, Boolean(row.invoiceNumber)]), [['cancelled', true]]);
  assert.equal(await UserLoginLog.countDocuments({ userId: viewer.id }), 1);

  for (const method of ['GET', 'DELETE']) assert.equal((await call(method, url, { token: admin })).body.code, 'USER_NOT_FOUND');
  assert.equal((await signIn('signup', ANAYA, 'Anaya')).profileSetupRequired, true, 'the number can sign up again');
});
