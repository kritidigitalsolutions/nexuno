import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMemoryAuthStore, createMongoAuthStore } from '../src/storage/authStore.js';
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
  const sent = [];
  const otpSender = { send: async message => void sent.push(message) };
  const authServices = createAuthServices({ store: createMongoAuthStore(), config, otpSender, now });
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
  return { call, get, signIn, addProfile, select, admin, sent, advance: ms => (clock += ms) };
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

/** Main Adult profile plus Aarav (Kids), Diya (Teen) and Rohan (Adult); no PIN yet. */
async function family(t) {
  const context = await setup(t);
  const { call, get, signIn, addProfile, select } = context;
  const { token, id } = await signIn('signup');
  const kids = await addProfile(token, 'Aarav', 'Kids');
  const teen = await addProfile(token, 'Diya', 'Teen');
  const adult = await addProfile(token, 'Rohan', 'Adult');
  const withPin = pin => (pin === undefined ? {} : { 'x-parental-pin': pin });
  /** `[status, code]` of a call, with the PIN header when given. */
  const answer = async (method, url, payload, pin) => {
    const { status, body } = await call(method, url, { token, payload, headers: withPin(pin) });
    return body.code ? [status, body.code] : [status];
  };
  const pick = (profileId, pin) => answer('POST', `/app/profiles/${profileId}/select`, undefined, pin);
  const parental = (payload, pin) => answer('PUT', '/app/preferences/parental', payload, pin);
  const lock = async (pin = '1234') => assert.deepEqual(await parental({ enabled: true, kidsProfileLock: true, pin }), [200]);
  const list = () => get('/app/profiles', token);
  return { ...context, token, id, kids, teen, adult, answer, pick, parental, lock, list, select };
}

test('switching: only going from a Kids or Teen profile to an Adult one needs the PIN', async t => {
  const { call, token, id, kids, teen, adult, pick, lock, list } = await family(t);
  const order = [id, kids.id, teen.id, adult.id];
  const before = await list();
  assert.deepEqual([before.pinConfigured, before.kidsProfileLock], [false, false]);
  // Without a PIN every switch is free.
  for (const from of order) {
    for (const to of order) {
      assert.deepEqual(await pick(from), [200]);
      assert.deepEqual(await pick(to), [200]);
    }
    assert.deepEqual((await list()).items.map(item => item.pinRequired), [false, false, false, false]);
  }

  assert.deepEqual(await pick(id), [200]);
  await lock();
  for (const [from, child] of [[id, false], [adult.id, false], [kids.id, true], [teen.id, true]]) {
    for (const to of order) {
      assert.deepEqual(await pick(from, '1234'), [200]);
      const seen = await list();
      assert.deepEqual([seen.pinConfigured, seen.kidsProfileLock, seen.activeProfileId], [true, true, from]);
      assert.deepEqual(seen.items.map(item => item.pinRequired), [child, false, false, child]);
      const needed = child && [id, adult.id].includes(to);
      assert.deepEqual(await pick(to), needed ? [403, 'PARENTAL_PIN_REQUIRED'] : [200]);
      if (needed) assert.equal((await list()).activeProfileId, from, 'a refused switch changes nothing');
    }
  }

  await pick(kids.id);
  const asked = await call('POST', `/app/profiles/${id}/select`, { token });
  assert.deepEqual(asked.body, { success: false, message: 'Enter your Parental PIN to continue.', code: 'PARENTAL_PIN_REQUIRED' });
  const wrong = await call('POST', `/app/profiles/${id}/select`, { token, headers: { 'x-parental-pin': '9999' } });
  assert.deepEqual([wrong.status, wrong.body], [403, { success: false, message: 'Incorrect PIN.', code: 'PARENTAL_PIN_INVALID' }]);
  assert.deepEqual(await pick(id, '1234'), [200]);

  // Deleting the profile in use is not a way around the PIN.
  await pick(kids.id);
  assert.equal((await call('DELETE', `/app/profiles/${kids.id}`, { token })).status, 200);
  const deleted = await list();
  assert.deepEqual([deleted.activeProfileId, deleted.items.map(item => item.pinRequired)], [null, [true, false, true]]);
  assert.deepEqual(await pick(id), [403, 'PARENTAL_PIN_REQUIRED']);
});

