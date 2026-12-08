import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createMemoryAuthStore } from '../src/storage/authStore.js';

const ADMIN = { email: 'admin@gmail.com', password: '123456' };

/**
 * Builds an app with an in-memory auth store, a captured OTP outbox and a controllable clock.
 */
async function setup(t, { config = {}, verifyGoogleIdToken = null, store = createMemoryAuthStore() } = {}) {
  // Starts at real time so file-backed stores (which prune by wall clock) agree with the services.
  let clock = Date.now();
  const outbox = [];
  const authServices = createAuthServices({
    store,
    config: { exposeDevOtp: true, ...config },
    otpSender: { send: async message => outbox.push(message) },
    verifyGoogleIdToken,
    now: () => clock,
  });
  await authServices.admin.ensureBootstrapAdmin(ADMIN);
  const app = await buildApp({ config, authServices });
  t.after(() => app.close());
  return {
    app,
    outbox,
    store,
    advance: ms => {
      clock += ms;
    },
    call: (method, url, { payload, token, headers = {} } = {}) =>
      app.inject({
        method,
        url,
        payload,
        headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      }),
  };
}

test('admin login issues a Bearer token and an HttpOnly cookie; /me, logout and lockout work', async t => {
  const { call, advance } = await setup(t);

  const bad = await call('POST', '/api/admin/auth/login', { payload: { email: ADMIN.email, password: 'wrong' } });
  assert.equal(bad.statusCode, 401);
  assert.equal(bad.json().code, 'INVALID_CREDENTIALS');

  const unknown = await call('POST', '/api/admin/auth/login', { payload: { email: 'nobody@example.com', password: 'x' } });
  assert.equal(unknown.statusCode, 401);
  assert.equal(unknown.json().message, bad.json().message);

  const login = await call('POST', '/api/admin/auth/login', { payload: { email: ' Admin@Gmail.com ', password: ADMIN.password } });
  assert.equal(login.statusCode, 200);
  const { data } = login.json();
  assert.equal(data.tokenType, 'Bearer');
  assert.equal(data.admin.email, ADMIN.email);
  assert.equal(data.admin.role, 'super_admin');
  assert.equal(data.admin.passwordHash, undefined);
  const cookie = login.headers['set-cookie'];
  assert.match(cookie, /^bhiyu_admin_session=[^;]+; Path=\/api; HttpOnly; SameSite=Lax; Max-Age=28800$/);

  const viaBearer = await call('GET', '/api/admin/auth/me', { token: data.token });
  assert.equal(viaBearer.statusCode, 200);
  assert.equal(viaBearer.json().data.email, ADMIN.email);

  const viaCookie = await call('GET', '/api/admin/auth/me', { headers: { cookie: cookie.split(';')[0] } });
  assert.equal(viaCookie.statusCode, 200);

  const anonymous = await call('GET', '/api/admin/auth/me');
  assert.equal(anonymous.statusCode, 401);
  assert.equal(anonymous.json().code, 'ADMIN_AUTH_REQUIRED');

  const logout = await call('POST', '/api/admin/auth/logout', { token: data.token });
  assert.equal(logout.statusCode, 200);
  assert.match(logout.headers['set-cookie'], /Max-Age=0/);
  assert.equal((await call('GET', '/api/admin/auth/me', { token: data.token })).statusCode, 401);

  // Five wrong passwords lock the account for 15 minutes, even for the right password.
  for (let i = 0; i < 5; i += 1) {
    await call('POST', '/api/admin/auth/login', { payload: { email: ADMIN.email, password: 'wrong' } });
  }
  const locked = await call('POST', '/api/admin/auth/login', { payload: ADMIN });
  assert.equal(locked.statusCode, 429);
  assert.equal(locked.json().code, 'ADMIN_LOCKED');
  assert.ok(Number(locked.headers['retry-after']) > 0);
  advance(15 * 60 * 1000 + 1);
  assert.equal((await call('POST', '/api/admin/auth/login', { payload: ADMIN })).statusCode, 200);

  // Sessions expire after the admin session lifetime (8 hours).
  const fresh = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).json().data.token;
  advance(8 * 60 * 60 * 1000 + 1);
  assert.equal((await call('GET', '/api/admin/auth/me', { token: fresh })).statusCode, 401);
});

