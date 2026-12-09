import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';
import { createMongoActivityTracker } from '../src/services/activityService.js';
import { AppUser } from '../src/models/AppUser.js';
import { UserLoginLog } from '../src/models/UserLoginLog.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };
const PASSWORD = 'Bhiyu@123';
const JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256-signing';
const https = url => ({ kind: 'url', url });
const video = url => ({ kind: 'url', url, format: 'hls' });

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_test'));
});
test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

/** App over MongoDB (in-memory), with a controllable clock and optional Razorpay config. */
async function setup(t, { config = {}, fetchImpl } = {}) {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  let clock = Date.now();
  const now = () => clock;
  const fullConfig = { jwtSecret: JWT_SECRET, exposeDevOtp: true, ...config };
  const authServices = createAuthServices({
    store: createMongoAuthStore(),
    config: fullConfig,
    otpSender: { send: async () => {} },
    activity: createMongoActivityTracker({ now, logger: { warn() {} } }),
    now,
  });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const contentServices = createContentServices({ config: fullConfig, authServices, fetchImpl, now });
  const app = await buildApp({ config: fullConfig, authServices, contentServices, getDbStatus: () => 'connected' });
  t.after(() => app.close());

  const call = async (method, url, { payload, token, headers = {} } = {}) => {
    const response = await app.inject({
      method,
      url,
      payload,
      headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    return { status: response.statusCode, body: response.json() };
  };

  let counter = 0;
  async function signUp(name = 'Anaya') {
    counter += 1;
    const contact = { countryCode: '+91', mobile: `98765${String(43210 + counter).padStart(5, '0')}` };
    const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: name, ...contact } });
    const verified = await call('POST', '/api/app/auth/verify-otp', {
      payload: { purpose: 'signup', ...contact, otp: sent.body.data.devOtp },
    });
    const registered = await call('POST', '/api/app/auth/register', {
      payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD, confirmPassword: PASSWORD },
    });
    assert.equal(registered.status, 201, JSON.stringify(registered.body));
    return { ...registered.body.data, contact };
  }

  const admin = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).body.data.token;
  return { app, call, signUp, admin, advance: ms => (clock += ms), now };
}

/** A category, a free film, a subscription series with two episodes, an A-rated film and a plan. */
async function seedCatalog(call, admin) {
  const movies = (await call('POST', '/api/admin/categories', { token: admin, payload: { name: 'Movies' } })).body.data;
  const series = (await call('POST', '/api/admin/categories', { token: admin, payload: { name: 'Web Series' } })).body.data;
  const published = {
    status: 'Published',
    genre: 'Thriller, Drama',
    synopsis: 'A gripping story.',
    releaseDate: '2026-01-10',
    rating: 'U/A 13+',
    language: 'Hindi',
    assets: { poster: https('https://cdn.example.com/p.jpg'), thumbnail: https('https://cdn.example.com/t.jpg') },
  };
  const create = async payload => {
    const response = await call('POST', '/api/admin/titles', { token: admin, payload });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.data;
  };
  const film = await create({
    ...published,
    name: 'Tiranga',
    type: 'Film',
    runtime: 120,
    access: 'Free',
    featured: true,
    cast: 'Vicky Kaushal, Sara Ali Khan',
    categoryId: movies.id,
    assets: { ...published.assets, main: video('https://cdn.example.com/tiranga.m3u8'), trailer: video('https://cdn.example.com/trailer.m3u8') },
  });
  const show = await create({
    ...published,
    name: 'Squid Game',
    type: 'Series',
    access: 'Subscription',
    categoryId: series.id,
    episodes: [
      { id: 'local-1', season: 1, number: 1, name: 'The Beginning', runtime: 37, video: video('https://cdn.example.com/s1e1.m3u8') },
      { id: 'local-2', season: 1, number: 2, name: 'Hell', runtime: 40, video: video('https://cdn.example.com/s1e2.m3u8') },
    ],
  });
  const mature = await create({
    ...published,
    name: 'Custody',
    type: 'Film',
    runtime: 110,
    rating: 'A',
    access: 'Free',
    categoryId: movies.id,
    assets: { ...published.assets, main: video('https://cdn.example.com/custody.m3u8') },
  });
  const plan = (
    await call('POST', '/api/admin/plans', {
      token: admin,
      payload: { name: 'Premium', amount: 299, cycle: 'Monthly', quality: '1080p', screens: 2, devices: 3, downloads: true },
    })
  ).body.data;
  return { movies, series, film, show, mature, plan };
}

