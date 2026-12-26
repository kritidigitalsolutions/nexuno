import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { AppUser } from '../src/models/AppUser.js';
import { Content } from '../src/models/Content.js';
import { Plan } from '../src/models/Plan.js';
import { Subscription } from '../src/models/Subscription.js';
import { addWatchTime, backfillWatchTime, WatchTime } from '../src/models/WatchTime.js';
import { WatchProgress } from '../src/models/WatchProgress.js';
import { createAnalyticsService, reportBuckets } from '../src/services/analyticsService.js';
import { startApp, useDatabase } from './adminHarness.js';

useDatabase('bhiyu_admin_reports_test');

const DAY = 24 * 60 * 60 * 1000;
const ANAYA = { email: 'anaya@example.com' };
const addPlan = (name, extra = {}) => Plan.create({ name, price: 100, durationDays: 30, ...extra });
const addTitle = (title, extra = {}) =>
  Content.create({
    title,
    slug: title.toLowerCase(),
    type: 'film',
    status: 'published',
    synopsis: 'A story.',
    ageRating: 'U',
    access: 'free',
    releaseDate: new Date('2026-01-10'),
    media: { video: { url: 'https://cdn.example.com/v.m3u8', format: 'hls' } },
    ...extra,
  });

test('plans: subscriber counts, look, disable, and delete only when no one is on it', async t => {
  const { admin, refused, must, signUp } = await startApp(t);
  const { token, user } = await signUp(ANAYA, 'Anaya');
  const plan = await admin('POST', '/plans', { name: 'Solo', amount: 99, maxProfiles: 2, icon: 'star', accentColor: '#3B82F6', features: ['HD'] });
  assert.deepEqual([plan.maxProfiles, plan.icon, plan.accentColor, plan.activeSubscribers], [2, 'star', '#3b82f6', 0]);
  assert.equal(await refused('PATCH', `/plans/${plan.id}`, { maxProfiles: 9 }), '400 VALIDATION_ERROR');

  await admin('POST', '/subscriptions', { userId: user.id, planId: plan.id });
  assert.equal((await admin('GET', '/plans'))[0].activeSubscribers, 1);
  assert.equal(await refused('DELETE', `/plans/${plan.id}`), '409 PLAN_IN_USE');

  await admin('PATCH', `/plans/${plan.id}`, { state: 'Archived' });
  assert.deepEqual(await must('GET', '/app/plans', { token }), []);

  await Subscription.updateMany({}, { $set: { status: 'cancelled' } });
  const [row] = await admin('GET', '/plans');
  assert.deepEqual([row.activeSubscribers, row.totalSubscribers], [0, 1]);
  await admin('DELETE', `/plans/${plan.id}`);
  assert.deepEqual(await admin('GET', '/plans'), []);
});

test('the plan decides how many profiles an account can have', async t => {
  const { admin, must, call, signUp } = await startApp(t);
  const { token, user } = await signUp(ANAYA, 'Anaya');
  assert.equal((await must('GET', '/app/profiles', { token })).maxProfiles, 5);
  await admin('POST', '/subscriptions', { userId: user.id, planId: String((await addPlan('Duo', { maxProfiles: 2 }))._id) });
  assert.equal((await must('GET', '/app/profiles', { token })).maxProfiles, 2);
  await must('POST', '/app/profiles', { token, payload: { name: 'Aarav', type: 'Kids' } });
  const third = await call('POST', '/app/profiles', { token, payload: { name: 'Mom', type: 'Adult' } });
  assert.deepEqual([third.status, third.body.code], [400, 'PROFILE_LIMIT_REACHED']);
});

