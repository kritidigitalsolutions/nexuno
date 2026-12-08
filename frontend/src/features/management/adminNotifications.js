import { money, dateLabel } from 'shared/lib/formatters';
import { isDemo } from 'shared/api/client';

export function adminNotifications(data, demo = isDemo) {
  const dateOrder = row => Date.parse(row.updated) || 0;
  const incoming = Array.isArray(data.adminNotifications) ? data.adminNotifications : null;
  if (incoming) return [...incoming].sort((a, b) => dateOrder(b) - dateOrder(a));
  if (!demo) return [];
  const users = data.users || [];
  const plans = new Map((data.plans || []).map(plan => [plan.id, plan.name]));
  const account = user => user ? { accountName: user.name, email: user.email, accountId: user.id } : {};
  const events = users.filter(user => user.joined).map(user => ({
    ...account(user), id: 'joined:' + user.id, label: 'Account created', name: user.name + ' joined', message: 'A viewer account was created.',
    type: 'New user', updated: user.joined,
  }));
  const example = users.find(user => user.id === 'u1');
  if (example) events.push({ ...account(example), id: 'demo:view-login', label: 'Viewer signed in', name: example.name + ' signed in', message: 'Viewer sign-in recorded.',
    type: 'Sign-in', updated: '2026-12-06T08:24:00Z' });
  for (const row of data.subscriptions || []) {
    const user = users.find(item => item.id === row.user);
    const plan = plans.get(row.plan);
    if (user && plan && row.subscribedAt && row.state !== 'Pending') events.push({
      ...account(user), plan, expiresAt: row.expiresAt, reference: row.id, id: 'subscription:' + row.id, label: 'Plan assigned', name: user.name + ' subscribed to ' + plan,
      message: plan + ' plan assigned.', type: 'Subscription', updated: row.subscribedAt,
    });
    if (user && plan && row.state === 'Expired' && row.expiresAt) events.push({
      ...account(user), plan, reference: row.id, id: 'expired:' + row.id,
      label: 'Plan expired', name: user.name + "'s plan expired", type: 'Plan expired', updated: row.expiresAt,
    });
  }
  for (const row of data.transactions || []) {
    if (!row.date || !['Paid', 'Failed'].includes(row.state)) continue;
    const type = row.state === 'Paid' ? 'Payment received' : 'Payment failed';
    events.push({ ...account(users.find(user => user.id === row.user)), id: 'payment:' + row.id,
      name: type, type, updated: row.date, plan: row.plan, amount: row.amount, method: row.method, reference: row.id });
  }
  return events.sort((a, b) => dateOrder(b) - dateOrder(a));
}

export const eventDate = value => Number.isFinite(Date.parse(value)) ? dateLabel(value) : 'Not recorded';
export const eventTime = value => typeof value === 'string' && /T\d{2}:\d{2}/i.test(value) && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(value)) + ' UTC' : '';

export function eventContext(item) {
  const amount = typeof item.amount === 'number' && Number.isFinite(item.amount) ? money.format(item.amount) : '';
  const expiry = item.expiresAt && Number.isFinite(Date.parse(item.expiresAt)) ? 'Expires ' + eventDate(item.expiresAt) : '';
  return [[item.plan, amount].filter(Boolean).join(' / '), expiry || item.method || item.platform || item.source].filter(Boolean);
}
