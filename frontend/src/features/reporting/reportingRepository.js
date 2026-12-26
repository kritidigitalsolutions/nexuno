import { request } from 'shared/api/client';

/** The periods the backend reports on (GET /admin/analytics?range=…), in Indian time. */
export const reportingRanges = {
  Day: { range: 'day', description: 'Last 24 hours', sampleLabel: 'Watch hours by hour' },
  Week: { range: 'week', description: 'Last 7 days', sampleLabel: 'Watch hours by day' },
  Month: { range: 'month', description: 'Last 30 days', sampleLabel: 'Watch hours by day' },
  Year: { range: 'year', description: 'Last 12 months', sampleLabel: 'Watch hours by month' },
  All: { range: 'all', description: 'All time', sampleLabel: 'Watch hours since the first record' },
};
export const reportingPeriods = Object.keys(reportingRanges);

/** Active subscribers now, and watch hours, sign-ups and revenue in the period, counted by the backend. */
export async function loadReport(period, signal) {
  const report = await request('/admin/analytics?range=' + reportingRanges[period].range, { signal });
  if (!Array.isArray(report?.watch?.points) || !Array.isArray(report.signups?.points) || !Array.isArray(report.revenue?.points)) {
    throw new Error('The backend returned an unexpected reporting response.');
  }
  return report;
}

/** Work waiting for an admin outside the catalog. */
export async function loadWaitingWork(signal) {
  const [tickets, pages] = await Promise.all([request('/admin/support-tickets', { signal }), request('/admin/pages', { signal })]);
  return {
    openTickets: tickets.filter(ticket => ticket.state !== 'Resolved').length,
    draftPages: pages.filter(page => page.state === 'Draft').length,
  };
}
