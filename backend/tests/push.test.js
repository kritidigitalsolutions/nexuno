import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildApp, createContentServices } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMongoAuthStore } from '../src/storage/authStore.js';
import { AppUser } from '../src/models/AppUser.js';
import { DeviceToken } from '../src/models/DeviceToken.js';
import { OtpRequest } from '../src/models/OtpRequest.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };
const PASSWORD = 'Bhiyu@123';
const config = { jwtSecret: 'test-secret-that-is-long-enough-for-hs256-signing', exposeDevOtp: true };

let mongod;
test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('bhiyu_push_test'));
});
test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

/** Stand-in for firebase-admin Messaging: records messages; tokens starting with "dead-" are unregistered. */
function fakeMessaging() {
  const sent = [];
  return {
    sent,
    async sendEachForMulticast(message) {
      sent.push(message);
      const responses = message.tokens.map(token =>
        token.startsWith('dead-')
          ? { success: false, error: { code: 'messaging/registration-token-not-registered' } }
          : { success: true, messageId: `m-${token}` }
      );
      const successCount = responses.filter(item => item.success).length;
      return { successCount, failureCount: responses.length - successCount, responses };
    },
  };
}

async function setup(t, { messaging = fakeMessaging() } = {}) {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(model => model.syncIndexes()));
  const authServices = createAuthServices({ store: createMongoAuthStore(), config, otpSender: { send: async () => {} } });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const contentServices = createContentServices({ config, authServices, messaging });
  const app = await buildApp({ config, authServices, contentServices, getDbStatus: () => 'connected' });
  t.after(() => app.close());

  const call = async (method, url, { payload, token } = {}) => {
    const response = await app.inject({ method, url, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: response.statusCode, body: response.json() };
  };

  let counter = 0;
  async function signUp(name) {
    counter += 1;
    const contact = { countryCode: '+91', mobile: `91234${String(10000 + counter)}` };
    const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: name, ...contact } });
    const verified = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...contact, otp: sent.body.data.devOtp } });
    const registered = await call('POST', '/api/app/auth/register', {
      payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD, confirmPassword: PASSWORD },
    });
    assert.equal(registered.status, 201, JSON.stringify(registered.body));
    return { token: registered.body.data.token, id: registered.body.data.user.id };
  }

  const admin = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).body.data.token;
  return { call, signUp, admin, messaging };
}