test('a Kids or Teen profile creates and edits Kids and Teen profiles, and an Adult one only with the PIN', async t => {
  const { call, token, id, kids, teen, adult, answer, pick, lock, list } = await family(t);
  const add = async (type, pin) => {
    const response = await call('POST', '/app/profiles', { token, payload: { name: 'New one', type }, headers: pin ? { 'x-parental-pin': pin } : {} });
    if (response.status === 201) await call('DELETE', `/app/profiles/${response.body.data.id}`, { token });
    return [response.status, response.body.code];
  };
  const edit = (profileId, payload, pin) => answer('PUT', `/app/profiles/${profileId}`, payload, pin);

  for (const locked of [false, true]) {
    await pick(id);
    if (locked) await lock();
    for (const type of ['Adult', 'Teen', 'Kids']) assert.deepEqual(await add(type), [201, undefined], `Adult creates ${type}`);
    const refused = locked ? [403, 'PARENTAL_PIN_REQUIRED'] : [403, 'ADULT_PROFILE_FORBIDDEN'];
    for (const child of [kids, teen]) {
      assert.deepEqual(await pick(child.id), [200]);
      for (const type of ['Teen', 'Kids']) assert.deepEqual(await add(type), [201, undefined], `${child.type} creates ${type}`);
      assert.deepEqual(await add('adults'), refused, `${child.type} creates Adult`);
      assert.deepEqual(await edit(child.id, { name: 'Renamed', type: child.type }), [200]);
      assert.deepEqual(await edit(child.id, { type: 'Adult' }), refused, 'itself');
      assert.deepEqual(await edit(adult.id, { name: 'Changed' }), refused);
      assert.deepEqual(await edit(id, { type: 'Kids' }), refused);
    }
  }
  assert.deepEqual((await list()).items.map(item => [item.name, item.type]), [['Anaya', 'Adult'], ['Renamed', 'Kids'], ['Renamed', 'Teen'], ['Rohan', 'Adult']]);

  // The profile in use is Teen and the lock is on.
  const asked = await call('POST', '/app/profiles', { token, payload: { name: 'Dad', type: 'Adult' } });
  assert.deepEqual(asked.body, { success: false, message: 'Parental PIN is required to create or modify an Adult profile.', code: 'PARENTAL_PIN_REQUIRED' });
  assert.deepEqual(await add('Adult', '0000'), [403, 'PARENTAL_PIN_INVALID']);
  assert.deepEqual(await add('Adult', '1234'), [201, undefined]);
  assert.deepEqual(await edit(adult.id, { name: 'Changed' }, '1234'), [200]);
});

test('without a PIN the refusal is ADULT_PROFILE_FORBIDDEN, with the message for the app', async t => {
  const { call, token, kids, pick } = await family(t);
  await pick(kids.id);
  const response = await call('POST', '/app/profiles', { token, payload: { name: 'Dad', type: 'Adult' }, headers: { 'x-parental-pin': '1234' } });
  assert.deepEqual(response.body, { success: false, message: 'Kids and Teen profiles cannot create an Adult profile.', code: 'ADULT_PROFILE_FORBIDDEN' });
});

test('an account set up as Kids gets its first Adult profile by setting a PIN first', async t => {
  const { call, signIn } = await setup(t);
  const { token } = await signIn('signup');
  const setUp = profileType => call('POST', '/app/auth/profile-setup', { token, payload: { avatar: 'avatar-1', fullName: 'Aarav', profileType } });
  const add = headers => call('POST', '/app/profiles', { token, payload: { name: 'Mom', type: 'Adult' }, headers });
  assert.equal((await setUp('Kids')).status, 200);
  assert.equal((await add()).body.code, 'ADULT_PROFILE_FORBIDDEN');
  assert.equal((await call('PUT', '/app/preferences/parental', { token, payload: { enabled: true, kidsProfileLock: true, pin: '1234' } })).status, 200);
  assert.equal((await setUp('Adult')).body.code, 'PARENTAL_PIN_REQUIRED');
  assert.equal((await add()).body.code, 'PARENTAL_PIN_REQUIRED');
  assert.equal((await add({ 'x-parental-pin': '1234' })).status, 201);
});