test('admin credentials update checks the current password and signs out other sessions', async t => {
  const { call } = await setup(t);
  const first = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).json().data.token;
  const second = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).json().data.token;

  const wrong = await call('PUT', '/api/admin/auth/credentials', {
    token: first,
    payload: { email: ADMIN.email, currentPassword: 'nope', newPassword: 'new-password-1' },
  });
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.json().code, 'INVALID_CURRENT_PASSWORD');

  const short = await call('PUT', '/api/admin/auth/credentials', {
    token: first,
    payload: { currentPassword: ADMIN.password, newPassword: 'short' },
  });
  assert.equal(short.statusCode, 400);

  const mismatch = await call('PUT', '/api/admin/auth/credentials', {
    token: first,
    payload: { currentPassword: ADMIN.password, newPassword: 'new-password-1', confirmPassword: 'other-password' },
  });
  assert.equal(mismatch.statusCode, 400);

  const emailOnly = await call('PUT', '/api/admin/auth/credentials', {
    token: first,
    payload: { email: ADMIN.email, currentPassword: ADMIN.password, newPassword: '' },
  });
  assert.equal(emailOnly.statusCode, 200);
  assert.equal(emailOnly.json().data.passwordChanged, false);
  assert.equal((await call('GET', '/api/admin/auth/me', { token: second })).statusCode, 200);

  const updated = await call('PUT', '/api/admin/auth/credentials', {
    token: first,
    payload: {
      email: 'studio@example.com',
      currentPassword: ADMIN.password,
      newPassword: 'new-password-1',
      confirmPassword: 'new-password-1',
    },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().data.admin.email, 'studio@example.com');
  assert.equal(updated.json().data.passwordChanged, true);

  assert.equal((await call('GET', '/api/admin/auth/me', { token: first })).statusCode, 200);
  assert.equal((await call('GET', '/api/admin/auth/me', { token: second })).statusCode, 401);
  assert.equal((await call('POST', '/api/admin/auth/login', { payload: ADMIN })).statusCode, 401);
  const relogin = await call('POST', '/api/admin/auth/login', {
    payload: { email: 'studio@example.com', password: 'new-password-1' },
  });
  assert.equal(relogin.statusCode, 200);
});

