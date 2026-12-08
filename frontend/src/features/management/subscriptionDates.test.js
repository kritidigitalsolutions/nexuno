import { subscriptionDates } from './subscriptionDates';

test('uses the last day when a monthly plan starts on the 31st', () => {
  expect(subscriptionDates('Monthly', new Date('2027-01-31T12:00:00Z'))).toEqual({ subscribedAt: '2027-01-31', expiresAt: '2027-02-28' });
});

test('adds a calendar year and clamps leap day', () => {
  expect(subscriptionDates('Yearly', new Date('2028-02-29T12:00:00Z'))).toEqual({ subscribedAt: '2028-02-29', expiresAt: '2029-02-28' });
});
