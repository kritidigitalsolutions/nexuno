import test from 'node:test';
import assert from 'node:assert/strict';
import { runOnce } from '../src/models/AppConfig.js';
import { Faq } from '../src/models/Faq.js';
import { seedAppSupportData } from '../src/seeds/seed.js';
import { startApp, useDatabase } from './adminHarness.js';

useDatabase('bhiyu_admin_app_test');

test('the new admin APIs need an admin session', async t => {
  const { call } = await startApp(t);
  for (const url of ['/company', '/pages', '/faqs', '/support-tickets', '/settings', '/ad-units', '/activity', '/analytics']) {
    const { status, body } = await call('GET', `/admin${url}`);
    assert.equal(`${url} ${status} ${body.code}`, `${url} 401 ADMIN_AUTH_REQUIRED`);
  }
});

test('company profile: defaults, save, and what the app gets', async t => {
  const { admin, refused, must } = await startApp(t);
  assert.equal((await admin('GET', '/company')).name, 'Nexuno');
  const saved = await admin('PUT', '/company', { email: 'help@nexuno.io', phone: '+91 98765 43210', address: 'Lucknow' });
  assert.equal(saved.legalName, 'Bhiyu Universum LLP');
  assert.deepEqual(await must('GET', '/app/company'), saved);
  assert.equal((await must('GET', '/app/help-support')).supportEmail, 'help@nexuno.io');
  assert.equal(await refused('PUT', '/company', { email: 'nope' }), '400 VALIDATION_ERROR');
  assert.equal(await refused('PUT', '/company', { website: 'javascript:alert(1)' }), '400 VALIDATION_ERROR');
});

test('pages: add, publish, edit, hide and delete; the app only gets published ones', async t => {
  const { admin, refused, must, call } = await startApp(t);
  const page = await admin('POST', '/pages', { name: 'Privacy Policy', group: 'legal', body: 'We keep little.' });
  assert.equal(page.slug, 'privacy-policy');
  assert.equal(page.state, 'Draft');
  assert.deepEqual(await must('GET', '/app/pages'), []);
  assert.equal(await refused('POST', '/pages', { name: 'Privacy policy' }), '409 PAGE_EXISTS');

  await admin('PATCH', `/pages/${page.id}`, { state: 'Published', name: 'Privacy' });
  assert.deepEqual((await must('GET', '/app/pages?group=legal')).map(item => [item.slug, item.title]), [['privacy-policy', 'Privacy']]);
  assert.deepEqual(await must('GET', '/app/pages?group=info'), []);
  assert.equal((await must('GET', '/app/pages/privacy-policy')).body, 'We keep little.');
  assert.equal(await refused('PATCH', `/pages/${page.id}`, { body: '' }), '400 PAGE_EMPTY');

  await admin('PATCH', `/pages/${page.id}`, { state: 'Draft' });
  assert.equal((await call('GET', '/app/pages/privacy-policy')).status, 404);
  await admin('DELETE', `/pages/${page.id}`);
  // Terms & Conditions are always listed: an empty draft until they are written.
  assert.deepEqual((await admin('GET', '/pages')).map(item => [item.id, item.state, item.items]), [['terms', 'Draft', []]]);
  assert.equal((await call('GET', '/app/terms-and-conditions')).status, 404);
  assert.equal(await refused('DELETE', `/pages/${page.id}`), '404 PAGE_NOT_FOUND');
});

test('Terms & Conditions are edited as sections and cannot be deleted', async t => {
  const { admin, refused, must, call } = await startApp(t);
  await seedAppSupportData();
  const [terms] = await admin('GET', '/pages');
  assert.equal(terms.kind, 'terms');
  assert.ok(terms.items.length > 3);

  const items = [{ title: 'Use', text: 'Be kind.' }, { title: 'Payments', text: 'No refunds.' }];
  const saved = await admin('PATCH', '/pages/terms', { items, intro: 'Welcome.', footer: '', version: '2.0' });
  assert.deepEqual(saved.items, items);
  const inApp = await must('GET', '/app/terms-and-conditions');
  assert.deepEqual(inApp.items.map(item => [item.order, item.title]), [[1, 'Use'], [2, 'Payments']]);
  assert.match(inApp.body, /^Welcome\.\n\n1\. Use: Be kind\.\n\n2\. Payments: No refunds\.\n\nContact Us: /);
  assert.equal((await must('GET', '/app/pages/terms')).body, inApp.body);

  assert.equal(await refused('DELETE', '/pages/terms'), '400 TERMS_REQUIRED');
  await admin('PATCH', '/pages/terms', { state: 'Draft' });
  assert.equal((await call('GET', '/app/terms-and-conditions')).status, 404);
});

