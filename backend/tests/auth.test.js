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
async function setup(t, { config = {}, store = createMemoryAuthStore() } = {}) {
  // Starts at real time so file-backed stores (which prune by wall clock) agree with the services.
  let clock = Date.now();
  const outbox = [];
  const authServices = createAuthServices({
    store,
    config: { exposeDevOtp: true, ...config },
    otpSender: { send: async message => outbox.push(message) },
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

const MOBILE = { countryCode: '+91', mobile: '9876543210' };
const PASSWORD = 'Bhiyu@123';

/** Sends and verifies an OTP; returns the verificationToken. */
/** The HttpOnly refresh cookie a response sets ('' when it clears it, null when it sets none). */
function refreshCookie(response) {
  const header = [].concat(response.headers['set-cookie'] || []).find(value => value.startsWith('bhiyu_refresh_token='));
  return header == null ? null : decodeURIComponent(header.split(';')[0].slice('bhiyu_refresh_token='.length));
}
const withCookie = token => ({ cookie: `bhiyu_refresh_token=${encodeURIComponent(token)}` });

async function verifyContact(call, purpose, contact, extra = {}) {
  const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose, ...contact, ...extra } });
  assert.equal(sent.statusCode, 200, sent.body);
  const verified = await call('POST', '/api/app/auth/verify-otp', {
    payload: { purpose, ...contact, otp: sent.json().data.devOtp },
  });
  assert.equal(verified.statusCode, 200, verified.body);
  return verified.json().data.verificationToken;
}

test('sign up: send OTP → verify → create password → set up profile', async t => {
  const { call, outbox } = await setup(t);

  const noName = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', ...MOBILE } });
  assert.equal(noName.statusCode, 400);

  const badMobile = await call('POST', '/api/app/auth/send-otp', {
    payload: { purpose: 'signup', fullName: 'Anaya', countryCode: '+91', mobile: '12345' },
  });
  assert.equal(badMobile.statusCode, 400);

  const notRegistered = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'login', ...MOBILE } });
  assert.equal(notRegistered.statusCode, 404);
  assert.equal(notRegistered.json().code, 'ACCOUNT_NOT_FOUND');

  const sent = await call('POST', '/api/app/auth/send-otp', {
    payload: { purpose: 'signup', fullName: '  Anaya  ', countryCode: '+91', mobile: '98765 43210' },
  });
  assert.equal(sent.statusCode, 200);
  const { devOtp, destination, otpLength } = sent.json().data;
  assert.equal(destination, '+91 9876543210');
  assert.equal(otpLength, 4);
  assert.equal(outbox.at(-1).otp, devOtp);

  const wrong = await call('POST', '/api/app/auth/verify-otp', {
    payload: { purpose: 'signup', ...MOBILE, otp: devOtp === '0000' ? '1111' : '0000' },
  });
  assert.equal(wrong.statusCode, 400);
  assert.equal(wrong.json().code, 'OTP_INVALID');
  assert.equal(wrong.json().details.attemptsRemaining, 4);

  const verified = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...MOBILE, otp: devOtp } });
  assert.equal(verified.statusCode, 200);
  const { verificationToken } = verified.json().data;

  // A signup verification cannot be used to log in.
  const wrongStep = await call('POST', '/api/app/auth/login', { payload: { verificationToken, password: PASSWORD } });
  assert.equal(wrongStep.statusCode, 401);

  const weak = await call('POST', '/api/app/auth/register', {
    payload: { verificationToken, password: 'password1', confirmPassword: 'password1' },
  });
  assert.equal(weak.statusCode, 400);
  assert.equal(weak.json().code, 'WEAK_PASSWORD');

  const mismatch = await call('POST', '/api/app/auth/register', {
    payload: { verificationToken, password: PASSWORD, confirmPassword: 'Other@123' },
  });
  assert.equal(mismatch.statusCode, 400);
  assert.equal(mismatch.json().code, 'PASSWORD_MISMATCH');

  const registered = await call('POST', '/api/app/auth/register', {
    payload: { verificationToken, password: PASSWORD, confirmPassword: PASSWORD },
  });
  assert.equal(registered.statusCode, 201);
  const session = registered.json().data;
  assert.equal(session.profileSetupRequired, true);
  assert.match(session.user.accountId, /^BHY-\d{6}$/);
  assert.equal(session.user.fullName, 'Anaya');
  assert.equal(session.user.mobile, '9876543210');
  assert.equal(session.user.country, 'India');
  assert.equal(session.user.passwordHash, undefined);

  const reused = await call('POST', '/api/app/auth/register', {
    payload: { verificationToken, password: PASSWORD, confirmPassword: PASSWORD },
  });
  assert.equal(reused.statusCode, 401);

  const noAuth = await call('POST', '/api/app/auth/profile-setup', { payload: { avatar: 'avatar-3', fullName: 'Anaya' } });
  assert.equal(noAuth.statusCode, 401);

  const profile = await call('POST', '/api/app/auth/profile-setup', {
    token: session.token,
    payload: { avatar: 'avatar-3', fullName: 'Anaya', profileType: 'Personal' },
  });
  assert.equal(profile.statusCode, 200);
  assert.equal(profile.json().data.profileSetupRequired, false);
  assert.deepEqual(profile.json().data.profile, { name: 'Anaya', avatar: 'avatar-3', avatarUrl: null, type: 'Personal', dateOfBirth: null });

  // The app may send the profile type in any letter case, or leave it empty.
  for (const [sent, saved] of [['kids', 'Kids'], ['PERSONAL', 'Personal'], ['Kid', 'Kids'], ['Family', 'Family'], ['family', 'Family'], ['', 'Personal'], [null, 'Personal']]) {
    const typed = await call('POST', '/api/app/auth/profile-setup', {
      token: session.token,
      payload: { avatar: 'avatar-3', fullName: 'Anaya', profileType: sent },
    });
    assert.equal(typed.statusCode, 200, `${sent}: ${typed.body}`);
    assert.equal(typed.json().data.profile.type, saved);
  }
  const badType = await call('POST', '/api/app/auth/profile-setup', {
    token: session.token,
    payload: { avatar: 'avatar-3', fullName: 'Anaya', profileType: 'Business' },
  });
  assert.equal(badType.statusCode, 400);
  assert.equal(badType.json().code, 'PROFILE_TYPE_INVALID');

  const duplicate = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'X Y', ...MOBILE } });
  assert.equal(duplicate.statusCode, 409);

  // A user token never opens admin routes.
  assert.equal((await call('GET', '/api/admin/auth/me', { token: session.token })).statusCode, 401);
});