test('subscriptions: full details, new expiry, cancel, start again and delete', async t => {
  const { admin, refused, must, signUp } = await startApp(t);
  const { token, user } = await signUp(ANAYA, 'Anaya');
  const [basic, premium] = [await addPlan('Basic'), await addPlan('Premium')];
  const given = await admin('POST', '/subscriptions', { userId: user.id, planId: String(basic._id) });
  assert.deepEqual(
    [given.userName, given.userEmail, given.granted, given.state, given.cycle],
    ['Anaya', ANAYA.email, true, 'Active', 'Monthly']
  );

  const nextYear = new Date(Date.now() + 365 * DAY).toISOString().slice(0, 10);
  const longer = await admin('PATCH', `/subscriptions/${given.id}`, { expiresAt: nextYear });
  assert.equal(longer.expiresAt, nextYear);
  assert.equal(longer.endsAt, `${nextYear}T18:29:59.000Z`);
  assert.equal(await refused('PATCH', `/subscriptions/${given.id}`, { expiresAt: '2020-01-01' }), '400 INVALID_EXPIRY');
  assert.equal(await refused('DELETE', `/subscriptions/${given.id}`), '409 SUBSCRIPTION_ACTIVE');

  const canceled = await admin('PATCH', `/subscriptions/${given.id}`, { state: 'Canceled' });
  assert.equal(canceled.state, 'Canceled');
  assert.ok(canceled.cancelledAt);
  assert.equal((await must('GET', '/app/subscription', { token })).subscription, null);
  assert.equal(await refused('PATCH', `/subscriptions/${given.id}`, { state: 'Canceled' }), '409 SUBSCRIPTION_NOT_ACTIVE');

  // Starting it again replaces the plan the viewer has now.
  await admin('POST', '/subscriptions', { userId: user.id, planId: String(premium._id) });
  assert.equal((await admin('PATCH', `/subscriptions/${given.id}`, { state: 'Active' })).state, 'Active');
  assert.equal((await must('GET', '/app/subscription', { token })).subscription.planName, 'Basic');
  const rows = await admin('GET', '/subscriptions');
  assert.deepEqual(rows.map(row => [row.planName, row.state]), [['Premium', 'Canceled'], ['Basic', 'Active']]);
  await admin('DELETE', `/subscriptions/${rows[0].id}`);

  // The list shows a plan past its end as expired, also when the viewer never opened the app.
  await Subscription.updateOne({ _id: given.id }, { $set: { endDate: new Date(Date.now() - DAY) } });
  assert.deepEqual((await admin('GET', '/subscriptions')).map(row => row.state), ['Expired']);
  assert.equal(await refused('PATCH', `/subscriptions/${given.id}`, { state: 'Active' }), '400 INVALID_EXPIRY');
  assert.equal((await admin('PATCH', `/subscriptions/${given.id}`, { state: 'Active', expiresAt: nextYear })).state, 'Active');

  const pending = await Subscription.create({ user: user.id, plan: basic._id, planName: 'Basic', planCycle: 'monthly', amount: 100, totalAmount: 118 });
  assert.equal(await refused('PATCH', `/subscriptions/${pending._id}`, { state: 'Active', expiresAt: nextYear }), '409 SUBSCRIPTION_NOT_PAID');
});

test('watching is counted in hours: real playback, not jumps', async t => {
  let clock = Date.now();
  const { admin, must, signUp } = await startApp(t, { services: { now: () => clock } });
  const { token } = await signUp(ANAYA, 'Anaya');
  const film = await addTitle('Custody');
  const save = async (positionSeconds, passed) => {
    clock += passed * 1000;
    await must('PUT', `/app/watch-history/${film._id}`, { token, payload: { positionSeconds, durationSeconds: 7200 } });
  };
  const seconds = async () => (await WatchTime.find().lean()).reduce((sum, row) => sum + row.seconds, 0);
  await save(10, 0);
  assert.equal(await seconds(), 10);
  await save(40, 30);
  assert.equal(await seconds(), 40);
  await save(4000, 10); // jumped ahead
  assert.equal(await seconds(), 60);
  await save(100, 10); // went back
  assert.equal(await seconds(), 60);
  await save(3700, 3600);
  assert.equal(await seconds(), 3660);
  await save(7200, 3500);
  const title = await admin('GET', `/titles/${film._id}`);
  assert.deepEqual(title.stats, { watchlists: 0, viewers: 1, completed: 1, watchHours: 1.99 });
});

test('watch hours saved before this report are counted once', async t => {
  await startApp(t);
  const film = await addTitle('Custody');
  const at = new Date('2026-12-01T10:40:00.000Z');
  const row = { content: film._id, durationSeconds: 7200, lastWatchedAt: at };
  await WatchProgress.insertMany([
    { ...row, user: new mongoose.Types.ObjectId(), positionSeconds: 600 },
    { ...row, user: new mongoose.Types.ObjectId(), positionSeconds: 7000, completed: true },
  ]);
  await backfillWatchTime();
  await backfillWatchTime();
  const rows = await WatchTime.find().lean();
  assert.deepEqual(rows.map(item => [item.hour.toISOString(), item.seconds]), [['2026-12-01T10:30:00.000Z', 7800]]);
});