test('FAQs: add, reorder, hide, edit and delete', async t => {
  const { admin, refused, must } = await startApp(t);
  const first = await admin('POST', '/faqs', { name: 'How do I pay?', answer: 'By UPI.', type: 'Subscription & Payments' });
  const second = await admin('POST', '/faqs', { name: 'Can I download?', answer: 'Yes.' });
  assert.deepEqual([first.order, second.order, second.type], [1, 2, 'Other']);
  await admin('PATCH', `/faqs/${second.id}`, { order: 0 });
  assert.deepEqual((await must('GET', '/app/faqs')).map(row => row.question), ['Can I download?', 'How do I pay?']);
  await admin('PATCH', `/faqs/${second.id}`, { state: 'Draft', answer: 'Not yet.' });
  assert.equal((await must('GET', '/app/faqs')).length, 1);
  assert.equal((await admin('GET', '/faqs')).length, 2);
  assert.equal(await refused('PATCH', `/faqs/${first.id}`, { answer: ' ' }), '400 VALIDATION_ERROR');
  await admin('DELETE', `/faqs/${first.id}`);
  assert.deepEqual((await admin('GET', '/faqs')).map(row => row.name), ['Can I download?']);
});

test('support requests: the viewer, status, reply by email and delete', async t => {
  const sent = [];
  let mailError = null;
  const mailer = { async sendMessage(message) { if (mailError) throw mailError; sent.push(message); } };
  const { admin, refused, must, signUp } = await startApp(t, { services: { mailer } });
  await signUp({ email: 'anaya@example.com' }, 'Anaya Sharma');
  await must('POST', '/app/help-support', { payload: { subject: 'No sound', email: 'Anaya@Example.com', type: 'Playback Problem', message: 'The film has no sound.' } });

  const [ticket] = await admin('GET', '/support-tickets');
  assert.equal(ticket.viewer.name, 'Anaya Sharma');
  assert.equal(ticket.state, 'Open');
  assert.equal(await refused('PATCH', `/support-tickets/${ticket.id}`, { sendReply: true }), '400 REPLY_REQUIRED');

  const answered = await admin('PATCH', `/support-tickets/${ticket.id}`, { reply: 'Please update the app.', sendReply: true, state: 'Resolved' });
  assert.equal(answered.state, 'Resolved');
  assert.ok(answered.repliedAt);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].to, sent[0].subject], ['anaya@example.com', 'Re: No sound']);
  assert.match(sent[0].text, /^Please update the app\.[\s\S]*Nexuno Support[\s\S]*The film has no sound\.$/);

  // Nothing is saved when the email fails.
  mailError = new Error('SMTP down');
  assert.equal(await refused('PATCH', `/support-tickets/${ticket.id}`, { reply: 'Again', sendReply: true, state: 'Open' }), '503 EMAIL_SEND_FAILED');
  assert.equal((await admin('GET', '/support-tickets'))[0].reply, 'Please update the app.');

  const added = await admin('POST', '/support-tickets', { name: 'Called us', email: 'x@example.com', message: 'Wants a refund.' });
  assert.equal(added.viewer, null);
  await admin('DELETE', `/support-tickets/${ticket.id}`);
  assert.deepEqual((await admin('GET', '/support-tickets')).map(row => row.name), ['Called us']);
});

