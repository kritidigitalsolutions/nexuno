import { AdminActivityMark } from '../models/AdminActivityMark.js';
import { AdminUser } from '../models/AdminUser.js';
import { AppUser } from '../models/AppUser.js';
import { Subscription } from '../models/Subscription.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { UserLoginLog } from '../models/UserLoginLog.js';
import { ValidationError } from '../errors/AppError.js';

/** How far back the Notifications page looks. */
export const ACTIVITY_DAYS = 90;
const MAX_ITEMS = 300;
const EVENT_ID = /^(user|login|plan|failed|expired|ticket):[a-f0-9]{24}$/;
const toIso = value => (value ? new Date(value).toISOString() : null);
const ACCOUNT_FIELDS = 'accountId fullName profileName email countryCode mobile avatarUrl';

const PAYMENT_TYPES = {
  razorpay: ['Payment received', 'paid for'],
  dev: ['Test payment', 'made a test payment for'],
  manual: ['Subscription', 'was given'],
};

/**
 * Studio Panel → Notifications: what viewers did lately (new accounts, sign-ins, plans, payments,
 * support requests), read from the records themselves, with each admin's own read and removed state.
 */
export function createAdminActivityService({ now = () => Date.now() } = {}) {
  function accountOf(user, fallback = {}) {
    return {
      userId: user ? String(user._id) : null,
      accountName: user?.fullName || user?.profileName || fallback.name || '',
      email: user?.email || fallback.email || '',
      mobile: user?.mobile ? `${user.countryCode || ''} ${user.mobile}`.trim() : fallback.mobile || '',
      avatarUrl: user?.avatarUrl || null,
    };
  }
  const nameOf = account => account.accountName || account.email || account.mobile || 'A viewer';

  /** Records of one kind, newest first, without the ones this admin removed. */
  function recent(Model, kind, field, { since, hidden }, filter = {}) {
    const removed = hidden.filter(id => id.startsWith(`${kind}:`)).map(id => id.slice(kind.length + 1));
    return Model.find({ ...filter, [field]: { $gt: since, $lte: new Date(now()) }, ...(removed.length ? { _id: { $nin: removed } } : {}) })
      .sort({ [field]: -1 })
      .limit(MAX_ITEMS);
  }

  async function collect(scope) {
    const [users, logins, plans, failed, expired, tickets] = await Promise.all([
      recent(AppUser, 'user', 'createdAt', scope).select(`${ACCOUNT_FIELDS} createdAt`).lean(),
      recent(UserLoginLog, 'login', 'loginAt', scope, { event: 'login' }).populate('userId', ACCOUNT_FIELDS).lean(),
      recent(Subscription, 'plan', 'paidAt', scope).populate('user', ACCOUNT_FIELDS).lean(),
      recent(Subscription, 'failed', 'updatedAt', scope, { status: 'failed' }).populate('user', ACCOUNT_FIELDS).lean(),
      recent(Subscription, 'expired', 'endDate', scope, { status: { $in: ['active', 'expired'] } }).populate('user', ACCOUNT_FIELDS).lean(),
      recent(SupportTicket, 'ticket', 'createdAt', scope).lean(),
    ]);
    // Requests are stored with an email only; show the viewer it belongs to, if any.
    const emails = [...new Set(tickets.map(row => row.email).filter(Boolean))];
    const askedBy = new Map((await AppUser.find({ email: { $in: emails } }, ACCOUNT_FIELDS).lean()).map(user => [user.email, user]));
    const event = (id, at, type, account, title, details = {}) => ({ id, at: toIso(at), type, title, message: '', ...account, ...details });
    const planDetails = row => ({
      plan: row.planName,
      amount: row.totalAmount,
      paymentMethod: row.paymentMethod,
      expiresAt: toIso(row.endDate),
      reference: row.invoiceNumber || String(row._id),
    });
    return [
      ...users.map(row => {
        const account = accountOf(row);
        return event(`user:${row._id}`, row.createdAt, 'New user', account, `${nameOf(account)} joined`, { reference: row.accountId });
      }),
      ...logins.map(row => {
        const account = accountOf(row.userId, row);
        return event(`login:${row._id}`, row.loginAt, 'Sign-in', account, `${nameOf(account)} signed in`, {
          message: [row.authProvider === 'google' ? 'With Google' : 'With OTP', row.ipAddress].filter(Boolean).join(' · '),
        });
      }),
      ...plans.map(row => {
        const account = accountOf(row.user);
        const [type, action] = PAYMENT_TYPES[row.paymentGateway];
        return event(`plan:${row._id}`, row.paidAt, type, account, `${nameOf(account)} ${action} ${row.planName}`, planDetails(row));
      }),
      ...failed.map(row => {
        const account = accountOf(row.user);
        return event(`failed:${row._id}`, row.updatedAt, 'Payment failed', account, `${nameOf(account)}'s payment for ${row.planName} failed`, planDetails(row));
      }),
      ...expired.map(row => {
        const account = accountOf(row.user);
        return event(`expired:${row._id}`, row.endDate, 'Plan expired', account, `${nameOf(account)}'s ${row.planName} plan expired`, planDetails(row));
      }),
      ...tickets.map(row =>
        event(`ticket:${row._id}`, row.createdAt, 'Support request', accountOf(askedBy.get(row.email), { email: row.email }), row.subject, { message: row.message, reference: row.state })
      ),
    ].sort((a, b) => b.at.localeCompare(a.at));
  }

  return {
    async list(adminId, { limit = MAX_ITEMS } = {}) {
      const admin = await AdminUser.findById(adminId, 'activityReadAt activityClearedAt').lean();
      const hidden = await AdminActivityMark.find({ admin: adminId, hiddenAt: { $ne: null } }).distinct('event');
      const since = new Date(Math.max(now() - ACTIVITY_DAYS * 24 * 60 * 60 * 1000, Number(admin?.activityClearedAt ?? 0)));
      const events = (await collect({ since, hidden })).slice(0, MAX_ITEMS);
      const read = new Set(
        await AdminActivityMark.find({ admin: adminId, readAt: { $ne: null }, event: { $in: events.map(item => item.id) } }).distinct('event')
      );
      const readUntil = toIso(admin?.activityReadAt) ?? '';
      const items = events.map(item => ({ ...item, read: item.at <= readUntil || read.has(item.id) }));
      return { items: items.slice(0, limit), total: items.length, unreadCount: items.filter(item => !item.read).length };
    },

    /** Marks these entries as read, or all of them when no ids are sent. */
    async markRead(adminId, ids) {
      const at = new Date(now());
      if (!ids) {
        await AdminUser.updateOne({ _id: adminId }, { $set: { activityReadAt: at } });
        return;
      }
      await Promise.all(ids.map(id => mark(adminId, id, { readAt: at })));
    },

    /** Removes one entry from this admin's list. The account, payment or request itself stays. */
    remove: (adminId, id) => mark(adminId, id, { hiddenAt: new Date(now()) }),

    async clear(adminId) {
      await AdminUser.updateOne({ _id: adminId }, { $set: { activityClearedAt: new Date(now()) } });
    },
  };
}

async function mark(admin, event, patch) {
  if (!EVENT_ID.test(event)) throw new ValidationError('This entry was not found.', 'ACTIVITY_NOT_FOUND');
  await AdminActivityMark.updateOne({ admin, event }, { $set: patch }, { upsert: true });
}
