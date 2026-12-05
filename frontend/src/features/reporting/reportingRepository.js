import { isDemo, request } from 'shared/api/client';
import { audience, reports } from './reportingFixtures';

const ranges = { 'Last 7 days': 7, 'Last 30 days': 30, 'Last 90 days': 90 };
export const reportingPeriods = Object.keys(ranges);

export const getDemoReport = period => isDemo ? reports[period] : null;
export const getDemoAudience = () => isDemo ? audience : null;
export const loadReport = (period, signal) => request(`/admin/analytics?days=${ranges[period]}`, { signal });
export const loadAudience = signal => request('/admin/audience', { signal });