test('login: send OTP → verify → enter password; forgot password; logout', async t => {
  const { call } = await setup(t);
  const signupToken = await verifyContact(call, 'signup', MOBILE, { fullName: 'Anaya' });
  await call('POST', '/api/app/auth/register', { payload: { verificationToken: signupToken, password: PASSWORD, confirmPassword: PASSWORD } });

  const loginToken = await verifyContact(call, 'login', MOBILE);
  const wrong = await call('POST', '/api/app/auth/login', { payload: { verificationToken: loginToken, password: 'Wrong@123' } });
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.json().code, 'INVALID_PASSWORD');
  assert.equal(wrong.json().details.attemptsRemaining, 4);

  const login = await call('POST', '/api/app/auth/login', { payload: { verificationToken: loginToken, password: PASSWORD } });
  assert.equal(login.statusCode, 200);
  const token = login.json().data.token;
  assert.equal(login.json().data.user.mobile, '9876543210');

  const account = await call('GET', '/api/app/profile', { token });
  assert.equal(account.statusCode, 200);

  // The verification is single-use.
  const replay = await call('POST', '/api/app/auth/login', { payload: { verificationToken: loginToken, password: PASSWORD } });
  assert.equal(replay.statusCode, 401);

  // Forgot Password: after the login OTP, set a new password; other devices are signed out.
  const forgotToken = await verifyContact(call, 'login', MOBILE);
  const reset = await call('POST', '/api/app/auth/reset-password', {
    payload: { verificationToken: forgotToken, password: 'NewPass#2026', confirmPassword: 'NewPass#2026' },
  });
  assert.equal(reset.statusCode, 200);
  assert.equal((await call('GET', '/api/app/profile', { token })).statusCode, 401);
  const newToken = reset.json().data.token;
  assert.equal((await call('GET', '/api/app/profile', { token: newToken })).statusCode, 200);

  const oldPassword = await verifyContact(call, 'login', MOBILE);
  assert.equal(
    (await call('POST', '/api/app/auth/login', { payload: { verificationToken: oldPassword, password: PASSWORD } })).statusCode,
    401
  );

  assert.equal((await call('POST', '/api/app/auth/logout', { token: newToken })).statusCode, 200);
  assert.equal((await call('GET', '/api/app/profile', { token: newToken })).statusCode, 401);
});