test('5 wrong PINs lock it for 15 minutes on every device; an Adult profile can set a new PIN', async t => {
  const { call, get, signIn, select, advance, token, id, kids, pick, parental, lock } = await family(t);
  await lock();
  await pick(kids.id);
  // A correct PIN starts the count again.
  for (let round = 0; round < 2; round += 1) {
    for (let tries = 0; tries < 4; tries += 1) assert.deepEqual(await pick(id, '0000'), [403, 'PARENTAL_PIN_INVALID']);
    assert.deepEqual(await pick(id, '1234'), [200]);
    await pick(kids.id);
  }
  // Sent at once, still only 5 are compared.
  const burst = await Promise.all(Array.from({ length: 9 }, () => pick(id, '0000')));
  assert.deepEqual(burst.map(([, code]) => code).sort(), [...Array(5).fill('PARENTAL_PIN_INVALID'), ...Array(4).fill('PARENTAL_PIN_LOCKED')]);

  // Saving other settings does not reset it.
  await call('PUT', '/app/preferences/theme', { token, payload: { theme: 'light' } });
  advance(60 * 1000);
  const locked = await call('POST', `/app/profiles/${id}/select`, { token, headers: { 'x-parental-pin': '1234' } });
  assert.deepEqual([locked.status, locked.body], [429, {
    success: false, message: 'Too many incorrect PIN attempts. Try again later.', code: 'PARENTAL_PIN_LOCKED', details: { retryAfterSeconds: 14 * 60 },
  }]);
  assert.equal(locked.headers['retry-after'], String(14 * 60));
  assert.deepEqual(await parental({ kidsProfileLock: false }, '1234'), [429, 'PARENTAL_PIN_LOCKED']);

  advance(14 * 60 * 1000);
  assert.deepEqual(await pick(id, '0000'), [403, 'PARENTAL_PIN_INVALID'], 'a new count');
  assert.deepEqual(await pick(id, '1234'), [200]);

  // Forgotten PIN: a new sign-in is in the main Adult profile, which sets a new one.
  await pick(kids.id);
  const phone = (await signIn('login')).token;
  assert.deepEqual((await get('/app/profiles', phone)).items.map(item => item.pinRequired), [false, false, false, false]);
  assert.equal((await call('PUT', '/app/preferences/parental', { token: phone, payload: { pin: '0042' } })).status, 200);
  assert.deepEqual(await pick(id, '1234'), [403, 'PARENTAL_PIN_INVALID']);
  assert.deepEqual(await pick(id, '0042'), [200]);
  assert.equal((await select(phone, id)).status, 200);
});

test('Parental Controls saves the PIN and the lock; a child cannot switch the lock off', async t => {
  const { call, get, token, id, kids, answer, pick, parental, lock, list } = await family(t);
  const state = async () => {
    const { pinConfigured, kidsProfileLock } = await list();
    return [pinConfigured, kidsProfileLock];
  };
  assert.deepEqual(await parental({ enabled: true, kidsProfileLock: true }), [400, 'PARENTAL_PIN_NOT_SET']);
  for (const pin of ['123', '12345', 'abcd']) assert.deepEqual(await parental({ enabled: true, pin }), [400, 'INVALID_PIN_FORMAT']);
  assert.deepEqual(await state(), [false, false]);

  const saved = await call('PUT', '/app/preferences/parental', { token, payload: { enabled: true, kidsProfileLock: true, pin: '1234' } });
  assert.deepEqual(saved.body.data.parental, { enabled: true, allowedRating: 'A', requirePinForMature: false, kidsProfileLock: true, pinSet: true });
  assert.deepEqual(await state(), [true, true]);
  const stored = await AppUser.findById(id).lean();
  assert.match(stored.parentalPinHash, /^\$2/);
  assert.equal(JSON.stringify([saved.body, await get('/app/preferences', token), await get('/app/profile', token), await list()]).includes(stored.parentalPinHash), false);

  // From the Kids profile every way to open the lock asks for the PIN.
  await pick(kids.id);
  const adultSetup = { avatar: 'avatar-1', fullName: 'Aarav', profileType: 'Adult' };
  for (const [method, url, payload] of [
    ['PUT', '/app/preferences/parental', { enabled: false }],
    ['PUT', '/app/preferences/parental', { kidsProfileLock: false }],
    ['PUT', '/app/preferences/parental', { pin: '5555' }],
    ['POST', '/app/auth/profile-setup', adultSetup],
  ]) {
    assert.deepEqual(await answer(method, url, payload), [403, 'PARENTAL_PIN_REQUIRED'], `${url} ${JSON.stringify(payload)}`);
  }
  assert.deepEqual(await state(), [true, true]);
  assert.deepEqual(await parental({ kidsProfileLock: false, pin: '' }, '1234'), [200], 'an empty PIN keeps the saved one');
  assert.deepEqual(await state(), [true, false]);
  assert.deepEqual(await pick(id), [200]);

  // The lock needs Parental Controls on.
  await lock();
  assert.deepEqual(await parental({ enabled: false }), [200]);
  assert.deepEqual(await state(), [true, false]);
  assert.deepEqual(await parental({ enabled: true }), [200]);
  assert.deepEqual(await state(), [true, true], 'the PIN and the lock are kept');
});