test('device tokens: register, refresh by deviceId, move between accounts, remove, old PUT', async t => {
  const { call, signUp } = await setup(t);
  const anaya = await signUp('Anaya');
  const ravi = await signUp('Ravi');

  const saved = await call('POST', '/api/app/device-token', {
    token: anaya.token,
    payload: { fcmToken: 'tok-phone-1', platform: 'Android', deviceId: 'install-1', appVersion: '1.0.0' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.data.platform, 'android');
  assert.equal(saved.body.data.deviceId, 'install-1');
  assert.equal(saved.body.data.token, undefined, 'the token is not echoed back');

  // onTokenRefresh: same install, new token → replaces the old one.
  await call('POST', '/api/app/device-token', { token: anaya.token, payload: { fcmToken: 'tok-phone-2', platform: 'android', deviceId: 'install-1' } });
  await call('POST', '/api/app/device-token', { token: anaya.token, payload: { fcmToken: 'tok-tablet', platform: 'ios', deviceId: 'install-2' } });
  assert.deepEqual((await DeviceToken.find({ user: anaya.id }).lean()).map(row => row.token).sort(), ['tok-phone-2', 'tok-tablet']);
  const devices = await call('GET', '/api/app/devices', { token: anaya.token });
  assert.equal(devices.body.data.length, 2);

  // Ravi signs in on Anaya's tablet: the token moves to Ravi.
  await call('POST', '/api/app/device-token', { token: ravi.token, payload: { fcmToken: 'tok-tablet', platform: 'ios', deviceId: 'install-2' } });
  assert.equal(await DeviceToken.countDocuments({ user: anaya.id }), 1);
  assert.equal(await DeviceToken.countDocuments({ user: ravi.id }), 1);

  const badPlatform = await call('POST', '/api/app/device-token', { token: anaya.token, payload: { fcmToken: 'x', platform: 'symbian' } });
  assert.equal(badPlatform.status, 400);
  const empty = await call('POST', '/api/app/device-token', { token: anaya.token, payload: { fcmToken: '  ' } });
  assert.equal(empty.status, 200);
  assert.equal(empty.body.message, 'Device token removed.');
  const noAuth = await call('POST', '/api/app/device-token', { payload: { fcmToken: 'tok' } });
  assert.equal(noAuth.status, 401);

  // Old app builds: PUT with a token saves it; PUT with "" clears the account's devices.
  const put = await call('PUT', '/api/app/device-token', { token: ravi.token, payload: { fcmToken: 'tok-old-build' } });
  assert.equal(put.status, 200);
  assert.equal(await DeviceToken.countDocuments({ user: ravi.id }), 2);
  const cleared = await call('PUT', '/api/app/device-token', { token: ravi.token, payload: { fcmToken: '' } });
  assert.equal(cleared.body.data.removed, 2);

  // Sign-out: DELETE with the token, or with no body at all.
  await call('POST', '/api/app/device-token', { token: anaya.token, payload: { fcmToken: 'tok-web', platform: 'web' } });
  const removed = await call('DELETE', '/api/app/device-token', { token: anaya.token, payload: { fcmToken: 'tok-web' } });
  assert.equal(removed.body.data.removed, 1);
  const removeAll = await call('DELETE', '/api/app/device-token', { token: anaya.token });
  assert.equal(removeAll.status, 200, JSON.stringify(removeAll.body));
  assert.equal(await DeviceToken.countDocuments({ user: anaya.id }), 0);

  // Reference-style "connect FCM token": POST and PATCH /fcm-token, token as fcmToken, fcm_token or token.
  const connected = await call('POST', '/api/app/fcm-token', { token: anaya.token, payload: { fcmToken: 'tok-connect-1' } });
  assert.equal(connected.status, 200, JSON.stringify(connected.body));
  assert.equal(connected.body.message, 'FCM token connected to user successfully');
  assert.deepEqual([connected.body.data.userId, connected.body.data.hasFcmToken], [anaya.id, true]);
  const snake = await call('PATCH', '/api/app/fcm-token', { token: anaya.token, payload: { fcm_token: 'tok-connect-2', platform: 'IOS' } });
  assert.equal(snake.body.data.platform, 'ios');
  await call('PATCH', '/api/app/fcm-token', { token: anaya.token, payload: { token: 'tok-connect-3' } });
  assert.deepEqual((await DeviceToken.find({ user: anaya.id }).lean()).map(row => row.token).sort(), ['tok-connect-1', 'tok-connect-2', 'tok-connect-3']);
  const missing = await call('PATCH', '/api/app/fcm-token', { token: anaya.token, payload: {} });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.code, 'FCM_TOKEN_REQUIRED');
  assert.equal((await call('POST', '/api/app/fcm-token', { payload: { fcmToken: 'x' } })).status, 401);
  await call('DELETE', '/api/app/device-token', { token: anaya.token });

  // Delete Account removes the devices too.
  await call('POST', '/api/app/device-token', { token: ravi.token, payload: { fcmToken: 'tok-ravi' } });
  await call('DELETE', '/api/app/account', { token: ravi.token });
  assert.equal(await DeviceToken.countDocuments({}), 0);
});

test('publishing a notification pushes to its audience, respects settings and drops dead tokens', async t => {
  const { call, signUp, admin, messaging } = await setup(t);
  const fan = await signUp('Fan');
  const quiet = await signUp('Quiet');
  const member = await signUp('Member');
  const register = (user, fcmToken) => call('POST', '/api/app/device-token', { token: user.token, payload: { fcmToken, platform: 'android' } });
  await register(fan, 'tok-fan');
  await register(fan, 'dead-fan-old');
  await register(quiet, 'tok-quiet');
  await register(member, 'tok-member');

  // Quiet turned notifications off; Member has a plan.
  const off = await call('PUT', '/api/app/preferences/notifications', { token: quiet.token, payload: { all: false } });
  assert.equal(off.status, 200);
  const plan = (await call('POST', '/api/admin/plans', { token: admin, payload: { name: 'Premium', amount: 299 } })).body.data;
  const grant = await call('POST', '/api/admin/subscriptions', { token: admin, payload: { userId: member.id, planId: plan.id } });
  assert.equal(grant.status, 201, JSON.stringify(grant.body));

  // A draft sends nothing.
  const draft = await call('POST', '/api/admin/notifications', { token: admin, payload: { name: 'Soon', message: 'Coming soon.', type: 'New Releases' } });
  assert.equal(draft.body.data.push, null);
  assert.equal(messaging.sent.length, 0);

  // Publishing it pushes to everyone who allows New Releases: Fan (2 devices) and Member.
  const published = await call('PATCH', `/api/admin/notifications/${draft.body.data.id}`, { token: admin, payload: { state: 'Published' } });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  const push = published.body.data.push;
  assert.equal(push.status, 'sent');
  assert.equal(push.users, 2);
  assert.equal(push.tokens, 3);
  assert.equal(push.successCount, 2);
  assert.equal(push.removedTokens, 1);
  assert.equal(await DeviceToken.exists({ token: 'dead-fan-old' }), null);
  const [message] = messaging.sent;
  assert.deepEqual(message.tokens.sort(), ['dead-fan-old', 'tok-fan', 'tok-member']);
  assert.deepEqual(message.notification, { title: 'Soon', body: 'Coming soon.' });
  assert.equal(message.data.notificationId, draft.body.data.id);
  assert.equal(message.data.type, 'new_releases');
  assert.equal(message.android.priority, 'high');

  // Editing a published notification does not push again.
  await call('PATCH', `/api/admin/notifications/${draft.body.data.id}`, { token: admin, payload: { message: 'Out now.' } });
  assert.equal(messaging.sent.length, 1);

  // Subscribers only: just Member. Offers are off by default, so Member must turn them on first.
  await call('PUT', '/api/app/preferences/notifications', { token: member.token, payload: { offers: true } });
  const offer = await call('POST', '/api/admin/notifications', {
    token: admin,
    payload: { name: 'Members offer', message: '50% off.', type: 'Offers', audience: 'Subscribers', state: 'Published' },
  });
  assert.equal(offer.status, 201);
  assert.equal(offer.body.data.push.users, 1);
  assert.deepEqual(messaging.sent[1].tokens, ['tok-member']);

  // Nobody wants Continue Watching (off by default).
  const nobody = await call('POST', '/api/admin/notifications', {
    token: admin,
    payload: { name: 'Keep watching', message: 'Pick up.', type: 'Continue Watching', state: 'Published' },
  });
  assert.equal(nobody.body.data.push.status, 'no_recipients');

  // Send again from the Studio Panel.
  const again = await call('POST', `/api/admin/notifications/${offer.body.data.id}/push`, { token: admin });
  assert.equal(again.status, 200);
  assert.equal(again.body.data.push.successCount, 1);
  const resendFirst = await call('POST', `/api/admin/notifications/${draft.body.data.id}/push`, { token: admin });
  assert.equal(resendFirst.status, 200);
  const unpublished = await call('POST', '/api/admin/notifications', { token: admin, payload: { name: 'Draft', message: 'x' } });
  const refused = await call('POST', `/api/admin/notifications/${unpublished.body.data.id}/push`, { token: admin });
  assert.equal(refused.status, 400);
  assert.equal(refused.body.code, 'NOTIFICATION_NOT_PUBLISHED');

  // Test push to one viewer, and to a raw token.
  const toUser = await call('POST', '/api/admin/push/test', { token: admin, payload: { userId: fan.id, title: 'Hi', body: 'Test', data: { screen: 'home' } } });
  assert.equal(toUser.status, 200, JSON.stringify(toUser.body));
  assert.equal(toUser.body.data.successCount, 1);
  assert.equal(messaging.sent.at(-1).data.screen, 'home');
  const toToken = await call('POST', '/api/admin/push/test', { token: admin, payload: { fcmToken: 'tok-anything', title: 'Hi', body: 'Test' } });
  assert.deepEqual(toToken.body.data, { tokens: 1, successCount: 1, failureCount: 0, removedTokens: 0 });
  const noTarget = await call('POST', '/api/admin/push/test', { token: admin, payload: { title: 'Hi', body: 'Test' } });
  assert.equal(noTarget.status, 400);
  const quietTest = await call('POST', '/api/admin/push/test', { token: admin, payload: { userId: quiet.id, title: 'Hi', body: 'x' } });
  assert.equal(quietTest.status, 200, 'Quiet still has a device; settings only apply to notification pushes');
  const asUser = await call('POST', '/api/admin/push/test', { token: fan.token, payload: { userId: fan.id, title: 'Hi', body: 'x' } });
  assert.equal(asUser.status, 401);

  const status = await call('GET', '/api/admin/push/status', { token: admin });
  assert.equal(status.body.data.configured, true);
});

test('sign-in calls save the FCM token and logout with it removes it (reference backend style)', async t => {
  const setupState = await setup(t);
  const { call, signUp } = setupState;
  const user = await signUp('Anaya');
  const mobile = { countryCode: '+91', mobile: '9123410001' };

  const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'login', ...mobile } });
  const verified = await call('POST', '/api/app/auth/verify-otp', { payload: { ...mobile, otp: sent.body.data.devOtp } });
  assert.equal(verified.body.data.isNewUser, false);
  const login = await call('POST', '/api/app/auth/login', {
    payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD, fcmToken: 'tok-login', platform: 'android', deviceId: 'install-9' },
  });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const device = await DeviceToken.findOne({ token: 'tok-login' }).lean();
  assert.equal(String(device.user), user.id);
  assert.equal(device.deviceId, 'install-9');

  // Like the reference backend, the user record shows the latest token.
  let record = await AppUser.findById(user.id).lean();
  assert.equal(record.fcmToken, 'tok-login');
  assert.ok(record.fcmTokenUpdatedAt);
  // The OTP is deleted once it is used.
  assert.equal(await OtpRequest.countDocuments({ mobile: mobile.mobile }), 0);

  // The reference backend's path: PATCH|POST /api/user/fcm-token.
  const reference = await call('PATCH', '/api/user/fcm-token', { token: login.body.data.token, payload: { fcm_token: 'tok-reference' } });
  assert.equal(reference.status, 200, JSON.stringify(reference.body));
  assert.equal(reference.body.message, 'FCM token connected to user successfully');
  assert.equal((await AppUser.findById(user.id).lean()).fcmToken, 'tok-reference');

  // The Studio Panel's Users page shows the device count.
  const { admin } = setupState;
  const listed = await call('GET', '/api/admin/users', { token: admin });
  assert.equal(listed.body.data.items.find(item => item.id === user.id).pushDevices, 2);

  await call('DELETE', '/api/app/device-token', { token: login.body.data.token, payload: { fcmToken: 'tok-reference' } });
  assert.equal((await AppUser.findById(user.id).lean()).fcmToken, 'tok-login');

  const logout = await call('POST', '/api/app/auth/logout', { token: login.body.data.token, payload: { fcmToken: 'tok-login' } });
  assert.equal(logout.status, 200);
  assert.equal(await DeviceToken.countDocuments({ token: 'tok-login' }), 0);
  record = await AppUser.findById(user.id).lean();
  assert.deepEqual([record.fcmToken, record.fcmTokenUpdatedAt], ['', null]);
  // Logout without a body still works.
  assert.equal((await call('POST', '/api/app/auth/logout', { token: user.token })).status, 200);
});

test('without a Firebase service account devices are saved but nothing is sent', async t => {
  const { call, signUp, admin } = await setup(t, { messaging: null });
  const user = await signUp('Anaya');
  const saved = await call('POST', '/api/app/device-token', { token: user.token, payload: { fcmToken: 'tok-1' } });
  assert.equal(saved.status, 200);

  const published = await call('POST', '/api/admin/notifications', { token: admin, payload: { name: 'Hello', message: 'World', state: 'Published' } });
  assert.equal(published.status, 201);
  assert.equal(published.body.data.push.status, 'not_configured');

  const testPush = await call('POST', '/api/admin/push/test', { token: admin, payload: { userId: user.id, title: 'Hi', body: 'x' } });
  assert.equal(testPush.status, 503);
  assert.equal(testPush.body.code, 'PUSH_NOT_CONFIGURED');
  const resend = await call('POST', `/api/admin/notifications/${published.body.data.id}/push`, { token: admin });
  assert.equal(resend.status, 503);
  assert.equal((await call('GET', '/api/admin/push/status', { token: admin })).body.data.configured, false);
});