test('refresh token: expired access token → refresh → new pair; old refresh token stops working', async t => {
  const { call, advance } = await setup(t);
  const signupToken = await verifyContact(call, 'signup', MOBILE, { fullName: 'Anaya' });
  const registered = await call('POST', '/api/app/auth/register', {
    payload: { verificationToken: signupToken, password: PASSWORD, confirmPassword: PASSWORD },
  });
  const first = registered.json().data;
  // The body has the access token only; the refresh token is the HttpOnly cookie.
  assert.deepEqual(Object.keys(first).filter(key => /refresh/i.test(key)), []);
  first.refreshToken = refreshCookie(registered);
  assert.equal(typeof first.refreshToken, 'string');
  assert.notEqual(first.refreshToken, first.token);
  const cookie = [].concat(registered.headers['set-cookie']).find(value => value.startsWith('bhiyu_refresh_token='));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Path=\/api\/app\/auth/);
  assert.match(cookie, /Max-Age=259\d{4}/); // 30 days

  // The access token lasts 7 days.
  advance(6 * 24 * 60 * 60 * 1000);
  assert.equal((await call('GET', '/api/app/profile', { token: first.token })).statusCode, 200);
  advance(24 * 60 * 60 * 1000 + 1);
  const expired = await call('GET', '/api/app/profile', { token: first.token });
  assert.equal(expired.statusCode, 401);
  assert.equal(expired.json().code, 'TOKEN_EXPIRED');

  // The cookie alone (no Authorization header) gets the new access token in `token`.
  const refreshed = await call('POST', '/api/app/auth/refresh-token', { headers: withCookie(first.refreshToken) });
  assert.equal(refreshed.statusCode, 200, refreshed.body);
  const second = refreshed.json().data;
  assert.equal(second.tokenType, 'Bearer');
  assert.equal(second.refreshToken, undefined);
  assert.notEqual(second.token, first.token);
  second.refreshToken = refreshCookie(refreshed);
  assert.ok(second.refreshToken);
  assert.notEqual(second.refreshToken, first.refreshToken);
  assert.equal((await call('GET', '/api/app/profile', { token: second.token })).statusCode, 200);

  // Rotation: the old refresh token and old access token no longer work.
  const reused = await call('POST', '/api/app/auth/refresh-token', { headers: withCookie(first.refreshToken) });
  assert.equal(reused.statusCode, 401);
  assert.equal(reused.json().code, 'REFRESH_TOKEN_INVALID');
  assert.equal((await call('GET', '/api/app/profile', { token: first.token })).json().code, 'USER_AUTH_REQUIRED');

  // No token, or an access token instead of the refresh token, is refused.
  const missing = await call('POST', '/api/app/auth/refresh-token');
  assert.equal(missing.statusCode, 401);
  assert.equal(missing.json().code, 'REFRESH_TOKEN_REQUIRED');
  // An empty JSON body with the JSON content type is accepted.
  const emptyJson = await call('POST', '/api/app/auth/refresh-token', {
    token: 'unknown-token',
    headers: { 'content-type': 'application/json' },
  });
  assert.equal(emptyJson.json().code, 'REFRESH_TOKEN_INVALID');

  // An access token is not a refresh token.
  assert.equal((await call('POST', '/api/app/auth/refresh-token', { token: second.token })).statusCode, 401);

  // A Bearer refresh token still works for clients without a cookie store.
  const viaBearer = await call('POST', '/api/app/auth/refresh-token', { token: second.refreshToken });
  assert.equal(viaBearer.statusCode, 200);
  second.refreshToken = refreshCookie(viaBearer);

  // Logout with only the refresh cookie (access token expired) ends the session and clears the cookie.
  advance(7 * 24 * 60 * 60 * 1000 + 1);
  const logout = await call('POST', '/api/app/auth/logout', { headers: withCookie(second.refreshToken) });
  assert.equal(logout.statusCode, 200);
  assert.equal(refreshCookie(logout), '');
  assert.equal((await call('POST', '/api/app/auth/refresh-token', { headers: withCookie(second.refreshToken) })).statusCode, 401);

  // A refresh token unused for 30 days expires.
  const loginToken = await verifyContact(call, 'login', MOBILE);
  const third = refreshCookie(await call('POST', '/api/app/auth/login', { payload: { verificationToken: loginToken, password: PASSWORD } }));
  advance(30 * 24 * 60 * 60 * 1000 + 1);
  assert.equal((await call('POST', '/api/app/auth/refresh-token', { headers: withCookie(third) })).statusCode, 401);
});

