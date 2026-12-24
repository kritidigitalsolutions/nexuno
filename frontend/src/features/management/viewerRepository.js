import { callBackend } from './studioBackend';

/**
 * Users and Subscribed Users read the viewers, their subscriptions and the plans from the Nexuno
 * backend (MongoDB): GET /admin/users, /admin/subscriptions and /admin/plans.
 */
export async function loadViewers(signal) {
  const [users, subscriptions, plans] = await Promise.all([
    callBackend('/admin/users?limit=200', { signal }),
    callBackend('/admin/subscriptions', { signal }),
    callBackend('/admin/plans', { signal }),
  ]);
  if (!Array.isArray(users?.items) || !Array.isArray(subscriptions) || !Array.isArray(plans)) {
    throw new Error('The backend returned an unexpected viewer response.');
  }
  return { users: users.items, totalUsers: users.total ?? users.items.length, subscriptions, plans };
}

/** Block (Suspended) or Unblock (Active) a viewer. Suspending signs the viewer out everywhere. */
export const setViewerAccess = (id, state) =>
  callBackend(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: { state } });
