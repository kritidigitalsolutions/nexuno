import { request } from 'shared/api/client';

/**
 * What happened in the app: new accounts, sign-ins, plans, payments and support requests. The backend
 * reads it from the stored records; reading or removing an entry changes only what this admin sees.
 */
async function loadActivity(limit, signal) {
  const activity = await request('/admin/activity?limit=' + limit, { signal });
  if (!Array.isArray(activity?.items)) throw new Error('The backend returned an unexpected activity response.');
  return activity;
}

export const loadAllActivity = signal => loadActivity(300, signal);
/** For the bell in the toolbar. */
export const loadLatestActivity = signal => loadActivity(5, signal);

/** Marks these entries as read, or every entry without `ids`. */
export const markActivityRead = ids => request('/admin/activity/read', { method: 'POST', body: ids ? { ids } : {} });
export const removeActivity = id => request('/admin/activity/' + encodeURIComponent(id), { method: 'DELETE' });
export const clearActivity = () => request('/admin/activity', { method: 'DELETE' });