test('verify OTP finds the newest code by mobile alone, accepts a repeat verify and any mobile format', async t => {
  const { call } = await setup(t);
  const signupToken = await verifyContact(call, 'signup', MOBILE, { fullName: 'Anaya' });
  await call('POST', '/api/app/auth/register', { payload: { verificationToken: signupToken, password: PASSWORD, confirmPassword: PASSWORD } });

  // Login OTP sent, but the app verifies with purpose "signup" (or none): the login code is used.
  const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'login', countryCode: '+91', mobile: '+91 98765-43210' } });
  assert.equal(sent.statusCode, 200, sent.body);
  const otp = sent.json().data.devOtp;
  const wrongPurpose = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...MOBILE, otp } });
  assert.equal(wrongPurpose.statusCode, 200, wrongPurpose.body);
  assert.equal(wrongPurpose.json().data.purpose, 'login');
  assert.equal(wrongPurpose.json().data.isNewUser, false);

  // Verify & Continue tapped twice: the second call also works; only the newest token signs in.
  const again = await call('POST', '/api/app/auth/verify-otp', { payload: { countryCode: '+91', mobile: '919876543210', otp } });
  assert.equal(again.statusCode, 200, again.body);
  const stale = await call('POST', '/api/app/auth/login', { payload: { verificationToken: wrongPurpose.json().data.verificationToken, password: PASSWORD } });
  assert.equal(stale.statusCode, 401);
  const login = await call('POST', '/api/app/auth/login', { payload: { verificationToken: again.json().data.verificationToken, password: PASSWORD } });
  assert.equal(login.statusCode, 200, login.body);

  // After sign-in the code is used up.
  const used = await call('POST', '/api/app/auth/verify-otp', { payload: { ...MOBILE, otp } });
  assert.equal(used.json().code, 'OTP_NOT_FOUND');
  // Leading 0 is fine too.
  const zero = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Ravi', countryCode: '+91', mobile: '09876543210' } });
  assert.equal(zero.json().code, 'ACCOUNT_EXISTS');
});