test('analytics: hours, sign-ups and revenue by period, in Indian time', async t => {
  const { admin, refused } = await startApp(t);
  const at = Date.parse('2026-12-26T19:00:00.000Z'); // 27 Dec, 00:30 in India
  const report = range => createAnalyticsService({ now: () => at }).report(range);
  assert.deepEqual((await report('week')).signups, {
    total: 0,
    points: ['21 Dec', '22 Dec', '23 Dec', '24 Dec', '25 Dec', '26 Dec', '27 Dec'].map(label => ({ label, value: 0 })),
  });

  const film = await addTitle('Custody');
  await addWatchTime(film._id, 5400, at);
  await addWatchTime(film._id, 3600, at - DAY);
  await AppUser.collection.insertMany(
    [at, at - 2 * DAY, at - 40 * DAY, at - 800 * DAY].map((createdAt, index) => ({ accountId: `BHY-${index}`, email: `${index}@example.com`, createdAt: new Date(createdAt) }))
  );
  const user = new mongoose.Types.ObjectId();
  const paid = { user, plan: user, planName: 'Basic', planCycle: 'monthly', amount: 100, totalAmount: 118, status: 'active', paidAt: new Date(at - DAY), endDate: new Date(at + DAY) };
  await Subscription.insertMany([
    { ...paid, paymentGateway: 'razorpay' },
    { ...paid, paymentGateway: 'razorpay', status: 'failed' },
    { ...paid, paymentGateway: 'dev', totalAmount: 50 },
    { ...paid, paymentGateway: 'manual', totalAmount: 0 },
  ]);

  const week = await report('week');
  assert.equal(week.activeSubscribers, 1);
  assert.deepEqual(week.watch.points.slice(-2), [{ label: '26 Dec', value: 1 }, { label: '27 Dec', value: 1.5 }]);
  assert.deepEqual([week.watch.total, week.signups.total, week.revenue.total, week.testPayments], [2.5, 2, 118, 50]);
  assert.deepEqual(week.revenue.points.at(-2), { label: '26 Dec', value: 118 });

  const day = await report('day');
  assert.equal(day.watch.points.length, 24);
  assert.deepEqual(day.watch.points.at(-1), { label: '12 am', value: 1.5 });
  const year = await report('year');
  assert.deepEqual([year.signups.points.length, year.signups.total, year.signups.points[0].label], [12, 3, 'Jan 26']);
  const all = await report('all');
  assert.deepEqual(all.signups.points, [{ label: '2024', value: 1 }, { label: '2025', value: 0 }, { label: '2026', value: 3 }]);
  assert.equal(reportBuckets('all', at, at - 70 * DAY).labels.join(), 'Oct 26,Nov 26,Dec 26');

  assert.equal((await admin('GET', '/analytics')).range, 'week');
  assert.equal(await refused('GET', '/analytics?range=decade'), '400 VALIDATION_ERROR');
});

test('activity: what viewers did, with read and removed state', async t => {
  const { admin, refused, must, signUp } = await startApp(t);
  const { token, user } = await signUp(ANAYA, 'Anaya');
  const plan = await addPlan('Basic');
  const { subscriptionId } = await must('POST', '/app/subscription/checkout', { token, payload: { planId: String(plan._id) } });
  await must('POST', '/app/subscription/verify', { token, payload: { subscriptionId } });
  await must('POST', '/app/help-support', { payload: { subject: 'No sound', email: ANAYA.email, message: 'Help' } });

  const { items, unreadCount } = await admin('GET', '/activity');
  assert.deepEqual(items.map(item => item.type), ['Support request', 'Test payment', 'New user']);
  assert.equal(items[1].title, 'Anaya made a test payment for Basic');
  assert.deepEqual([items[1].userId, items[1].amount, unreadCount], [user.id, 118, 3]);

  await admin('POST', '/activity/read', { ids: [items[0].id] });
  assert.equal((await admin('GET', '/activity?limit=1')).unreadCount, 2);
  await admin('POST', '/activity/read');
  assert.equal((await admin('GET', '/activity')).unreadCount, 0);

  await admin('DELETE', `/activity/${items[0].id}`);
  assert.deepEqual((await admin('GET', '/activity')).items.map(item => item.type), ['Test payment', 'New user']);
  assert.equal((await admin('GET', '/support-tickets')).length, 1);
  assert.equal(await refused('DELETE', '/activity/nothing'), '400 ACTIVITY_NOT_FOUND');
  await admin('DELETE', '/activity');
  assert.deepEqual(await admin('GET', '/activity'), { items: [], total: 0, unreadCount: 0 });
});
