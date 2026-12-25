import { callBackend } from './studioBackend';

const userPath = id => `/admin/users/${encodeURIComponent(id)}`;

/** Options the backend accepts (AppUser.COUNTRIES, PROFILE_TYPES and APP_LANGUAGES). */
export const viewerCountries = ['India', 'United States', 'United Kingdom'];
export const profileTypes = ['Kids', 'Teen', 'Adult'];
export const viewerLanguages = ['Hindi', 'English', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada'];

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

/** One viewer with profiles, watchlist, watch history, payments, devices, sign-ins and settings. */
export const loadViewer = (id, signal) => callBackend(userPath(id), { signal });

/** Saves only the fields in `changes`. `state: Suspended` also signs the viewer out everywhere. */
export const updateViewer = (id, changes) => callBackend(userPath(id), { method: 'PATCH', body: changes });

/** Deletes the account and its data. Payment records are kept. */
export const deleteViewer = id => callBackend(userPath(id), { method: 'DELETE' });

/** Gives the viewer a plan now, without a payment. It replaces the current plan. */
export const assignViewerPlan = (userId, planId) => callBackend('/admin/subscriptions', { method: 'POST', body: { userId, planId } });