test('a token signed with an earlier JWT secret asks for a refresh instead of signing out', async t => {
  const store = createMemoryAuthStore();
  const first = await setup(t, { store, config: { jwtSecret: 'first-secret-that-is-long-enough-for-hs256-signing' } });
  const signupToken = await verifyContact(first.call, 'signup', MOBILE, { fullName: 'Anaya' });
  const registered = await first.call('POST', '/api/app/auth/register', {
    payload: { verificationToken: signupToken, password: PASSWORD, confirmPassword: PASSWORD },
  });
  const session = { ...registered.json().data, refreshToken: refreshCookie(registered) };

  // Server restarts with another secret (e.g. JWT_SECRET was empty).
  const second = await setup(t, { store, config: { jwtSecret: 'second-secret-that-is-long-enough-for-hs256-signing' } });
  const old = await second.call('GET', '/api/app/profile', { token: session.token });
  assert.equal(old.statusCode, 401);
  assert.equal(old.json().code, 'TOKEN_EXPIRED');
  const refreshed = await second.call('POST', '/api/app/auth/refresh-token', { headers: withCookie(session.refreshToken) });
  assert.equal(refreshed.statusCode, 200, refreshed.body);
  assert.equal((await second.call('GET', '/api/app/profile', { token: refreshed.json().data.token })).statusCode, 200);

  // A made-up token is still refused outright.
  const forged = await second.call('GET', '/api/app/profile', { token: 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEiLCJyb2xlIjoiVVNFUiJ9.x' });
  assert.equal(forged.json().code, 'USER_AUTH_REQUIRED');
});

test('login locks the verification after 5 wrong passwords', async t => {
  const { call } = await setup(t);
  const signupToken = await verifyContact(call, 'signup', MOBILE, { fullName: 'Anaya' });
  await call('POST', '/api/app/auth/register', { payload: { verificationToken: signupToken, password: PASSWORD, confirmPassword: PASSWORD } });

  const loginToken = await verifyContact(call, 'login', MOBILE);
  let last;
  for (let i = 0; i < 5; i += 1) {
    last = await call('POST', '/api/app/auth/login', { payload: { verificationToken: loginToken, password: 'Wrong@123' } });
  }
  assert.equal(last.statusCode, 429);
  assert.equal(last.json().code, 'TOO_MANY_PASSWORD_ATTEMPTS');
  const after = await call('POST', '/api/app/auth/login', { payload: { verificationToken: loginToken, password: PASSWORD } });
  assert.equal(after.statusCode, 401);
});

test('email OTP: resend cooldown, newest code only, expiry and attempt limit', async t => {
  const { call, advance } = await setup(t);
  const contact = { email: 'Name@Gmail.com' };

  const first = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Name', ...contact } });
  assert.equal(first.statusCode, 200);
  assert.equal(first.json().data.destination, 'name@gmail.com');

  const tooSoon = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Name', ...contact } });
  assert.equal(tooSoon.statusCode, 429);
  assert.equal(tooSoon.json().code, 'OTP_RESEND_TOO_SOON');

  advance(30_000);
  const second = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Name', ...contact } });
  assert.equal(second.statusCode, 200);
  const firstOtp = first.json().data.devOtp;
  const latestOtp = second.json().data.devOtp;
  if (firstOtp !== latestOtp) {
    const stale = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...contact, otp: firstOtp } });
    assert.equal(stale.statusCode, 400);
  }

  advance(5 * 60 * 1000 + 1);
  const expired = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...contact, otp: latestOtp } });
  assert.equal(expired.statusCode, 400);
  assert.equal(expired.json().code, 'OTP_EXPIRED');

  const fresh = (await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Name', ...contact } })).json().data;
  const wrongCode = fresh.devOtp === '9999' ? '0000' : '9999';
  for (let i = 0; i < 5; i += 1) {
    await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...contact, otp: wrongCode } });
  }
  const blocked = await call('POST', '/api/app/auth/verify-otp', { payload: { purpose: 'signup', ...contact, otp: fresh.devOtp } });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().code, 'OTP_TOO_MANY_ATTEMPTS');
});

