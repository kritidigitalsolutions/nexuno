import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { createAuthServices } from '../src/auth/index.js';
import { createFirebaseGoogleVerifier, loadFirebaseServiceAccount } from '../src/auth/google.js';
import { createMemoryAuthStore } from '../src/storage/authStore.js';
import { UnauthorizedError } from '../src/errors/AppError.js';

const PASSWORD = 'Bhiyu@123';

/** Stands in for Firebase: each "ID token" names a Google profile. */
function fakeGoogle(profiles) {
  return {
    async verify(idToken) {
      const profile = profiles[idToken];
      if (!profile) throw new UnauthorizedError('Google sign-in could not be verified. Try again.', 'GOOGLE_TOKEN_INVALID');
      return profile;
    },
  };
}

async function setup(t, googleVerifier) {
  const store = createMemoryAuthStore();
  const authServices = createAuthServices({
    store,
    config: { exposeDevOtp: true },
    otpSender: { send: async () => {} },
    googleVerifier,
  });
  const app = await buildApp({ authServices });
  t.after(() => app.close());
  const call = async (method, url, { payload, token } = {}) => {
    const response = await app.inject({ method, url, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: response.statusCode, body: response.json() };
  };
  return { call, store };
}

const ANAYA = { googleId: 'google-sub-1', email: 'anaya@gmail.com', emailVerified: true, name: 'Anaya Sharma', picture: '' };
const TOKEN_A = 'firebase-id-token-anaya-0000';

test('Continue with Google signs up a new user, then signs the same user in', async t => {
  const { call, store } = await setup(t, fakeGoogle({ [TOKEN_A]: ANAYA }));

  const first = await call('POST', '/api/app/auth/google', { payload: { idToken: TOKEN_A } });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const { data } = first.body;
  assert.equal(data.isNewUser, true);
  assert.equal(data.profileSetupRequired, true);
  assert.equal(data.user.email, 'anaya@gmail.com');
  assert.equal(data.user.fullName, 'Anaya Sharma');
  assert.equal(data.user.hasPassword, false);
  assert.equal(data.user.googleLinked, true);
  // Access token in the body; the refresh token is the HttpOnly cookie only.
  assert.ok(data.token && !data.refreshToken);
  assert.equal((await call('GET', '/api/app/profile', { token: data.token })).status, 200);

  const again = await call('POST', '/api/app/auth/google', { payload: { idToken: TOKEN_A } });
  assert.equal(again.body.data.isNewUser, false);
  assert.equal(again.body.data.user.id, data.user.id);
  assert.equal((await store.findUserByGoogleId('google-sub-1')).id, data.user.id);

  // A Google-only account has no password: password login explains what to do.
  const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'login', email: 'anaya@gmail.com' } });
  const verified = await call('POST', '/api/app/auth/verify-otp', {
    payload: { purpose: 'login', email: 'anaya@gmail.com', otp: sent.body.data.devOtp },
  });
  const login = await call('POST', '/api/app/auth/login', {
    payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD },
  });
  assert.equal(login.status, 401);
  assert.equal(login.body.code, 'PASSWORD_NOT_SET');

  // Forgot Password then sets one, and both ways work.
  const reset = await call('POST', '/api/app/auth/reset-password', {
    payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD, confirmPassword: PASSWORD },
  });
  assert.equal(reset.status, 200);
  assert.equal(reset.body.data.user.hasPassword, true);
  assert.equal(reset.body.data.user.googleLinked, true);
});

test('Continue with Google links an existing email account', async t => {
  const { call } = await setup(t, fakeGoogle({ [TOKEN_A]: ANAYA }));
  const sent = await call('POST', '/api/app/auth/send-otp', { payload: { purpose: 'signup', fullName: 'Anaya', email: 'anaya@gmail.com' } });
  const verified = await call('POST', '/api/app/auth/verify-otp', {
    payload: { purpose: 'signup', email: 'anaya@gmail.com', otp: sent.body.data.devOtp },
  });
  const registered = await call('POST', '/api/app/auth/register', {
    payload: { verificationToken: verified.body.data.verificationToken, password: PASSWORD, confirmPassword: PASSWORD },
  });
  assert.equal(registered.body.data.user.googleLinked, false);

  const google = await call('POST', '/api/app/auth/google', { payload: { idToken: TOKEN_A } });
  assert.equal(google.status, 200);
  assert.equal(google.body.data.isNewUser, false);
  assert.equal(google.body.data.user.id, registered.body.data.user.id);
  assert.equal(google.body.data.user.googleLinked, true);
  assert.equal(google.body.data.user.hasPassword, true);
});

test('Continue with Google refuses unverified emails, bad tokens, suspended accounts and a missing setup', async t => {
  const { call, store } = await setup(
    t,
    fakeGoogle({
      [TOKEN_A]: ANAYA,
      'firebase-id-token-unverified-00': { ...ANAYA, googleId: 'google-sub-2', email: 'x@gmail.com', emailVerified: false },
    })
  );
  const unverified = await call('POST', '/api/app/auth/google', { payload: { idToken: 'firebase-id-token-unverified-00' } });
  assert.equal(unverified.status, 400);
  assert.equal(unverified.body.code, 'GOOGLE_EMAIL_REQUIRED');

  const missing = await call('POST', '/api/app/auth/google', { payload: {} });
  assert.equal(missing.status, 400);
  const forged = await call('POST', '/api/app/auth/google', { payload: { idToken: 'firebase-id-token-unknown-0000' } });
  assert.equal(forged.status, 401);
  assert.equal(forged.body.code, 'GOOGLE_TOKEN_INVALID');

  const created = await call('POST', '/api/app/auth/google', { payload: { idToken: TOKEN_A } });
  await store.updateUser(created.body.data.user.id, { status: 'blocked' });
  const blocked = await call('POST', '/api/app/auth/google', { payload: { idToken: TOKEN_A } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'ACCOUNT_SUSPENDED');

  const { call: noGoogle } = await setup(t, null);
  const off = await noGoogle('POST', '/api/app/auth/google', { payload: { idToken: TOKEN_A } });
  assert.equal(off.status, 503);
  assert.equal(off.body.code, 'GOOGLE_SIGN_IN_NOT_CONFIGURED');
});

test('the Firebase verifier rejects tokens it cannot verify; service accounts load from env or keys/', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = {
    type: 'service_account',
    project_id: 'bhiyu-test',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    client_email: 'test@bhiyu-test.iam.gserviceaccount.com',
  };
  const verifier = createFirebaseGoogleVerifier({ serviceAccount: account });
  await assert.rejects(verifier.verify('not-a-jwt'), error => error.code === 'GOOGLE_TOKEN_INVALID');

  assert.equal(loadFirebaseServiceAccount({ json: JSON.stringify(account) }).project_id, 'bhiyu-test');
  assert.equal(loadFirebaseServiceAccount({ json: Buffer.from(JSON.stringify(account)).toString('base64') }).project_id, 'bhiyu-test');
  assert.throws(() => loadFirebaseServiceAccount({ json: '{"type":"other"}' }), /not valid/);

  const dir = mkdtempSync(path.join(tmpdir(), 'bhiyu-keys-'));
  try {
    assert.equal(loadFirebaseServiceAccount({ keysDir: dir }), null);
    writeFileSync(path.join(dir, 'bhiyu-test-firebase-adminsdk-abc.json'), JSON.stringify(account));
    assert.equal(loadFirebaseServiceAccount({ keysDir: dir }).client_email, account.client_email);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