test('mobile sign up → verify → profile setup → me → logout → login', async t => {
  const { call, outbox } = await setup(t);

  const missingName = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'mobile', purpose: 'signup', countryCode: '+91', mobile: '9876543210' },
  });
  assert.equal(missingName.statusCode, 400);

  const badMobile = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'mobile', purpose: 'signup', countryCode: '+91', mobile: '98765', fullName: 'Anaya' },
  });
  assert.equal(badMobile.statusCode, 400);

  const loginBeforeSignup = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'mobile', purpose: 'login', countryCode: '+91', mobile: '9876543210' },
  });
  assert.equal(loginBeforeSignup.statusCode, 404);
  assert.equal(loginBeforeSignup.json().code, 'ACCOUNT_NOT_FOUND');

  const send = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'mobile', purpose: 'signup', countryCode: '+91', mobile: '98765 43210', fullName: '  Anaya  ' },
  });
  assert.equal(send.statusCode, 200);
  const otpData = send.json().data;
  assert.equal(otpData.destination, '+91 9876543210');
  assert.equal(otpData.otpLength, 4);
  assert.match(otpData.devOtp, /^\d{4}$/);
  assert.equal(outbox.at(-1).otp, otpData.devOtp);
  assert.equal(outbox.at(-1).destination, '+919876543210');

  const wrong = await call('POST', '/api/app/auth/otp/verify', {
    payload: { requestId: otpData.requestId, otp: otpData.devOtp === '0000' ? '1111' : '0000' },
  });
  assert.equal(wrong.statusCode, 400);
  assert.equal(wrong.json().code, 'OTP_INVALID');
  assert.equal(wrong.json().details.attemptsRemaining, 4);

  const verify = await call('POST', '/api/app/auth/otp/verify', {
    payload: { requestId: otpData.requestId, otp: otpData.devOtp },
  });
  assert.equal(verify.statusCode, 201);
  const session = verify.json().data;
  assert.equal(session.isNewUser, true);
  assert.equal(session.profileSetupRequired, true);
  assert.match(session.user.accountId, /^BHY-\d{6}$/);
  assert.equal(session.user.fullName, 'Anaya');
  assert.equal(session.user.mobile, '9876543210');
  assert.equal(session.user.country, 'India');
  assert.equal(session.user.mobileVerified, true);

  const reused = await call('POST', '/api/app/auth/otp/verify', {
    payload: { requestId: otpData.requestId, otp: otpData.devOtp },
  });
  assert.equal(reused.statusCode, 404);

  const options = await call('GET', '/api/app/auth/profile-options');
  assert.equal(options.json().data.avatars.length, 6);
  assert.deepEqual(options.json().data.profileTypes, ['Personal', 'Kids']);

  const noAuth = await call('POST', '/api/app/auth/profile-setup', {
    payload: { avatar: 'avatar-3', name: 'Anaya', profileType: 'Personal' },
  });
  assert.equal(noAuth.statusCode, 401);

  const setupProfile = await call('POST', '/api/app/auth/profile-setup', {
    token: session.token,
    payload: { avatar: 'avatar-3', name: 'Anaya', profileType: 'Personal' },
  });
  assert.equal(setupProfile.statusCode, 201);
  assert.equal(setupProfile.json().data.profileSetupRequired, false);
  assert.equal(setupProfile.json().data.profiles[0].avatar, 'avatar-3');
  assert.equal(setupProfile.json().data.profiles[0].isPrimary, true);

  const again = await call('POST', '/api/app/auth/profile-setup', {
    token: session.token,
    payload: { avatar: 'avatar-1', name: 'Anaya' },
  });
  assert.equal(again.statusCode, 409);

  const me = await call('GET', '/api/app/auth/me', { token: session.token });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().data.profiles.length, 1);

  // A user token never opens admin routes.
  assert.equal((await call('GET', '/api/admin/auth/me', { token: session.token })).statusCode, 401);

  const duplicate = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'mobile', purpose: 'signup', mobile: '9876543210', fullName: 'Someone' },
  });
  assert.equal(duplicate.statusCode, 409);
  assert.equal(duplicate.json().code, 'ACCOUNT_EXISTS');

  assert.equal((await call('POST', '/api/app/auth/logout', { token: session.token })).statusCode, 200);
  assert.equal((await call('GET', '/api/app/auth/me', { token: session.token })).statusCode, 401);

  const loginSend = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'mobile', purpose: 'login', countryCode: '+91', mobile: '9876543210' },
  });
  assert.equal(loginSend.statusCode, 200);
  const loginVerify = await call('POST', '/api/app/auth/otp/verify', {
    payload: { requestId: loginSend.json().data.requestId, otp: loginSend.json().data.devOtp },
  });
  assert.equal(loginVerify.statusCode, 200);
  assert.equal(loginVerify.json().data.isNewUser, false);
  assert.equal(loginVerify.json().data.user.accountId, session.user.accountId);
  assert.equal(loginVerify.json().data.profileSetupRequired, false);
});

test('email OTP: resend cooldown and limits, expiry, attempt limit, and rate limit', async t => {
  const { call, advance, outbox } = await setup(t);

  const send = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'email', purpose: 'signup', email: 'Name@Gmail.com', fullName: 'Name' },
  });
  assert.equal(send.statusCode, 200);
  const { requestId, devOtp: firstOtp } = send.json().data;
  assert.equal(send.json().data.destination, 'name@gmail.com');

  const tooSoon = await call('POST', '/api/app/auth/otp/resend', { payload: { requestId } });
  assert.equal(tooSoon.statusCode, 429);
  assert.equal(tooSoon.json().code, 'OTP_RESEND_TOO_SOON');

  advance(30_000);
  const resend = await call('POST', '/api/app/auth/otp/resend', { payload: { requestId } });
  assert.equal(resend.statusCode, 200);
  assert.equal(resend.json().data.resendsRemaining, 2);
  assert.equal(outbox.length, 2);

  // After a resend, only the newest code works.
  const latestOtp = resend.json().data.devOtp;
  if (firstOtp !== latestOtp) {
    const stale = await call('POST', '/api/app/auth/otp/verify', { payload: { requestId, otp: firstOtp } });
    assert.equal(stale.statusCode, 400);
  }

  advance(5 * 60 * 1000 + 1);
  const expired = await call('POST', '/api/app/auth/otp/verify', { payload: { requestId, otp: latestOtp } });
  assert.equal(expired.statusCode, 400);
  assert.equal(expired.json().code, 'OTP_EXPIRED');

  advance(30_000);
  const second = await call('POST', '/api/app/auth/otp/resend', { payload: { requestId } });
  advance(30_000);
  await call('POST', '/api/app/auth/otp/resend', { payload: { requestId } });
  advance(30_000);
  const overLimit = await call('POST', '/api/app/auth/otp/resend', { payload: { requestId } });
  assert.equal(second.statusCode, 200);
  assert.equal(overLimit.statusCode, 429);
  assert.equal(overLimit.json().code, 'OTP_RESEND_LIMIT');

  // Five wrong codes block the request.
  const fresh = (await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'email', purpose: 'signup', email: 'other@gmail.com', fullName: 'Other' },
  })).json().data;
  const wrongCode = fresh.devOtp === '9999' ? '0000' : '9999';
  for (let i = 0; i < 5; i += 1) {
    await call('POST', '/api/app/auth/otp/verify', { payload: { requestId: fresh.requestId, otp: wrongCode } });
  }
  const blocked = await call('POST', '/api/app/auth/otp/verify', { payload: { requestId: fresh.requestId, otp: fresh.devOtp } });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().code, 'OTP_TOO_MANY_ATTEMPTS');

  // At most five codes per address in 15 minutes.
  for (let i = 0; i < 4; i += 1) {
    await call('POST', '/api/app/auth/otp/send', {
      payload: { channel: 'email', purpose: 'signup', email: 'other@gmail.com', fullName: 'Other' },
    });
  }
  const limited = await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'email', purpose: 'signup', email: 'other@gmail.com', fullName: 'Other' },
  });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.json().code, 'OTP_RATE_LIMITED');
});