test('JWT access tokens carry { id, role }; roles are separated; logins are logged', async t => {
  const { call, signUp, admin } = await setup(t);
  const user = await signUp();

  const [, payload] = user.token.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  assert.equal(claims.role, 'USER');
  assert.equal(claims.id, user.user.id);
  assert.ok(claims.exp > claims.iat);

  assert.equal((await call('GET', '/api/admin/titles', { token: user.token })).status, 401, 'user JWT must not open admin APIs');
  assert.equal((await call('GET', '/api/app/home', { token: admin })).status, 401, 'admin JWT must not open app APIs');
  assert.equal((await call('GET', '/api/app/home', { token: `${user.token}x` })).status, 401);

  const forged = `${user.token.split('.').slice(0, 2).join('.')}.${createHmac('sha256', 'other').update('x').digest('base64url')}`;
  assert.equal((await call('GET', '/api/app/profile', { token: forged })).status, 401);

  await new Promise(resolve => setTimeout(resolve, 50));
  const stored = await AppUser.findById(user.user.id).lean();
  assert.equal(stored.loginCount, 1);
  assert.match(stored.passwordHash, /^\$2[aby]\$12\$/);
  assert.equal(await UserLoginLog.countDocuments({ userId: user.user.id, event: 'signup' }), 1);

  await call('POST', '/api/app/auth/logout', { token: user.token });
  assert.equal((await call('GET', '/api/app/profile', { token: user.token })).status, 401, 'logout ends the JWT');
});