test('without an email account a reply can be saved but not sent', async t => {
  const { admin, refused } = await startApp(t);
  const ticket = await admin('POST', '/support-tickets', { name: 'Hi', email: 'x@example.com', message: 'Hello' });
  assert.equal(await refused('PATCH', `/support-tickets/${ticket.id}`, { reply: 'Hello!', sendReply: true }), '503 EMAIL_NOT_CONFIGURED');
  assert.equal((await admin('PATCH', `/support-tickets/${ticket.id}`, { reply: 'Hello!' })).repliedAt, null);
});

test('settings are the defaults of viewers who did not choose their own', async t => {
  const { admin, refused, must, signUp } = await startApp(t);
  const { token } = await signUp({ email: 'anaya@example.com' }, 'Anaya');
  const mine = () => must('GET', '/app/preferences', { token });
  await must('PUT', '/app/preferences/playback', { token, payload: { videoQuality: '480p' } });

  const saved = await admin('PUT', '/settings', {
    playback: { videoQuality: '1080p', dataSaver: true },
    language: { appLanguage: 'Hindi' },
    parental: { enabled: true, allowedRating: 'U/A 13+' },
    theme: 'light',
  });
  assert.equal(saved.playback.videoQuality, '1080p');
  assert.equal(saved.playback.skipIntro, true);

  const preferences = await mine();
  assert.equal(preferences.playback.videoQuality, '480p');
  assert.equal(preferences.playback.dataSaver, true);
  assert.equal(preferences.language.appLanguage, 'Hindi');
  assert.deepEqual([preferences.parental.enabled, preferences.parental.allowedRating, preferences.theme], [true, 'U/A 13+', 'light']);

  await admin('PUT', '/settings', { playback: { dataSaver: false } });
  assert.equal((await admin('GET', '/settings')).playback.videoQuality, '1080p');
  assert.equal((await mine()).playback.dataSaver, false);
  assert.equal(await refused('PUT', '/settings', { playback: { videoQuality: '9000p' } }), '400 VALIDATION_ERROR');
});

test('ad units: only the ones that are on reach the app', async t => {
  const { admin, refused, must } = await startApp(t);
  const unit = await admin('POST', '/ad-units', { name: 'Home banner', platform: 'Android', format: 'Banner', placement: 'Home' });
  assert.equal(unit.state, 'Inactive');
  assert.equal(await refused('PATCH', `/ad-units/${unit.id}`, { state: 'Active' }), '400 AD_UNIT_ID_REQUIRED');
  assert.equal(await refused('PATCH', `/ad-units/${unit.id}`, { unitId: 'abc' }), '400 INVALID_AD_UNIT_ID');
  assert.deepEqual(await must('GET', '/app/ads'), []);

  const unitId = 'ca-app-pub-1234567890123456/1234567890';
  await admin('PATCH', `/ad-units/${unit.id}`, { unitId, state: 'Active' });
  assert.deepEqual(await must('GET', '/app/ads?platform=android'), [
    { id: unit.id, name: 'Home banner', platform: 'android', format: 'banner', placement: 'home', unitId },
  ]);
  assert.deepEqual(await must('GET', '/app/ads?platform=ios'), []);
  await admin('DELETE', `/ad-units/${unit.id}`);
  assert.deepEqual(await admin('GET', '/ad-units'), []);
});

test('the admin can change the name with the current password', async t => {
  const { admin, refused } = await startApp(t);
  assert.equal(await refused('PUT', '/auth/credentials', { name: 'Deepak', currentPassword: 'wrong-one' }), '401 INVALID_CURRENT_PASSWORD');
  assert.equal((await admin('PUT', '/auth/credentials', { name: 'Deepak', currentPassword: '123456' })).admin.name, 'Deepak');
});

test('default records are added once: a deleted FAQ stays deleted', async t => {
  const { admin } = await startApp(t);
  const seed = () => runOnce('defaultRecords', () => seedAppSupportData());
  assert.ok((await seed()).faqsCreated > 0);
  for (const faq of await admin('GET', '/faqs')) await admin('DELETE', `/faqs/${faq.id}`);
  assert.equal(await seed(), null);
  assert.equal(await Faq.countDocuments(), 0);
});
