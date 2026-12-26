import { request } from 'shared/api/client';

const userPath = id => `/admin/users/${encodeURIComponent(id)}`;
const subscriptionPath = id => `/admin/subscriptions/${encodeURIComponent(id)}`;

/** Options the backend accepts (AppUser.COUNTRIES, PROFILE_TYPES and APP_LANGUAGES). */
export const viewerCountries = ['India', 'United States', 'United Kingdom'];
export const profileTypes = ['Kids', 'Teen', 'Adult'];
export const viewerLanguages = ['Hindi', 'English', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada'];

/** The backend answers with at most this many accounts at once; the newest MAX_PAGES pages are loaded. */
const PAGE_SIZE = 200;
const MAX_PAGES = 25;

async function loadUsers(signal) {
  const page = number => request(`/admin/users?limit=${PAGE_SIZE}&page=${number}`, { signal });
  const first = await page(1);
  if (!Array.isArray(first?.items)) throw new Error('The backend returned an unexpected viewer response.');
  const total = first.total ?? first.items.length;
  const pages = Math.min(MAX_PAGES, Math.ceil(total / PAGE_SIZE));
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, index) => page(index + 2)));
  return { users: [first, ...rest].flatMap(answer => answer.items), totalUsers: total };
}

/** The viewers with their subscriptions and the plans, for Users and Subscribed Users. */
export async function loadViewers(signal) {
  const [viewers, subscriptions, plans] = await Promise.all([
    loadUsers(signal),
    request('/admin/subscriptions', { signal }),
    request('/admin/plans', { signal }),
  ]);
  if (!Array.isArray(subscriptions) || !Array.isArray(plans)) throw new Error('The backend returned an unexpected viewer response.');
  return { ...viewers, subscriptions, plans };
}

/** One viewer with profiles, watchlist, watch history, payments, devices, sign-ins and settings. */
export const loadViewer = (id, signal) => request(userPath(id), { signal });

/** Saves only the fields in `changes`. `state: Suspended` also signs the viewer out everywhere. */
export const updateViewer = (id, changes) => request(userPath(id), { method: 'PATCH', body: changes });

/** Deletes the account and its data. Payment records are kept. */
export const deleteViewer = id => request(userPath(id), { method: 'DELETE' });

/** Gives the viewer a plan now, without a payment. It replaces the current plan. */
export const assignPlan = (userId, planId) => request('/admin/subscriptions', { method: 'POST', body: { userId, planId } });

/** Changes the last day (`expiresAt`), cancels a plan (`state: Canceled`) or starts it again (`state: Active`). */
export const updateSubscription = (id, changes) => request(subscriptionPath(id), { method: 'PATCH', body: changes });
export const deleteSubscription = id => request(subscriptionPath(id), { method: 'DELETE' });