test('Studio Panel titles: draft, release checks, If-Match, categories order', async t => {
  const { call, admin } = await setup(t);

  const draft = await call('POST', '/api/admin/titles', { token: admin, payload: { name: 'Untitled draft' } });
  assert.equal(draft.status, 201);
  assert.equal(draft.body.data.status, 'Draft');
  assert.equal(draft.body.data.etag, '"v0"');

  const notReady = await call('PATCH', `/api/admin/titles/${draft.body.data.id}`, {
    token: admin,
    payload: { status: 'Published' },
  });
  assert.equal(notReady.status, 400, JSON.stringify(notReady.body));
  assert.equal(notReady.body.code, 'TITLE_NOT_READY');
  assert.equal(notReady.body.details.section, 'Details');

  const renamed = await call('PATCH', `/api/admin/titles/${draft.body.data.id}`, {
    token: admin,
    headers: { 'if-match': '"v0"' },
    payload: { name: 'Renamed draft' },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.data.etag, '"v1"');
  const stale = await call('PATCH', `/api/admin/titles/${draft.body.data.id}`, {
    token: admin,
    headers: { 'if-match': '"v0"' },
    payload: { name: 'Lost update' },
  });
  assert.equal(stale.status, 412);
  assert.equal(stale.body.code, 'CONTENT_CONFLICT');

  const { movies, series, show } = await seedCatalog(call, admin);
  assert.equal(show.episodes.length, 2);
  assert.match(show.episodes[0].id, /^[a-f0-9]{24}$/);

  // Swap the two episode numbers: ids stay, unique index does not trip.
  const [first, second] = show.episodes;
  const swapped = await call('PATCH', `/api/admin/titles/${show.id}`, {
    token: admin,
    payload: { episodes: [{ ...first, number: 2 }, { ...second, number: 1 }] },
  });
  assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
  assert.deepEqual(swapped.body.data.episodes.map(item => [item.id, item.number]), [[second.id, 1], [first.id, 2]]);

  const order = await call('PUT', '/api/admin/categories/order', { token: admin, payload: { categoryIds: [series.id, movies.id] } });
  assert.equal(order.status, 200);
  assert.deepEqual(order.body.data.map(item => [item.name, item.order]), [['Web Series', 1], ['Movies', 2]]);
  const partial = await call('PUT', '/api/admin/categories/order', { token: admin, payload: { categoryIds: [series.id] } });
  assert.equal(partial.status, 400);

  const duplicate = await call('POST', '/api/admin/categories', { token: admin, payload: { name: 'Movies' } });
  assert.equal(duplicate.status, 409);
});

test('app catalog: home, browse, details, episodes, similar, search; drafts and future titles stay hidden', async t => {
  const { call, signUp, admin, now } = await setup(t);
  const { film, show, movies } = await seedCatalog(call, admin);
  await call('POST', '/api/admin/titles', { token: admin, payload: { name: 'Secret draft' } });
  await call('POST', '/api/admin/titles', {
    token: admin,
    payload: {
      name: 'Coming soon',
      status: 'Scheduled',
      publishAt: new Date(now() + 86_400_000).toISOString(),
      genre: 'Drama',
      synopsis: 'Soon.',
      releaseDate: '2026-12-31',
      rating: 'U',
      runtime: 90,
      assets: { main: video('https://cdn.example.com/x.m3u8'), poster: https('https://cdn.example.com/p.jpg'), thumbnail: https('https://cdn.example.com/t.jpg') },
    },
  });
  const { token } = await signUp();

  const home = await call('GET', '/api/app/home', { token });
  assert.equal(home.status, 200);
  assert.deepEqual(home.body.data.categories.map(item => item.slug), ['movies', 'web-series']);
  assert.deepEqual(home.body.data.banners.map(item => item.title), ['Tiranga']);
  assert.equal(home.body.data.banners[0].trailer.format, 'hls');
  assert.equal(home.body.data.trending.length, 3);
  assert.ok(!JSON.stringify(home.body).includes('Secret draft'));
  assert.ok(!JSON.stringify(home.body).includes('Coming soon'));

  const tab = await call('GET', '/api/app/home?category=web-series', { token });
  assert.deepEqual(tab.body.data.trending.map(item => item.title), ['Squid Game']);

  const browse = await call('GET', `/api/app/contents?category=${movies.slug}&sort=title`, { token });
  assert.deepEqual(browse.body.data.items.map(item => item.title), ['Custody', 'Tiranga']);
  assert.equal(browse.body.data.total, 2);

  const detail = await call('GET', `/api/app/contents/${show.slug}`, { token });
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.data.seasons, [{ seasonNumber: 1, episodeCount: 2 }]);
  assert.equal(detail.body.data.locked, true);
  assert.equal(detail.body.data.inWatchlist, false);
  assert.equal(detail.body.data.video, undefined, 'details never expose the stream URL');

  const episodes = await call('GET', `/api/app/contents/${show.id}/episodes?season=1`, { token });
  assert.deepEqual(episodes.body.data.map(item => item.title), ['The Beginning', 'Hell']);

  const similar = await call('GET', `/api/app/contents/${film.id}/similar`, { token });
  assert.ok(similar.body.data.every(item => item.id !== film.id));

  const byCast = await call('GET', '/api/app/search?q=vicky', { token });
  assert.deepEqual(byCast.body.data.items.map(item => item.title), ['Tiranga']);
  const suggestions = await call('GET', '/api/app/search', { token });
  assert.equal(suggestions.body.data.items.length, 3);

  assert.equal((await call('GET', '/api/app/contents/does-not-exist', { token })).status, 404);
});

