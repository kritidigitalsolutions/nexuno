import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { createAuthServices, createDefaultOtpSender } from '../src/auth/index.js';
import { createOtpRouter, createSmtpEmailSender } from '../src/auth/providers.js';
import { createMemoryAuthStore } from '../src/storage/authStore.js';

const EMAIL = 'anaya@example.com';

/** SMTP sender over a fake transport that keeps the emails it was asked to send. */
function fakeSmtp({ fail = false } = {}) {
  const outbox = [];
  const sender = createSmtpEmailSender({
    user: 'nexuno.bhiyu@gmail.com',
    pass: 'unused',
    transport: {
      verify: async () => true,
      sendMail: async mail => {
        if (fail) throw new Error('Invalid login');
        outbox.push(mail);
        return { messageId: String(outbox.length) };
      },
    },
  });
  return { sender, outbox };
}

test('a support reply goes out as a plain text email from the same account', async () => {
  const { sender, outbox } = fakeSmtp();
  await sender.sendMessage({ to: EMAIL, subject: 'Re: No sound', text: 'Please update the app.' });
  assert.deepEqual([outbox[0].to, outbox[0].subject, outbox[0].text], [EMAIL, 'Re: No sound', 'Please update the app.']);
  await sender.send({ destination: EMAIL, otp: '0042', purpose: 'parental_pin' });
  assert.equal(outbox[1].subject, '0042 is your Nexuno Parental PIN code');
  assert.match(outbox[1].text, /set a new Parental PIN/);
  assert.match(outbox[0].from, /nexuno\.bhiyu@gmail\.com/);
});

async function setup(t, email) {
  // exposeDevOtp off: the code must be read from the email, as in the app.
  const authServices = createAuthServices({
    store: createMemoryAuthStore(),
    config: { exposeDevOtp: false },
    otpSender: createOtpRouter({ email, mobile: null }),
    logger: { error() {}, info() {}, log() {} },
  });
  const app = await buildApp({ authServices });
  t.after(() => app.close());
  return async (url, payload, token) => {
    const response = await app.inject({
      method: 'POST',
      url,
      payload,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    return { status: response.statusCode, body: response.json() };
  };
}

const codeFrom = mail => /verification code: (\d{6})\b/.exec(mail.text)[1];

test('email sign up and login: the OTP that arrives by email signs in', async t => {
  const { sender, outbox } = fakeSmtp();
  const post = await setup(t, sender);

  const sent = await post('/api/app/auth/send-otp', { purpose: 'signup', fullName: 'Anaya Sharma', email: EMAIL });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(sent.body.data.devOtp, undefined);
  assert.equal(outbox.length, 1);
  const [mail] = outbox;
  assert.equal(mail.to, EMAIL);
  assert.equal(mail.from, '"Nexuno" <nexuno.bhiyu@gmail.com>');
  const signupCode = codeFrom(mail);
  assert.match(mail.subject, new RegExp(`^${signupCode} is your Nexuno sign up code$`));
  assert.ok(mail.html.includes(signupCode));

  const verified = await post('/api/app/auth/verify-otp', { purpose: 'signup', email: EMAIL, otp: signupCode });
  assert.equal(verified.status, 200);
  const registered = await post('/api/app/auth/register', {
    verificationToken: verified.body.data.verificationToken,
  });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.data.user.email, EMAIL);
  assert.equal(registered.body.data.profileSetupRequired, true);

  const loginSent = await post('/api/app/auth/send-otp', { purpose: 'login', email: EMAIL });
  assert.equal(loginSent.status, 200);
  assert.match(outbox[1].subject, /login code$/);
  assert.doesNotMatch(outbox[1].text, /password/i);
  const loginVerified = await post('/api/app/auth/verify-otp', { purpose: 'login', email: EMAIL, otp: codeFrom(outbox[1]) });
  const login = await post('/api/app/auth/login', { verificationToken: loginVerified.body.data.verificationToken });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.id, registered.body.data.user.id);
});

test('email OTP delivery failure answers 503 and the user can resend at once', async t => {
  const failing = fakeSmtp({ fail: true });
  const post = await setup(t, failing.sender);
  const sent = await post('/api/app/auth/send-otp', { purpose: 'signup', fullName: 'Anaya', email: EMAIL });
  assert.equal(sent.status, 503);
  assert.equal(sent.body.code, 'OTP_DELIVERY_FAILED');
  const again = await post('/api/app/auth/send-otp', { purpose: 'signup', fullName: 'Anaya', email: EMAIL });
  assert.equal(again.body.code, 'OTP_DELIVERY_FAILED', 'no resend cooldown after a failed send');

  const mobile = await post('/api/app/auth/send-otp', { purpose: 'signup', fullName: 'Anaya', countryCode: '+91', mobile: '9876543210' });
  assert.equal(mobile.status, 503);
  assert.equal(mobile.body.code, 'OTP_DELIVERY_NOT_CONFIGURED');
});

test('default OTP sender: SMTP for email when configured; production has no console fallback', () => {
  const production = createDefaultOtpSender({ nodeEnv: 'production', email: { user: 'a@gmail.com', pass: 'x' } });
  assert.equal(production.supports('email'), true);
  assert.equal(production.supports('mobile'), false);
  const bare = createDefaultOtpSender({ nodeEnv: 'production' });
  assert.equal(bare.supports('email'), false);
  const development = createDefaultOtpSender({ nodeEnv: 'development' }, { info() {} });
  assert.equal(development.supports('email'), true);
  assert.equal(development.supports('mobile'), true);
});
