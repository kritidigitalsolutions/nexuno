import { request } from 'shared/api/client';

/**
 * Push notifications are saved on the Nexuno backend. Publishing one (state Published) lists it in
 * the app's Notifications screen and sends an FCM push to the audience's devices once.
 */
export async function loadPushNotifications(signal) {
  const [notifications, status, titles] = await Promise.all([
    request('/admin/notifications', { signal }),
    request('/admin/push/status', { signal }),
    request('/admin/titles', { signal }),
  ]);
  if (!Array.isArray(notifications)) throw new Error('The backend returned an unexpected notification response.');
  return { notifications, configured: Boolean(status?.configured), titles: Array.isArray(titles) ? titles : [] };
}

/** Creates or updates a notification. `state: Published` sends the push the first time. */
export function saveNotification(values) {
  const body = {
    name: values.name.trim(),
    message: values.message.trim(),
    type: values.type,
    audience: values.audience,
    state: values.state,
    contentId: values.contentId || null,
  };
  if (!body.name || !body.message) return Promise.reject(new Error('Enter a title and a message.'));
  return request(values.id ? `/admin/notifications/${encodeURIComponent(values.id)}` : '/admin/notifications', {
    method: values.id ? 'PATCH' : 'POST',
    body,
  });
}

/** Shows a notification in the app (the first time also as a push), or hides it (`Draft`). */
export const setNotificationState = (id, state) => request(`/admin/notifications/${encodeURIComponent(id)}`, { method: 'PATCH', body: { state } });

/** Sends a published notification's push again. */
export const resendPush = id => request(`/admin/notifications/${encodeURIComponent(id)}/push`, { method: 'POST' });
export const deleteNotification = id => request(`/admin/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Short text for the outcome of the last push (`push` on an admin notification). */
export function pushOutcome(row) {
  const push = row.push;
  if (!push) return row.state === 'Published' ? 'Not sent' : 'Not sent (draft)';
  if (push.status === 'sent') {
    const devices = push.successCount === 1 ? 'device' : 'devices';
    const failed = push.failureCount ? `, ${push.failureCount} failed` : '';
    return `Delivered to ${push.successCount} ${devices}${failed}`;
  }
  if (push.status === 'no_recipients') return 'No devices to notify';
  if (push.status === 'not_configured') return 'Firebase not configured';
  return 'Push failed';
}