test('edit profile: one API updates account information and profile', async t => {
  const { call } = await setup(t);
  const signupToken = await verifyContact(call, 'signup', MOBILE, { fullName: 'Anaya' });
  const token = (await call('POST', '/api/app/auth/register', {
    payload: { verificationToken: signupToken, password: PASSWORD, confirmPassword: PASSWORD },
  })).json().data.token;

  // A second account to test duplicate email/mobile.
  const otherToken = await verifyContact(call, 'signup', { email: 'taken@example.com' }, { fullName: 'Other' });
  await call('POST', '/api/app/auth/register', { payload: { verificationToken: otherToken, password: PASSWORD, confirmPassword: PASSWORD } });

  // One call can save every field from both screens.
  const updated = await call('PUT', '/api/app/profile', {
    token,
    payload: {
      fullName: 'Anaya Sharma',
      profileName: 'Anaya',
      avatar: 'avatar-2',
      email: 'Anaya@Email.com',
      countryCode: '+91',
      mobile: '9876543210',
      country: 'India',
      dateOfBirth: '1998-04-20',
    },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().data.fullName, 'Anaya Sharma');
  assert.equal(updated.json().data.email, 'anaya@email.com');
  assert.equal(updated.json().data.country, 'India');
  assert.deepEqual(updated.json().data.profile, { name: 'Anaya', avatar: 'avatar-2', avatarUrl: null, type: 'Personal', dateOfBirth: '1998-04-20' });

  // Old separate endpoints are gone.
  assert.equal((await call('PUT', '/api/app/account', { token, payload: { fullName: 'X Y' } })).statusCode, 404);

  const taken = await call('PUT', '/api/app/profile', { token, payload: { email: 'taken@example.com' } });
  assert.equal(taken.statusCode, 409);
  assert.equal(taken.json().code, 'EMAIL_TAKEN');

  const badCountry = await call('PUT', '/api/app/profile', { token, payload: { country: 'Mars' } });
  assert.equal(badCountry.statusCode, 400);

  const profile = await call('PUT', '/api/app/profile', {
    token,
    payload: { profileName: 'Anaya', avatar: 'avatar-3', dateOfBirth: '1998-04-21' },
  });
  assert.equal(profile.statusCode, 200);
  assert.deepEqual(profile.json().data.profile, { name: 'Anaya', avatar: 'avatar-3', avatarUrl: null, type: 'Personal', dateOfBirth: '1998-04-21' });

  const badDate = await call('PUT', '/api/app/profile', { token, payload: { dateOfBirth: '1998-02-30' } });
  assert.equal(badDate.statusCode, 400);

  // The new email now works for login too.
  const emailLogin = await verifyContact(call, 'login', { email: 'anaya@email.com' });
  const login = await call('POST', '/api/app/auth/login', { payload: { verificationToken: emailLogin, password: PASSWORD } });
  assert.equal(login.statusCode, 200);
});

test('production never exposes OTPs and refuses OTP sends without a delivery provider', async t => {
  const authServices = createAuthServices({ config: { nodeEnv: 'production', exposeDevOtp: true } });
  const app = await buildApp({ config: { nodeEnv: 'production' }, authServices });
  t.after(() => app.close());
  const payload = { purpose: 'signup', fullName: 'Prod User', email: 'a@b.co' };

  const res = await app.inject({ method: 'POST', url: '/api/app/auth/send-otp', payload });
  assert.equal(res.statusCode, 503);
  assert.equal(res.json().code, 'OTP_DELIVERY_NOT_CONFIGURED');

  const outbox = [];
  const withSender = createAuthServices({
    config: { nodeEnv: 'production', exposeDevOtp: true },
    otpSender: { send: async message => outbox.push(message) },
  });
  const prodApp = await buildApp({ config: { nodeEnv: 'production' }, authServices: withSender });
  t.after(() => prodApp.close());
  const sent = await prodApp.inject({ method: 'POST', url: '/api/app/auth/send-otp', payload });
  assert.equal(sent.statusCode, 200);
  assert.equal(sent.json().data.devOtp, undefined);
  assert.equal(outbox.length, 1);

  await withSender.admin.ensureBootstrapAdmin(ADMIN);
  const login = await prodApp.inject({ method: 'POST', url: '/api/admin/auth/login', payload: ADMIN });
  assert.match(login.headers['set-cookie'], /; Secure$/);
});

test('doc/postman.json auth folders run top to bottom without errors', async t => {
  const collectionPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../doc/postman.json');
  const collection = JSON.parse(readFileSync(collectionPath, 'utf8'));
  const folders = collection.item.filter(folder => /Auth/.test(folder.name));
  assert.deepEqual(folders.map(folder => folder.name), ['05. Admin Auth', '06. User Auth']);

  const { app } = await setup(t);
  const values = Object.fromEntries(collection.variable.map(item => [item.key, item.value]));
  const resolve = text => text.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');
  // Postman keeps cookies and sends the refresh cookie back to /api/app/auth by itself.
  let jar = null;

  for (const folder of folders) {
    for (const entry of folder.item) {
      // Needs a real Firebase ID token from a Google sign-in on a device (covered in google.test.js).
      if (entry.name === 'Continue with Google') continue;
      const { request } = entry;
      // Tokens are in the Authorization tab (Bearer Token), as Postman sends them.
      const bearer = request.auth?.type === 'bearer' ? request.auth.bearer.find(item => item.key === 'token')?.value : null;
      assert.ok(!request.header?.some(header => header.key === 'Authorization'), `${entry.name}: token belongs in the Authorization tab`);
      const res = await app.inject({
        method: request.method,
        url: resolve(request.url.raw.replace('{{baseUrl}}', '/api')),
        payload: request.body?.raw ? JSON.parse(resolve(request.body.raw)) : undefined,
        headers: {
          ...(bearer ? { authorization: `Bearer ${resolve(bearer)}` } : {}),
          ...(jar && request.url.raw.includes('/app/auth/') ? { cookie: jar } : {}),
        },
      });
      const set = [].concat(res.headers['set-cookie'] || []).find(value => value.startsWith('bhiyu_refresh_token='));
      if (set) jar = set.split(';')[0];
      assert.ok(res.statusCode < 400, `${entry.name} returned ${res.statusCode}: ${res.body}`);

      // Same values the collection's test scripts save.
      const data = res.json().data || {};
      if (data.token) values[request.url.raw.includes('/admin/') ? 'adminToken' : 'userToken'] = data.token;
      if (data.devOtp) values.otp = data.devOtp;
      if (data.verificationToken) values.verificationToken = data.verificationToken;
      if (data.refreshToken) values.refreshToken = data.refreshToken;
    }
  }
});

test('file-backed auth store keeps accounts across restarts and stores only hashes', async t => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'bhiyu-auth-store-'));
  t.after(() => rmSync(tempDir, { recursive: true, force: true }));
  const filePath = path.join(tempDir, 'auth.json');

  const { call } = await setup(t, { store: createMemoryAuthStore({ filePath }) });
  const adminToken = (await call('POST', '/api/admin/auth/login', { payload: ADMIN })).json().data.token;
  const contact = { countryCode: '+91', mobile: '9123456789' };
  const signupToken = await verifyContact(call, 'signup', contact, { fullName: 'Kabir' });
  const registered = await call('POST', '/api/app/auth/register', {
    payload: { verificationToken: signupToken, password: PASSWORD, confirmPassword: PASSWORD },
  });
  const userSession = { ...registered.json().data, refreshToken: refreshCookie(registered) };

  const raw = readFileSync(filePath, 'utf8');
  const secrets = [adminToken, userSession.token, userSession.refreshToken, signupToken, `"${ADMIN.password}"`, PASSWORD];
  for (const secret of secrets) {
    assert.ok(!raw.includes(secret), 'secrets must not be stored in plain text');
  }
  const saved = JSON.parse(raw);
  assert.match(saved.admins[0].passwordHash, /^\$2[aby]\$12\$/);
  assert.match(saved.users[0].passwordHash, /^\$2[aby]\$12\$/);

  const restarted = createMemoryAuthStore({ filePath });
  assert.equal(await restarted.countAdmins(), 1);
  assert.ok(await restarted.findUserByMobile('+91', '9123456789'));
});