test('a PIN saved before it was removed asks for a new one, and a PIN never opens a title above the allowed rating', async t => {
  const { call, get, signIn, addProfile, select, admin } = await setup(t);
  await seed(call, admin);
  const { token, id } = await signIn('signup');
  const kids = await addProfile(token, 'Aarav', 'Kids');
  await AppUser.updateOne({ _id: id }, {
    $set: { 'preferences.parental': { enabled: true, allowedRating: 'U/A 13+', kidsProfileLock: true, requirePinForMature: true, pinHash: 'old-hash' } },
  });
  const { pinConfigured, kidsProfileLock } = await get('/app/profiles', token);
  assert.deepEqual([pinConfigured, kidsProfileLock], [false, false]);
  await select(token, kids.id);
  assert.equal((await select(token, id)).status, 200);

  await call('PUT', '/app/preferences/parental', { token, payload: { enabled: true, kidsProfileLock: true, pin: '1234' } });
  const custody = (await get('/app/search?q=Custody', token)).items[0].id;
  const blocked = await call('GET', `/app/contents/${custody}/play`, { token, headers: { 'x-parental-pin': '1234' } });
  assert.deepEqual([blocked.status, blocked.body.code], [403, 'CONTENT_RESTRICTED']);
  await call('PUT', '/app/preferences/parental', { token, payload: { allowedRating: 'A' } });
  assert.equal((await call('GET', `/app/contents/${custody}/play`, { token })).status, 200);
});

const FORGOT = '/app/preferences/parental/forgot-pin';
const RESET = '/app/preferences/parental/reset-pin';

test('forgot PIN: a code to the account sets a new PIN, also from a Kids profile and while the PIN is locked', async t => {
  const { call, token, id, kids, answer, pick, lock, list, sent } = await family(t);
  assert.deepEqual(await answer('POST', FORGOT), [400, 'PARENTAL_PIN_NOT_SET']);
  assert.deepEqual(await answer('POST', RESET, { otp: '000000', pin: '5678' }), [400, 'PARENTAL_PIN_NOT_SET']);
  await lock();
  await pick(kids.id);
  for (let tries = 0; tries < 5; tries += 1) await pick(id, '0000');
  assert.deepEqual(await pick(id, '1234'), [429, 'PARENTAL_PIN_LOCKED']);
  assert.deepEqual(await answer('POST', RESET, { otp: '000000', pin: '5678' }), [404, 'OTP_NOT_FOUND']);

  sent.length = 0;
  const forgot = await call('POST', FORGOT, { token });
  assert.equal(forgot.status, 200, JSON.stringify(forgot.body));
  const { devOtp, ...data } = forgot.body.data;
  assert.equal(forgot.body.message, 'We sent a code to +91 ******3210.');
  assert.deepEqual(data, { channel: 'mobile', destination: '+91 ******3210', channels: ['mobile'], otpLength: 6, expiresInSeconds: 300, resendAfterSeconds: 30 });
  assert.deepEqual(sent, [{ channel: 'mobile', destination: '+919876543210', purpose: 'parental_pin', otp: devOtp }]);
  assert.deepEqual(await answer('POST', FORGOT), [429, 'OTP_RESEND_TOO_SOON']);

  // It is not a sign-in code.
  const contact = { countryCode: '+91', mobile: '9876543210' };
  assert.equal((await call('POST', '/app/auth/verify-otp', { payload: { ...contact, otp: devOtp } })).body.code, 'OTP_NOT_FOUND');

  assert.deepEqual(await answer('POST', RESET, { otp: devOtp, pin: '12' }), [400, 'INVALID_PIN_FORMAT']);
  assert.deepEqual(await answer('POST', RESET, { otp: devOtp }), [400, 'VALIDATION_ERROR']);
  const wrong = await call('POST', RESET, { token, payload: { otp: devOtp === '111111' ? '222222' : '111111', pin: '5678' } });
  assert.deepEqual([wrong.status, wrong.body.code, wrong.body.details], [400, 'OTP_INVALID', { attemptsRemaining: 4 }], 'a badly typed PIN used no try');
  const reset = await call('POST', RESET, { token, payload: { otp: devOtp, pin: '5678' } });
  assert.deepEqual([reset.status, reset.body], [200, { success: true, message: 'Your Parental PIN has been changed.', data: { pinConfigured: true, kidsProfileLock: true } }]);
  assert.equal((await list()).activeProfileId, kids.id, 'still the Kids profile');
  assert.deepEqual(await answer('POST', RESET, { otp: devOtp, pin: '9999' }), [404, 'OTP_NOT_FOUND'], 'a code works once');

  assert.deepEqual(await pick(id), [403, 'PARENTAL_PIN_REQUIRED']);
  assert.deepEqual(await pick(id, '1234'), [403, 'PARENTAL_PIN_INVALID']);
  assert.deepEqual(await pick(id, '5678'), [200]);
});