test('Google sign-in creates, links and reuses accounts; 503 when not configured', async t => {
  const notConfigured = await setup(t);
  const unavailable = await notConfigured.call('POST', '/api/app/auth/google', { payload: { idToken: 'google-id-token' } });
  assert.equal(unavailable.statusCode, 503);
  assert.equal(unavailable.json().code, 'GOOGLE_SIGNIN_NOT_CONFIGURED');

  const tokens = {
    'token-new-user': { sub: 'g-1', email: 'viewer@gmail.com', emailVerified: true, name: 'Viewer One' },
    'token-email-user': { sub: 'g-2', email: 'linked@gmail.com', emailVerified: true, name: 'Linked' },
  };
  const { call } = await setup(t, {
    verifyGoogleIdToken: async idToken => {
      if (!tokens[idToken]) throw Object.assign(new Error('bad'), { statusCode: 401 });
      return tokens[idToken];
    },
  });

  const created = await call('POST', '/api/app/auth/google', { payload: { idToken: 'token-new-user' } });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().data.user.fullName, 'Viewer One');
  assert.deepEqual(created.json().data.user.authProviders, ['google']);

  const again = await call('POST', '/api/app/auth/google', { payload: { idToken: 'token-new-user' } });
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().data.user.id, created.json().data.user.id);

  // An email account signed up with OTP gets Google linked instead of a duplicate account.
  const send = (await call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'email', purpose: 'signup', email: 'linked@gmail.com', fullName: 'Linked' },
  })).json().data;
  const emailUser = (await call('POST', '/api/app/auth/otp/verify', {
    payload: { requestId: send.requestId, otp: send.devOtp },
  })).json().data.user;
  const linked = await call('POST', '/api/app/auth/google', { payload: { idToken: 'token-email-user' } });
  assert.equal(linked.statusCode, 200);
  assert.equal(linked.json().data.user.id, emailUser.id);
  assert.deepEqual(linked.json().data.user.authProviders, ['email', 'google']);
});

test('production never exposes OTPs and refuses OTP sends without a delivery provider', async t => {
  const authServices = createAuthServices({ config: { nodeEnv: 'production', exposeDevOtp: true } });
  const app = await buildApp({ config: { nodeEnv: 'production' }, authServices });
  t.after(() => app.close());

  const res = await app.inject({
    method: 'POST',
    url: '/api/app/auth/otp/send',
    payload: { channel: 'email', purpose: 'signup', email: 'a@b.co', fullName: 'Prod User' },
  });
  assert.equal(res.statusCode, 503);
  assert.equal(res.json().code, 'OTP_DELIVERY_NOT_CONFIGURED');

  const outbox = [];
  const withSender = createAuthServices({
    config: { nodeEnv: 'production', exposeDevOtp: true },
    otpSender: { send: async message => outbox.push(message) },
  });
  const prodApp = await buildApp({ config: { nodeEnv: 'production' }, authServices: withSender });
  t.after(() => prodApp.close());
  const sent = await prodApp.inject({
    method: 'POST',
    url: '/api/app/auth/otp/send',
    payload: { channel: 'email', purpose: 'signup', email: 'a@b.co', fullName: 'Prod User' },
  });
  assert.equal(sent.statusCode, 200);
  assert.equal(sent.json().data.devOtp, undefined);
  assert.equal(outbox.length, 1);

  await withSender.admin.ensureBootstrapAdmin(ADMIN);
  const login = await prodApp.inject({ method: 'POST', url: '/api/admin/auth/login', payload: ADMIN });
  assert.match(login.headers['set-cookie'], /; Secure$/);
});