test('Swagger UI and OpenAPI spec are served and list every auth API', async t => {
  const { call } = await setup(t);
  const ui = await call('GET', '/api/docs/');
  assert.equal(ui.statusCode, 200);
  assert.match(ui.headers['content-type'], /html/);

  const spec = (await call('GET', '/api/docs/json')).json();
  assert.equal(spec.openapi, '3.0.3');
  for (const [method, route] of [
    ['post', '/api/app/auth/send-otp'],
    ['post', '/api/app/auth/verify-otp'],
    ['post', '/api/app/auth/register'],
    ['post', '/api/app/auth/login'],
    ['post', '/api/app/auth/reset-password'],
    ['post', '/api/app/auth/refresh-token'],
    ['post', '/api/app/auth/logout'],
    ['post', '/api/app/auth/profile-setup'],
    ['get', '/api/app/profile'],
    ['put', '/api/app/profile'],
    ['post', '/api/admin/auth/login'],
    ['get', '/api/app/faqs'],
  ]) {
    assert.ok(spec.paths[route]?.[method]?.summary, `${method.toUpperCase()} ${route} missing from Swagger`);
  }
  assert.deepEqual(spec.paths['/api/app/auth/refresh-token'].post.security, [{ refreshCookie: [] }]);
  assert.deepEqual(Object.keys(spec.components.securitySchemes).sort(), ['adminToken', 'refreshCookie', 'userToken']);

  const off = await buildApp({ config: { apiDocs: false } });
  t.after(() => off.close());
  assert.equal((await off.inject({ method: 'GET', url: '/api/docs/json' })).statusCode, 404);
  assert.equal((await off.inject({ method: 'GET', url: '/api/health' })).statusCode, 200);
});
