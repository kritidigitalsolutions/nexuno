import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';
import { AppUser } from '../src/models/AppUser.js';
import { Content } from '../src/models/Content.js';
import { Watchlist } from '../src/models/Watchlist.js';
import { WatchProgress } from '../src/models/WatchProgress.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };
const https = url => ({ kind: 'url', url });
const video = name => ({ kind: 'url', url: `https://cdn.example.com/${name}.m3u8`, format: 'hls' });

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_profiles_test'));
});
test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

async function setup(t) {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  let clock = Date.now();
  const now = () => clock;
  const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true };
  const authServices = createAuthServices({ store: createMongoAuthStore(), config, otpSender: { send: async () => {} }, now });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const app = await buildApp({ config, authServices, contentServices: createContentServices({ config, authServices, now }), getDbStatus: () => 'connected' });
  t.after(() => app.close());

  const call = async (method, url, { payload, token, headers = {} } = {}) => {
    const response = await app.inject({ method, url: `/api${url}`, payload, headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    return { status: response.statusCode, body: response.json(), headers: response.headers };
  };
  /** Calls that must work: answers `data`. */
  const get = async (url, token) => {
    const response = await call('GET', url, { token });
    assert.equal(response.status, 200, `${url}: ${JSON.stringify(response.body)}`);
    return response.body.data;
  };
  const contact = { countryCode: '+91', mobile: '9876543210' };
  const signIn = async purpose => {
    const sent = await call('POST', '/app/auth/send-otp', { payload: { purpose, fullName: 'Anaya', ...contact } });
    const verified = await call('POST', '/app/auth/verify-otp', { payload: { ...contact, otp: sent.body.data.devOtp } });
    const response = await call('POST', `/app/auth/${purpose === 'signup' ? 'register' : 'login'}`, { payload: { verificationToken: verified.body.data.verificationToken } });
    const cookie = [].concat(response.headers['set-cookie']).find(value => value.startsWith('bhiyu_refresh_token='));
    return { token: response.body.data.token, id: response.body.data.user.id, cookie: cookie.split(';')[0] };
  };
  const addProfile = async (token, name, type) => {
    const response = await call('POST', '/app/profiles', { token, payload: { name, type } });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.data;
  };
  const select = (token, id) => call('POST', `/app/profiles/${id}/select`, { token });
  const admin = (await call('POST', '/admin/auth/login', { payload: ADMIN })).body.data.token;
  return { call, get, signIn, addProfile, select, admin, advance: ms => (clock += ms) };
}

const TITLES = { Cartoon: 'U', School: 'U/A 7+', Quest: 'U/A 13+', Heist: 'U/A 16+', Custody: 'A' };
const SEEN = {
  Kids: ['Cartoon', 'School'],
  Teen: ['Cartoon', 'Heist', 'Quest', 'School'],
  Adult: ['Cartoon', 'Custody', 'Heist', 'Quest', 'School', 'Unrated'],
};

/** One free film per age rating in "Movies", an A-rated series alone in "Late Night", one unrated film. */
async function seed(call, admin) {
  const create = async (url, payload) => {
    const response = await call('POST', url, { token: admin, payload });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.data.id;
  };
  const movies = await create('/admin/categories', { name: 'Movies' });
  const late = await create('/admin/categories', { name: 'Late Night' });
  const base = {
    status: 'Published', type: 'Film', genre: 'Drama', synopsis: 'A story.', releaseDate: '2026-01-10', language: 'Hindi', runtime: 90, access: 'Free',
  };
  const assets = name => ({ poster: https('https://cdn.example.com/p.jpg'), thumbnail: https('https://cdn.example.com/t.jpg'), main: video(name) });
  const ids = {};
  for (const [name, rating] of Object.entries({ ...TITLES, Unrated: 'U' })) {
    ids[name] = await create('/admin/titles', { ...base, name, rating, categoryId: name === 'Custody' ? late : movies, assets: assets(name) });
  }
  // Older titles can be published without a rating.
  await Content.updateOne({ _id: ids.Unrated }, { $set: { ageRating: '' } });
  for (const name of ['Cartoon', 'Custody']) {
    await create('/admin/banners', { name, status: 'Published', imageUrl: 'https://cdn.example.com/b.jpg', linkType: 'content', contentId: ids[name] });
    await create('/admin/notifications', { name, message: `${name} is here`, type: 'New Releases', audience: 'All users', state: 'Published', contentId: ids[name] });
  }
  await create('/admin/banners', { name: 'Offer', status: 'Published', imageUrl: 'https://cdn.example.com/o.jpg', linkType: 'none' });
  await create('/admin/notifications', { name: 'Hello', message: 'Welcome', type: 'Offers', audience: 'All users', state: 'Published' });
  return ids;
}
const names = (rows, key = 'title') => rows.map(row => row[key]).sort();

test('each profile type only gets its titles, in every list and by direct link', async t => {
  const { call, get, signIn, addProfile, select, admin } = await setup(t);
  const ids = await seed(call, admin);
  const { token } = await signIn('signup');
  const kids = await addProfile(token, 'Aarav', 'Kids');
  const teen = await addProfile(token, 'Diya', 'Teen');
  const [main] = (await get('/app/profiles', token)).items;

  for (const profile of [main, kids, teen]) {
    const seen = SEEN[profile.type];
    assert.equal((await select(token, profile.id)).status, 200);

    const home = await get('/app/content', token);
    assert.deepEqual(names(home.trending), seen, `${profile.type} trending`);
    assert.deepEqual([...new Set(home.sections.flatMap(row => names(row.items)))].sort(), seen, `${profile.type} rows`);
    const tabs = profile.type === 'Adult' ? ['Late Night', 'Movies'] : ['Movies'];
    assert.deepEqual(names(home.categories, 'name'), tabs);
    assert.deepEqual(names(await get('/app/categories', token), 'name'), tabs);

    const all = await get('/app/contents', token);
    assert.deepEqual([names(all.items), all.total], [seen, seen.length]);
    assert.deepEqual(names((await get('/app/search', token)).items), seen);
    assert.equal((await get('/app/search?q=Custody', token)).total, profile.type === 'Adult' ? 1 : 0);
    assert.deepEqual(names(await get(`/app/contents/${ids.Cartoon}/similar`, token)), seen.filter(name => name !== 'Cartoon'));

    assert.deepEqual(names(await get('/app/banners', token)), profile.type === 'Adult' ? ['Cartoon', 'Custody', 'Offer'] : ['Cartoon']);
    const notifications = await get('/app/notifications', token);
    const expected = profile.type === 'Adult' ? ['Cartoon', 'Custody', 'Hello'] : ['Cartoon', 'Hello'];
    assert.deepEqual([names(notifications.items), notifications.total, notifications.unreadCount], [expected, expected.length, expected.length]);

    for (const [name, id] of Object.entries(ids)) {
      const status = seen.includes(name) ? 200 : 404;
      const position = { positionSeconds: 60, durationSeconds: 5400 };
      for (const [method, url, payload] of [
        ['GET', `/app/contents/${id}`], ['GET', `/app/contents/${id}/episodes`], ['GET', `/app/contents/${id}/similar`], ['GET', `/app/contents/${id}/play`],
        ['POST', `/app/watchlist/${id}`], ['PUT', `/app/watch-history/${id}`, position],
      ]) {
        const response = await call(method, url, { token, payload });
        assert.equal(response.status, status, `${profile.type} ${method} ${name} ${url}`);
      }
    }
    assert.deepEqual(names(await get('/app/watchlist', token)), seen);
    assert.deepEqual(names(await get('/app/watch-history', token)), seen);
  }
  // Without a token: the banners an Adult profile gets.
  assert.equal((await get('/app/banners')).length, 3);
});

test('My List, Continue Watching and history are per profile; old rows stay with the main profile', async t => {
  const { call, get, signIn, addProfile, select, admin } = await setup(t);
  const ids = await seed(call, admin);
  const { token, id } = await signIn('signup');
  // Saved by the server before profiles existed: `user` is the account id.
  await Watchlist.create({ user: id, content: ids.Cartoon });
  await WatchProgress.create({ user: id, content: ids.Cartoon, positionSeconds: 50, durationSeconds: 100 });

  const kids = await addProfile(token, 'Aarav', 'Kids');
  assert.equal(kids.id === id, false);
  const state = async () => {
    const detail = await get(`/app/contents/${ids.Cartoon}`, token);
    return [detail.inWatchlist, detail.progress?.positionSeconds ?? null, (await get('/app/content', token)).continueWatching.length, (await get('/app/watch-history', token)).length];
  };
  assert.deepEqual(await state(), [true, 50, 1, 1]);
  await select(token, kids.id);
  assert.deepEqual(await state(), [false, null, 0, 0]);

  // The same title in two profiles.
  assert.equal((await call('POST', `/app/watchlist/${ids.Cartoon}`, { token })).status, 200);
  assert.equal((await call('PUT', `/app/watch-history/${ids.Cartoon}`, { token, payload: { positionSeconds: 10, durationSeconds: 100 } })).status, 200);
  assert.deepEqual(await state(), [true, 10, 1, 1]);
  assert.equal((await get(`/app/contents/${ids.Cartoon}/play`, token)).resumeFromSeconds, 10);
  assert.equal((await call('DELETE', '/app/watch-history', { token })).body.data.removed, 1);
  await select(token, id);
  assert.deepEqual(await state(), [true, 50, 1, 1], 'clearing the kids history leaves the main one');

  // Making a title adult later hides it from a kids list it is already in.
  await call('PATCH', `/admin/titles/${ids.Cartoon}`, { token: admin, payload: { rating: 'A' } });
  await select(token, kids.id);
  assert.deepEqual(await get('/app/watchlist', token), []);
});

test('add, edit and delete profiles; limits and errors', async t => {
  const { call, get, signIn, addProfile, select, admin } = await setup(t);
  const ids = await seed(call, admin);
  const { token, id } = await signIn('signup');

  const first = await get('/app/profiles', token);
  assert.deepEqual([first.activeProfileId, first.profileSelected, first.maxProfiles], [id, false, 5]);
  assert.deepEqual(first.items, [
    { id, name: 'Anaya', avatar: null, avatarUrl: null, type: 'Adult', maxRating: 'A', isMain: true, isActive: true, pinRequired: false },
  ]);

  const add = payload => call('POST', '/app/profiles', { token, payload });
  assert.equal((await add({ name: 'Aarav', type: 'Baby' })).body.code, 'PROFILE_TYPE_INVALID');
  assert.equal((await add({ name: 'A', type: 'Kids' })).status, 400);
  assert.equal((await add({ name: 'Aarav' })).status, 400, 'the type must be chosen');
  assert.equal((await add({ name: 'Aarav', type: 'Kids', avatar: 'nope' })).body.code, 'AVATAR_NOT_FOUND');
  const artwork = (await call('POST', '/admin/avatars', { token: admin, payload: { name: 'Pilot', status: 'Published', imageUrl: 'https://cdn.example.com/a.png' } })).body.data;
  const kids = (await add({ name: ' Aarav ', type: 'kid', avatar: artwork.id })).body.data;
  assert.deepEqual([kids.name, kids.type, kids.maxRating, kids.isMain, kids.isActive, kids.avatarUrl], ['Aarav', 'Kids', 'U/A 7+', false, false, 'https://cdn.example.com/a.png']);
  for (const name of ['Two', 'Three', 'Four']) await addProfile(token, name, 'Teen');
  assert.equal((await add({ name: 'Five', type: 'Kids' })).body.code, 'PROFILE_LIMIT_REACHED');

  // Changed or deleted Studio artwork reaches the added profiles too.
  const kidsNow = async () => (await get('/app/profiles', token)).items.find(item => item.id === kids.id);
  await call('PATCH', `/admin/avatars/${artwork.id}`, { token: admin, payload: { imageUrl: 'https://cdn.example.com/b.png' } });
  assert.equal((await kidsNow()).avatarUrl, 'https://cdn.example.com/b.png');
  await call('DELETE', `/admin/avatars/${artwork.id}`, { token: admin });
  assert.deepEqual([(await kidsNow()).avatar, (await kidsNow()).avatarUrl], [null, null]);

  const edited = await call('PUT', `/app/profiles/${kids.id}`, { token, payload: { type: 'Teen' } });
  assert.deepEqual([edited.body.data.name, edited.body.data.type], ['Aarav', 'Teen']);
  const main = await call('PUT', `/app/profiles/${id}`, { token, payload: { name: 'Mom', avatar: 'avatar-2' } });
  assert.deepEqual([main.body.data.name, main.body.data.avatar, main.body.data.type], ['Mom', 'avatar-2', 'Adult']);
  assert.equal((await get('/app/profile', token)).profile.name, 'Mom');

  assert.equal((await call('DELETE', `/app/profiles/${id}`, { token })).body.code, 'MAIN_PROFILE_REQUIRED');
  assert.equal((await select(token, '0'.repeat(24))).body.code, 'PROFILE_NOT_FOUND');

  // Deleting the profile a device is using: that device must choose again, it does not become an adult.
  const tablet = (await signIn('login')).token;
  await select(tablet, kids.id);
  await call('POST', `/app/watchlist/${ids.Cartoon}`, { token: tablet });
  assert.equal(await Watchlist.countDocuments(), 1);
  assert.equal((await call('DELETE', `/app/profiles/${kids.id}`, { token })).status, 200);
  assert.equal(await Watchlist.countDocuments(), 0);
  for (const url of ['/app/content', '/app/search', '/app/watchlist', '/app/notifications', '/app/banners']) {
    const response = await call('GET', url, { token: tablet });
    assert.deepEqual([response.status, response.body.code], [403, 'PROFILE_REQUIRED'], url);
  }
  assert.equal((await get('/app/profiles', tablet)).activeProfileId, null);
  assert.equal((await select(tablet, id)).status, 200);
  assert.equal((await get('/app/contents', tablet)).total, SEEN.Adult.length);

  // Another account cannot use these profiles; deleting the account removes every profile's rows.
  await call('POST', `/app/watchlist/${ids.Cartoon}`, { token: tablet });
  assert.equal((await call('DELETE', '/app/account', { token })).status, 200);
  assert.deepEqual([await AppUser.countDocuments(), await Watchlist.countDocuments()], [0, 0]);
});

test('the selected profile is per device and survives a token refresh', async t => {
  const { call, get, signIn, addProfile, select, admin } = await setup(t);
  await seed(call, admin);
  const phone = await signIn('signup');
  const kids = await addProfile(phone.token, 'Aarav', 'Kids');
  const tablet = await signIn('login');
  await select(tablet.token, kids.id);
  assert.equal((await get('/app/contents', tablet.token)).total, 2);
  assert.equal((await get('/app/contents', phone.token)).total, SEEN.Adult.length);

  const refreshed = await call('POST', '/app/auth/refresh-token', { headers: { cookie: tablet.cookie } });
  assert.equal((await get('/app/contents', refreshed.body.data.token)).total, 2, 'still the kids profile');
});

test('an expired token never gets the guest banners', async t => {
  const { call, signIn, addProfile, select, admin, advance } = await setup(t);
  await seed(call, admin);
  const { token } = await signIn('signup');
  await select(token, (await addProfile(token, 'Aarav', 'Kids')).id);
  advance(7 * 24 * 60 * 60 * 1000 + 1);
  assert.equal((await call('GET', '/app/banners', { token })).body.code, 'TOKEN_EXPIRED');
  assert.equal((await call('GET', '/app/banners', { token: 'null' })).status, 200, 'not a session: a guest');
});

test('accounts set up as Kids are limited at once; Personal and Family count as Adult', async t => {
  const { call, get, signIn, admin } = await setup(t);
  await seed(call, admin);
  const { token, id } = await signIn('signup');
  for (const [stored, total] of [['Kids', 2], ['Personal', 6], ['Family', 6]]) {
    await AppUser.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { profileType: stored } });
    assert.equal((await get('/app/contents', token)).total, total, stored);
  }
  assert.equal((await get('/app/profile', token)).profile.type, 'Adult');
  const setupKids = await call('POST', '/app/auth/profile-setup', { token, payload: { avatar: 'avatar-1', fullName: 'Aarav', profileType: 'Kids' } });
  assert.equal(setupKids.body.data.profile.type, 'Kids');
  assert.equal((await get('/app/contents', token)).total, 2);
});