test('doc/postman.json auth folders run in order and every request returns its expected status', async t => {
  const postmanPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../doc/postman.json');
  const collection = JSON.parse(readFileSync(postmanPath, 'utf8'));
  const folders = collection.item.filter(folder => /Auth/.test(folder.name));
  assert.deepEqual(
    folders.map(folder => folder.name),
    ['05. Admin Auth (Studio Panel)', '06. User Auth (App)']
  );

  const { app } = await setup(t);
  const values = Object.fromEntries(collection.variable.map(item => [item.key, item.value]));
  const resolve = text => text.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');

  let requestCount = 0;
  for (const folder of folders) {
    for (const entry of folder.item) {
      requestCount += 1;
      const testScript = entry.event.find(event => event.listen === 'test').script.exec.join('\n');
      const single = /to\.have\.status\((\d+)\)/.exec(testScript);
      const many = /to\.be\.oneOf\(\[([\d, ]+)\]\)/.exec(testScript);
      const expected = single ? [Number(single[1])] : many[1].split(',').map(Number);
      for (const example of entry.response) {
        assert.ok(expected.includes(example.code), `Example status ${example.code} not expected for ${entry.name}`);
        assert.doesNotThrow(() => JSON.parse(example.body), `Invalid JSON in example ${example.name}`);
      }

      // Emulate the pre-request scripts that randomise sign-up identities.
      const prerequest = entry.event.find(event => event.listen === 'prerequest')?.script.exec.join('\n') || '';
      if (prerequest.includes("'signupMobile'")) values.signupMobile = '9000000001';
      if (prerequest.includes("'signupEmail'")) values.signupEmail = 'runner@example.com';

      const { request } = entry;
      const bearerVar = request.auth?.bearer?.[0]?.value;
      const res = await app.inject({
        method: request.method,
        url: resolve(request.url.raw.replace('{{baseUrl}}', '/api')),
        payload: request.body?.raw ? JSON.parse(resolve(request.body.raw)) : undefined,
        headers: bearerVar ? { authorization: `Bearer ${resolve(bearerVar)}` } : {},
      });
      assert.ok(expected.includes(res.statusCode), `Unexpected status ${res.statusCode} for ${entry.name}: ${res.body}`);

      // Emulate the test scripts that save tokens and OTP details.
      const body = res.json();
      if (body.data?.token) values[request.url.raw.includes('/admin/') ? 'adminToken' : 'userToken'] = body.data.token;
      if (body.data?.requestId) values.otpRequestId = body.data.requestId;
      if (body.data?.devOtp) values.devOtp = body.data.devOtp;
    }
  }
  assert.equal(requestCount, 19);
});

test('file-backed auth store keeps accounts across restarts and stores only hashes', async t => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'bhiyu-auth-store-'));
  t.after(() => rmSync(tempDir, { recursive: true, force: true }));
  const filePath = path.join(tempDir, 'auth.json');

  const first = await setup(t, { store: createMemoryAuthStore({ filePath }) });
  const token = (await first.call('POST', '/api/admin/auth/login', { payload: ADMIN })).json().data.token;
  const send = (await first.call('POST', '/api/app/auth/otp/send', {
    payload: { channel: 'mobile', purpose: 'signup', mobile: '9123456789', fullName: 'Kabir' },
  })).json().data;
  await first.call('POST', '/api/app/auth/otp/verify', { payload: { requestId: send.requestId, otp: send.devOtp } });

  const raw = readFileSync(filePath, 'utf8');
  assert.ok(!raw.includes(token), 'session tokens must not be stored in plain text');
  assert.ok(!raw.includes(`"${ADMIN.password}"`), 'passwords must not be stored in plain text');
  assert.match(JSON.parse(raw).admins[0].passwordHash, /^scrypt\$/);
  assert.ok(!raw.includes(`"otp"`) && !raw.includes(`"${send.devOtp}"`), 'OTPs must not be stored in plain text');

  const restarted = createMemoryAuthStore({ filePath });
  assert.equal(await restarted.countAdmins(), 1);
  assert.ok(await restarted.findUserByMobile('+91', '9123456789'));
});
