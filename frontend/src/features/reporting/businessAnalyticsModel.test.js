import { inPeriod, paymentAmount, recordsByPeriod, recordWindow } from './businessAnalyticsModel';

test('bins sign-ups on calendar days, without using dates outside the selected window', () => {
  const week = recordWindow('Week', false, Date.UTC(2026, 11, 7, 12));
  const report = recordsByPeriod([
    { joined: '2026-12-01' }, { joined: '2026-12-01T18:00:00Z' }, { joined: '2026-12-07' },
    { joined: '2026-11-30' }, { joined: '2026-12-08' }, { joined: '2026-11-31' }, { joined: null },
  ], 'Week', week, 'joined');
  expect(report.points.map(point => point.value)).toEqual([2, 0, 0, 0, 0, 0, 1]);
  expect(report.total).toBe(3);
});

test('keeps paid cents exact, excludes invalid amounts, and represents no data without a fake series', () => {
  const window = recordWindow('Day', false, Date.UTC(2026, 11, 7));
  const items = [
    { date: '2026-12-07', amount: '10.07', state: 'Paid' }, { date: '2026-12-07', amount: 0.04, state: 'Paid' },
    { date: '2026-12-07', amount: '', state: 'Paid' }, { date: '2026-12-07', amount: 200, state: 'Failed' },
    { date: '2026-12-08', amount: 300, state: 'Paid' },
  ];
  const selected = inPeriod(items, 'date', window);
  expect(selected).toHaveLength(4);
  expect(recordsByPeriod(selected.filter(row => row.state === 'Paid'), 'Day', window, 'date', paymentAmount).total).toBe(1011);
  expect(recordsByPeriod([], 'Day', window, 'date', paymentAmount).points).toEqual([]);
});

test('caps the all-time chart and preserves the total', () => {
  const result = recordsByPeriod([{ date: '2001-01-01' }, { date: '2025-12-01' }], 'All', recordWindow('All', true), 'date');
  expect(result.points.length).toBeLessThanOrEqual(9);
  expect(result.total).toBe(2);
});
