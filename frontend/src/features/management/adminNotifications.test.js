import { adminNotifications, eventContext, eventDate, eventTime } from './adminNotifications';

test('builds chronological demo events with account and billing context', () => {
  const events = adminNotifications({
    users: [{ id: 'u1', name: 'Viewer', email: 'viewer@example.test', joined: '2026-11-01' }],
    plans: [{ id: 'p1', name: 'Premium' }],
    subscriptions: [{ id: 's1', user: 'u1', plan: 'p1', state: 'Expired', subscribedAt: '2026-11-03', expiresAt: '2026-12-03' }],
    transactions: [{ id: 't1', user: 'u1', plan: 'Premium', method: 'UPI', amount: 299, state: 'Failed', date: '2026-11-02' }],
  }, true);
  expect(events.map(event => event.type)).toEqual(['Sign-in', 'Plan expired', 'Subscription', 'Payment failed', 'New user']);
  expect(events[3]).toMatchObject({ email: 'viewer@example.test', accountId: 'u1', reference: 't1' });
  expect(eventContext(events[3])).toEqual([expect.stringContaining('299'), 'UPI']);
  expect(eventContext(events[2])).toEqual(['Premium', 'Expires 3 Dec 2026']);
});

test('never mixes demo events into an incoming feed or uses them outside demo', () => {
  const users = [{ id: 'u1', joined: '2026-11-01' }];
  expect(adminNotifications({ users }, false)).toEqual([]);
  expect(adminNotifications({ users, adminNotifications: [] }, true)).toEqual([]);
  const event = { id: 'server-1', type: 'Plan upgraded', updated: '2026-11-26', plan: 'Family' };
  expect(adminNotifications({ users, adminNotifications: [event] }, false)).toEqual([event]);
});

test('shows timestamp only when a real time is supplied', () => {
  expect(eventDate('invalid')).toBe('Not recorded');
  expect(eventTime('2026-12-06')).toBe('');
  expect(eventTime('2026-12-06T08:24:00Z')).toMatch(/8:24.*UTC/);
});