test('no parental PIN: a kids profile can switch and settings save, also for old app builds and old accounts', async t => {
  const { call, get, signIn, addProfile, select, admin } = await setup(t);
  await seed(call, admin);
  const { token, id } = await signIn('signup');
  const kids = await addProfile(token, 'Aarav', 'Kids');
  // An account that had the Kids Profile Lock on with a PIN.
  await AppUser.updateOne({ _id: id }, {
    $set: { 'preferences.parental': { enabled: true, allowedRating: 'U/A 13+', kidsProfileLock: true, requirePinForMature: true, pinHash: 'old-hash' } },
  });

  await select(token, kids.id);
  assert.deepEqual((await get('/app/profiles', token)).items.map(item => item.pinRequired), [false, false]);
  assert.equal((await call('POST', '/app/profiles', { token, payload: { name: 'Diya', type: 'Teen' } })).status, 201);
  assert.equal((await select(token, id)).status, 200);

  // The rating limit still works; there is no PIN that opens a title above it.
  const custody = (await get('/app/search?q=Custody', token)).items[0].id;
  const blocked = await call('GET', `/app/contents/${custody}/play`, { token, headers: { 'x-parental-pin': '4321' } });
  assert.deepEqual([blocked.status, blocked.body.code], [403, 'CONTENT_RESTRICTED']);

  // An old build still sends the PIN fields: they are ignored, the rest is saved.
  const saved = await call('PUT', '/app/preferences/parental', { token, payload: { allowedRating: 'A', requirePinForMature: true, kidsProfileLock: true, pin: '1234' } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(saved.body.data.parental, { enabled: true, allowedRating: 'A', requirePinForMature: false, kidsProfileLock: false, pinSet: false });
  assert.equal((await call('GET', `/app/contents/${custody}/play`, { token })).status, 200);
});