test('subscription: play needs a plan, dev checkout activates it, billing lists it, downloads follow the plan', async t => {
  const { call, signUp, admin } = await setup(t);
  const { film, show, plan } = await seedCatalog(call, admin);
  const { token } = await signUp();

  const free = await call('GET', `/api/app/contents/${film.id}/play`, { token });
  assert.equal(free.status, 200, JSON.stringify(free.body));
  assert.equal(free.body.data.video.url, 'https://cdn.example.com/tiranga.m3u8');

  const locked = await call('GET', `/api/app/contents/${show.id}/play`, { token });
  assert.equal(locked.status, 403);
  assert.equal(locked.body.code, 'SUBSCRIPTION_REQUIRED');

  const plans = await call('GET', '/api/app/plans', { token });
  assert.deepEqual(plans.body.data.map(item => item.name), ['Premium']);

  const quote = await call('GET', `/api/app/plans/${plan.id}/quote`, { token });
  assert.deepEqual([quote.body.data.amount, quote.body.data.taxAmount, quote.body.data.totalAmount], [299, 53.82, 352.82]);

  const checkout = await call('POST', '/api/app/subscription/checkout', { token, payload: { planId: plan.id, paymentMethod: 'upi' } });
  assert.equal(checkout.status, 200);
  assert.equal(checkout.body.data.gateway, 'dev');

  const verified = await call('POST', '/api/app/subscription/verify', { token, payload: { subscriptionId: checkout.body.data.subscriptionId } });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  assert.equal(verified.body.data.status, 'active');
  const again = await call('POST', '/api/app/subscription/verify', { token, payload: { subscriptionId: checkout.body.data.subscriptionId } });
  assert.equal(again.status, 409);

  const current = await call('GET', '/api/app/subscription', { token });
  assert.equal(current.body.data.plan.name, 'Premium');
  assert.ok(current.body.data.subscription.nextBillingDate);

  const play = await call('GET', `/api/app/contents/${show.id}/play`, { token });
  assert.equal(play.status, 200);
  assert.equal(play.body.data.episode.title, 'The Beginning');
  assert.equal(play.body.data.nextEpisode.title, 'Hell');

  const download = await call('GET', `/api/app/contents/${film.id}/download`, { token });
  assert.equal(download.status, 200);

  const billing = await call('GET', '/api/app/billing', { token });
  assert.equal(billing.body.data.totalPaid, 352.82);
  assert.equal(billing.body.data.transactions[0].status, 'paid');
  assert.match(billing.body.data.transactions[0].invoiceNumber, /^BHY/);

  // A plan without downloads.
  const basic = (await call('POST', '/api/admin/plans', { token: admin, payload: { name: 'Basic', amount: 149, downloads: false } })).body.data;
  const users = await call('GET', '/api/admin/users', { token: admin });
  const viewer = users.body.data.items[0];
  assert.equal(viewer.plan, 'Premium');
  const granted = await call('POST', '/api/admin/subscriptions', { token: admin, payload: { userId: viewer.id, planId: basic.id } });
  assert.equal(granted.status, 201);
  const noDownloads = await call('GET', `/api/app/contents/${film.id}/download`, { token });
  assert.equal(noDownloads.status, 403);
  assert.equal(noDownloads.body.code, 'DOWNLOADS_NOT_INCLUDED');

  const history = await call('GET', `/api/admin/subscriptions?userId=${viewer.id}`, { token: admin });
  assert.deepEqual(history.body.data.map(item => item.state).sort(), ['Active', 'Canceled']);
});