test('forgot PIN: by email too; wrong and old codes are refused; only a signed-in account can ask', async t => {
  const { call, token, answer, lock, advance, sent } = await family(t);
  await lock();
  assert.deepEqual(await answer('POST', FORGOT, { channel: 'email' }), [400, 'OTP_CHANNEL_UNAVAILABLE']);
  assert.equal((await call('PUT', '/app/profile', { token, payload: { email: 'anaya@gmail.com' } })).status, 200);
  const byEmail = (await call('POST', FORGOT, { token, payload: { channel: 'email' } })).body.data;
  assert.deepEqual([byEmail.channel, byEmail.destination, byEmail.channels], ['email', 'a***@gmail.com', ['mobile', 'email']]);
  assert.equal(sent.at(-1).destination, 'anaya@gmail.com');

  const bad = byEmail.devOtp === '111111' ? '222222' : '111111';
  for (let tries = 0; tries < 5; tries += 1) assert.deepEqual(await answer('POST', RESET, { otp: bad, pin: '5678' }), [400, 'OTP_INVALID']);
  assert.deepEqual(await answer('POST', RESET, { otp: byEmail.devOtp, pin: '5678' }), [429, 'OTP_TOO_MANY_ATTEMPTS']);

  advance(31 * 1000);
  const again = (await call('POST', FORGOT, { token, payload: { channel: 'email' } })).body.data;
  advance(5 * 60 * 1000);
  assert.deepEqual(await answer('POST', RESET, { otp: again.devOtp, pin: '5678' }), [400, 'OTP_EXPIRED']);
  for (const url of [FORGOT, RESET]) assert.equal((await call('POST', url, { payload: { otp: '111111', pin: '5678' } })).status, 401);
});

test('with the lock on, a child cannot move the Forgot PIN code to another number or email', async t => {
  const { call, get, token, kids, answer, pick, lock } = await family(t);
  await lock();
  await pick(kids.id);
  for (const payload of [{ email: 'kid@gmail.com' }, { mobile: '9999999999' }]) {
    assert.deepEqual(await answer('PUT', '/app/profile', payload), [403, 'PARENTAL_PIN_REQUIRED']);
  }
  const { email, mobile } = await get('/app/profile', token);
  assert.deepEqual([email, mobile], [null, '9876543210']);
  // The same number sent again, and other fields, are not a change of contact.
  assert.equal((await call('PUT', '/app/profile', { token, payload: { fullName: 'Anaya Sharma', countryCode: '+91', mobile: '+91 98765-43210' } })).status, 200);
  assert.deepEqual(await answer('PUT', '/app/profile', { email: 'mom@gmail.com' }, '1234'), [200]);
});

test('the PIN try counter of the local file store works like the MongoDB one', async () => {
  let clock = 0;
  const store = createMemoryAuthStore({ now: () => clock });
  const { id } = await store.createUser({ accountId: 'BHY-1' });
  const attempt = async () => (await store.takePinAttempt(id, 2, new Date(clock)))?.parentalPinAttempts ?? null;
  assert.deepEqual([await attempt(), await attempt(), await attempt()], [1, 2, null]);
  await store.updateUser(id, { parentalPinLockedUntil: new Date(1000) });
  clock = 999;
  assert.equal(await attempt(), null);
  clock = 1000;
  assert.deepEqual([await attempt(), await attempt(), await attempt()], [1, 2, null]);
});
