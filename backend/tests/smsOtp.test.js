import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { createAuthServices, createDefaultOtpSender } from '../src/auth/index.js';
import { createOtpRouter, createSmsGatewayHubSender, missingSmsSettings } from '../src/auth/providers.js';
import { createMemoryAuthStore } from '../src/storage/authStore.js';

// Not real credentials; no test reaches the gateway.
const SMS = {
  baseUrl: 'https://sms.test',
  apiKey: 'test-api-key',
  senderId: 'NEXUNO',
  entityId: '1700000000000000001',
  templateId: '1770000000000000002',
  route: '47',
  text: 'Dear Customer, your OTP for NEXUNO App login is {{otp}}. Please do not share this OTP with anyone. Visit: https://nexuno.io',
};
const MOBILE = { countryCode: '+91', mobile: '9876543210' };

/** SMSGatewayHub stand-in that keeps the requests it gets. `answer` replaces the usual success. */
function fakeGateway(answer = { ErrorCode: '000', ErrorMessage: 'Success', JobId: '20047' }) {
  const requests = [];
  const gateway = { requests, answer };
  gateway.fetchImpl = async (url, options) => {
    requests.push({ url, method: options.method, body: options.body && JSON.parse(options.body) });
    if (gateway.answer instanceof Error) throw gateway.answer;
    return gateway.answer instanceof Response ? gateway.answer.clone() : Response.json(gateway.answer);
  };
  return gateway;
}

async function setup(t, gateway) {
  const logs = [];
  const log = line => logs.push(line);
  const logger = { error: log, info: log, log };
  const authServices = createAuthServices({
    store: createMemoryAuthStore(),
    config: { exposeDevOtp: false },
    otpSender: createOtpRouter({ mobile: createSmsGatewayHubSender({ ...SMS, fetchImpl: gateway.fetchImpl, logger }) }),
    logger,
  });
  const app = await buildApp({ authServices });
  t.after(() => app.close());
  const post = async (path, payload) => {
    const response = await app.inject({ method: 'POST', url: `/api/app/auth/${path}`, payload });
    return { status: response.statusCode, body: response.json() };
  };
  return { post, logs };
}

const codeFrom = request => /login is (\d{4})\./.exec(request.body.Messages[0].Text)[1];

test('mobile sign up and login: the OTP that arrives by SMS signs in', async t => {
  const gateway = fakeGateway();
  const { post, logs } = await setup(t, gateway);

  const sent = await post('send-otp', { purpose: 'signup', fullName: 'Anaya Sharma', ...MOBILE });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(sent.body.data.devOtp, undefined);
  const signupCode = codeFrom(gateway.requests[0]);
  assert.deepEqual(gateway.requests, [
    {
      url: 'https://sms.test/api/mt/SendSMS',
      method: 'POST',
      body: {
        Account: {
          APIKey: SMS.apiKey,
          SenderId: 'NEXUNO',
          Channel: 'OTP',
          DCS: '0',
          EntityId: SMS.entityId,
          Route: '47',
        },
        Messages: [
          { Number: '919876543210', Text: SMS.text.replace('{{otp}}', signupCode), DLTTemplateId: SMS.templateId },
        ],
      },
    },
  ]);

  const verified = await post('verify-otp', { ...MOBILE, otp: signupCode });
  const registered = await post('register', { verificationToken: verified.body.data.verificationToken });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.data.user.mobile, MOBILE.mobile);

  await post('send-otp', { purpose: 'login', ...MOBILE });
  const loginCode = codeFrom(gateway.requests[1]);
  const loginVerified = await post('verify-otp', { ...MOBILE, otp: loginCode });
  const login = await post('login', { verificationToken: loginVerified.body.data.verificationToken });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.id, registered.body.data.user.id);

  // The JobId is logged to find the delivery report; the code, key and full number are not.
  assert.equal(logs.length, 2);
  assert.match(logs[0], /\*{6}3210 \(JobId 20047\)/);
  for (const secret of [`${signupCode}.`, SMS.apiKey, MOBILE.mobile]) assert.ok(!logs.join('\n').includes(secret));
});

test('SMS failure answers 503, logs the gateway reason and the user can resend at once', async t => {
  const gateway = fakeGateway();
  const { post, logs } = await setup(t, gateway);
  const payload = { purpose: 'signup', fullName: 'Anaya', ...MOBILE };
  const cases = [
    [{ ErrorCode: '21', ErrorMessage: 'Insufficient credits', JobId: null }, /SMSGatewayHub 21: Insufficient credits/],
    [{ ErrorMessage: 'no code' }, /SMSGatewayHub HTTP 200: no code/],
    [new Response('<html>Bad gateway</html>', { status: 502 }), /SMSGatewayHub HTTP 502: unexpected answer/],
    [new Error('fetch failed'), /fetch failed/],
  ];
  for (const [answer, reason] of cases) {
    gateway.answer = answer;
    const sent = await post('send-otp', payload);
    assert.equal(sent.status, 503);
    assert.equal(sent.body.code, 'OTP_DELIVERY_FAILED');
    assert.match(logs.at(-1), reason);
    assert.doesNotMatch(logs.at(-1) + sent.body.message, new RegExp(SMS.apiKey));
  }
  gateway.answer = { ErrorCode: '000', JobId: '1' };
  assert.equal((await post('send-otp', payload)).status, 200, 'no resend cooldown after a failed send');
});

test('numbers the Indian DLT route cannot reach are refused without calling the gateway', async t => {
  const gateway = fakeGateway();
  const { post } = await setup(t, gateway);
  for (const contact of [{ countryCode: '+1', mobile: '2025550123' }, { countryCode: '+91', mobile: '1234567890' }]) {
    const sent = await post('send-otp', { purpose: 'signup', fullName: 'Anaya', ...contact });
    assert.equal(sent.status, 503, JSON.stringify(sent.body));
    assert.equal(sent.body.code, 'OTP_DELIVERY_NOT_CONFIGURED');
  }
  assert.equal(gateway.requests.length, 0);
});

test('mobile OTP is on in production only with complete SMS settings', async () => {
  const production = createDefaultOtpSender({ nodeEnv: 'production', sms: SMS });
  assert.equal(production.supports('mobile', '+919876543210'), true);
  assert.equal(production.supports('mobile', '+12025550123'), false);
  assert.equal(production.supports('email'), false);

  assert.deepEqual(missingSmsSettings(SMS), []);
  assert.deepEqual(missingSmsSettings({ ...SMS, apiKey: '' }), ['SMS_GH_API_KEY']);
  const noPlaceholder = { ...SMS, text: 'Your OTP is 1234' };
  assert.deepEqual(missingSmsSettings(noPlaceholder), ['SMS_GH_OTP_TEXT (with {{otp}} in it)']);
  assert.equal(createDefaultOtpSender({ nodeEnv: 'production', sms: noPlaceholder }).supports('mobile'), false);

  const gateway = fakeGateway({ ErrorCode: '0', ErrorMessage: 'Success', Balance: 'Unified Credits:50000' });
  assert.equal(await createSmsGatewayHubSender({ ...SMS, fetchImpl: gateway.fetchImpl }).verify(), 'Unified Credits:50000');
  assert.match(gateway.requests[0].url, /\/api\/mt\/GetBalance\?APIKey=test-api-key$/);
});