test('Razorpay checkout creates an order and only a valid signature activates the plan', async t => {
  const razorpay = { keyId: 'rzp_test_key', keySecret: 'rzp_test_secret' };
  const orders = [];
  const fetchImpl = async (url, init) => {
    orders.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
    return { ok: true, json: async () => ({ id: 'order_123', amount: JSON.parse(init.body).amount, currency: 'INR' }) };
  };
  const { call, signUp, admin } = await setup(t, { config: { razorpay }, fetchImpl });
  const { plan } = await seedCatalog(call, admin);
  const { token } = await signUp();

  const checkout = await call('POST', '/api/app/subscription/checkout', { token, payload: { planId: plan.id, paymentMethod: 'card' } });
  assert.equal(checkout.body.data.gateway, 'razorpay');
  assert.deepEqual(checkout.body.data.razorpay, { keyId: 'rzp_test_key', orderId: 'order_123', amount: 35282, currency: 'INR' });
  assert.equal(orders[0].url, 'https://api.razorpay.com/v1/orders');
  assert.equal(orders[0].auth, `Basic ${Buffer.from('rzp_test_key:rzp_test_secret').toString('base64')}`);

  const { subscriptionId } = checkout.body.data;
  const bad = await call('POST', '/api/app/subscription/verify', {
    token,
    payload: { subscriptionId, razorpayOrderId: 'order_123', razorpayPaymentId: 'pay_1', razorpaySignature: 'forged' },
  });
  assert.equal(bad.status, 402);
  assert.equal(bad.body.code, 'PAYMENT_VERIFICATION_FAILED');

  const second = await call('POST', '/api/app/subscription/checkout', { token, payload: { planId: plan.id } });
  const signature = createHmac('sha256', razorpay.keySecret).update('order_123|pay_2').digest('hex');
  const good = await call('POST', '/api/app/subscription/verify', {
    token,
    payload: { subscriptionId: second.body.data.subscriptionId, razorpayOrderId: 'order_123', razorpayPaymentId: 'pay_2', razorpaySignature: signature },
  });
  assert.equal(good.status, 200, JSON.stringify(good.body));
  assert.equal(good.body.data.status, 'active');

  const billing = await call('GET', '/api/app/billing', { token });
  assert.deepEqual(billing.body.data.transactions.map(item => item.status), ['paid', 'failed']);
});

