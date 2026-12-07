import { isDemo, request } from 'shared/api/client';
import { audience, reports } from './reportingFixtures';

export const reportingRanges = {
  Day: { days: 1, description: 'Last 24 hours', sampleLabel: 'Watch hours across the day' },
  Week: { days: 7, description: 'Last 7 days', sampleLabel: 'Watch hours by day' },
  Month: { days: 30, description: 'Last 30 days', sampleLabel: 'Watch hours on sampled dates' },
  Year: { days: 365, description: 'Last 365 days', sampleLabel: 'Watch hours across the year' },
  All: { days: null, description: 'All time', sampleLabel: 'Watch hours across the available history' },
};
export const reportingPeriods = Object.keys(reportingRanges);

export const getDemoReport = period => isDemo ? reports[period] : null;
export const getDemoAudience = () => isDemo ? audience : null;
export async function loadReport(period, signal) {
  const range = reportingRanges[period];
  if (!range) throw new Error('Select a valid reporting period.');
  const query = range.days === null ? 'range=all' : `days=${range.days}`;
  const report = await request(`/admin/analytics?${query}`, { signal });
  if (range.days === null && String(report?.range || report?.period || '').toLowerCase() !== 'all') {
    throw new Error('The analytics service did not confirm an all-time range.');
  }
  return report;
}
export const loadAudience = signal => request('/admin/audience', { signal });