test('My List, Continue Watching and Watch History', async t => {
  const { call, signUp, admin, advance } = await setup(t);
  const { film, show, plan } = await seedCatalog(call, admin);
  const { token } = await signUp();
  const checkout = await call('POST', '/api/app/subscription/checkout', { token, payload: { planId: plan.id } });
  await call('POST', '/api/app/subscription/verify', { token, payload: { subscriptionId: checkout.body.data.subscriptionId } });

  assert.equal((await call('POST', `/api/app/watchlist/${film.id}`, { token })).status, 200);
  assert.equal((await call('POST', `/api/app/watchlist/${film.id}`, { token })).status, 200, 'adding twice is fine');
  assert.deepEqual((await call('GET', '/api/app/watchlist', { token })).body.data.map(item => item.title), ['Tiranga']);
  assert.equal((await call('GET', `/api/app/contents/${film.id}`, { token })).body.data.inWatchlist, true);
  await call('DELETE', `/api/app/watchlist/${film.id}`, { token });
  assert.deepEqual((await call('GET', '/api/app/watchlist', { token })).body.data, []);

  const needsEpisode = await call('PUT', `/api/app/watch-history/${show.id}`, { token, payload: { positionSeconds: 10, durationSeconds: 100 } });
  assert.equal(needsEpisode.status, 400);
  assert.equal(needsEpisode.body.code, 'EPISODE_REQUIRED');

  const episodeId = show.episodes[1].id;
  const saved = await call('PUT', `/api/app/watch-history/${show.id}`, {
    token,
    payload: { episodeId, positionSeconds: 600, durationSeconds: 2400 },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data.completed, false);
  advance(60_000);
  await call('PUT', `/api/app/watch-history/${film.id}`, { token, payload: { positionSeconds: 7000, durationSeconds: 7200 } });

  const home = await call('GET', '/api/app/home', { token });
  assert.deepEqual(home.body.data.continueWatching.map(item => [item.title, item.progress.positionSeconds]), [['Squid Game', 600]]);

  const resume = await call('GET', `/api/app/contents/${show.id}/play?episodeId=${episodeId}`, { token });
  assert.equal(resume.body.data.resumeFromSeconds, 600);

  const history = await call('GET', '/api/app/watch-history', { token });
  assert.deepEqual(history.body.data.map(item => [item.title, item.completed]), [['Tiranga', true], ['Squid Game', false]]);
  assert.equal(history.body.data[1].episode.id, episodeId);

  await call('DELETE', `/api/app/watch-history/${film.id}`, { token });
  assert.equal((await call('GET', '/api/app/watch-history', { token })).body.data.length, 1);
  assert.equal((await call('DELETE', '/api/app/watch-history', { token })).body.data.removed, 1);
});

test('notifications: audience, filters, read state', async t => {
  const { call, signUp, admin } = await setup(t);
  const { plan } = await seedCatalog(call, admin);
  const { token } = await signUp();

  const everyone = await call('POST', '/api/admin/notifications', {
    token: admin,
    payload: { name: 'New movie released', message: 'Watch now.', type: 'New Releases', audience: 'All users', state: 'Published' },
  });
  assert.equal(everyone.status, 201);
  assert.equal(everyone.body.data.state, 'Published');
  await call('POST', '/api/admin/notifications', {
    token: admin,
    payload: { name: 'Members offer', message: 'For members.', type: 'Offers', audience: 'Subscribers', state: 'Published' },
  });
  await call('POST', '/api/admin/notifications', { token: admin, payload: { name: 'Draft', message: 'Not yet.' } });

  let list = await call('GET', '/api/app/notifications', { token });
  assert.deepEqual(list.body.data.items.map(item => item.title), ['New movie released']);
  assert.equal(list.body.data.unreadCount, 1);

  const checkout = await call('POST', '/api/app/subscription/checkout', { token, payload: { planId: plan.id } });
  await call('POST', '/api/app/subscription/verify', { token, payload: { subscriptionId: checkout.body.data.subscriptionId } });
  list = await call('GET', '/api/app/notifications', { token });
  assert.equal(list.body.data.items.length, 2);

  const offers = await call('GET', '/api/app/notifications?type=offers', { token });
  assert.deepEqual(offers.body.data.items.map(item => item.title), ['Members offer']);

  await call('POST', `/api/app/notifications/${everyone.body.data.id}/read`, { token });
  list = await call('GET', '/api/app/notifications', { token });
  assert.equal(list.body.data.unreadCount, 1);
  assert.equal((await call('POST', '/api/app/notifications/read-all', { token })).body.data.marked, 2);
  assert.equal((await call('GET', '/api/app/notifications', { token })).body.data.unreadCount, 0);
});

test('preferences and parental PIN control playback of mature titles', async t => {
  const { call, signUp, admin } = await setup(t);
  const { mature, film } = await seedCatalog(call, admin);
  const { token } = await signUp();

  const defaults = await call('GET', '/api/app/preferences', { token });
  assert.equal(defaults.body.data.playback.videoQuality, 'Auto');
  assert.equal(defaults.body.data.parental.pinSet, false);

  const playback = await call('PUT', '/api/app/preferences/playback', { token, payload: { videoQuality: '1080p', skipIntro: false } });
  assert.equal(playback.body.data.playback.videoQuality, '1080p');
  assert.equal(playback.body.data.playback.skipIntro, false);
  assert.equal(playback.body.data.playback.autoplayNextEpisode, true);

  const language = await call('PUT', '/api/app/preferences/language', { token, payload: { contentLanguages: ['Tamil', 'Hindi'] } });
  assert.deepEqual(language.body.data.language.contentLanguages, ['Tamil', 'Hindi']);
  assert.equal((await call('PUT', '/api/app/preferences/language', { token, payload: { appLanguage: 'Klingon' } })).status, 400);

  const noPin = await call('PUT', '/api/app/preferences/parental', { token, payload: { enabled: true, requirePinForMature: true } });
  assert.equal(noPin.status, 400);
  assert.equal(noPin.body.code, 'PARENTAL_PIN_NOT_SET');

  const parental = await call('PUT', '/api/app/preferences/parental', {
    token,
    payload: { enabled: true, requirePinForMature: true, allowedRating: 'U/A 13+', pin: '4321' },
  });
  assert.equal(parental.status, 200);
  assert.equal(parental.body.data.parental.pinSet, true);
  assert.ok(!JSON.stringify(parental.body).includes('pinHash'));

  assert.equal((await call('GET', `/api/app/contents/${film.id}/play`, { token })).status, 200, 'U/A 13+ is allowed');
  const required = await call('GET', `/api/app/contents/${mature.id}/play`, { token });
  assert.equal(required.body.code, 'PARENTAL_PIN_REQUIRED');
  const wrong = await call('GET', `/api/app/contents/${mature.id}/play`, { token, headers: { 'x-parental-pin': '0000' } });
  assert.equal(wrong.body.code, 'PARENTAL_PIN_INVALID');
  const right = await call('GET', `/api/app/contents/${mature.id}/play`, { token, headers: { 'x-parental-pin': '4321' } });
  assert.equal(right.status, 200);
});

test('change password, suspend from the Studio Panel, delete account', async t => {
  const { call, signUp, admin } = await setup(t);
  const user = await signUp();
  const login = async () => {
    const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'login', ...user.contact } });
    if (sent.status !== 200) return sent;
    const verified = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'login', ...user.contact, otp: sent.body.data.devOtp } });
    return call('POST', '/api/app/auth/login', { payload: { verificationToken: verified.body.data.verificationToken, password: 'Bhiyu@456' } });
  };

  const other = (await call('POST', '/api/app/auth/refresh-token', { token: user.refreshToken })).body.data;
  const wrong = await call('POST', '/api/app/auth/change-password', {
    token: other.token,
    payload: { currentPassword: 'nope', newPassword: 'Bhiyu@456', confirmPassword: 'Bhiyu@456' },
  });
  assert.equal(wrong.body.code, 'INVALID_CURRENT_PASSWORD');
  const changed = await call('POST', '/api/app/auth/change-password', {
    token: other.token,
    payload: { currentPassword: PASSWORD, newPassword: 'Bhiyu@456', confirmPassword: 'Bhiyu@456' },
  });
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/api/app/profile', { token: other.token })).status, 200, 'this device stays signed in');
  const second = await login();
  assert.equal(second.status, 200, JSON.stringify(second.body));

  const suspended = await call('PATCH', `/api/admin/users/${user.user.id}`, { token: admin, payload: { state: 'Suspended' } });
  assert.equal(suspended.body.data.state, 'Suspended');
  assert.equal((await call('GET', '/api/app/profile', { token: second.body.data.token })).status, 401, 'suspending signs out');
  assert.equal((await login()).body.code, 'ACCOUNT_SUSPENDED');

  await call('PATCH', `/api/admin/users/${user.user.id}`, { token: admin, payload: { state: 'Active' } });
  const back = await login();
  assert.equal(back.status, 200);
  assert.equal((await call('DELETE', '/api/app/account', { token: back.body.data.token })).status, 200);
  assert.equal((await call('GET', '/api/app/profile', { token: back.body.data.token })).status, 401);
  assert.equal(await AppUser.countDocuments(), 0);
});

test('catalog APIs answer 503 DATABASE_REQUIRED without MongoDB; Swagger lists them', async t => {
  const authServices = createAuthServices({ config: { jwtSecret: JWT_SECRET } });
  const app = await buildApp({ config: { jwtSecret: JWT_SECRET }, authServices, getDbStatus: () => 'local-file' });
  t.after(() => app.close());
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const token = (await app.inject({ method: 'POST', url: '/api/admin/auth/login', payload: ADMIN })).json().data.token;
  const response = await app.inject({ method: 'GET', url: '/api/admin/titles', headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.statusCode, 503);
  assert.equal(response.json().code, 'DATABASE_REQUIRED');

  const spec = (await app.inject('/api/docs/json')).json();
  for (const path of ['/api/app/home', '/api/app/contents/{id}/play', '/api/app/subscription/checkout', '/api/admin/titles/{id}', '/api/app/preferences/parental']) {
    assert.ok(spec.paths[path], `${path} is documented`);
  }
});
