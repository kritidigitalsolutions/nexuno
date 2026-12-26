import { AppUser } from '../models/AppUser.js';
import { Subscription } from '../models/Subscription.js';
import { REPORT_OFFSET_MS, reportHour, WatchTime } from '../models/WatchTime.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const ANALYTICS_RANGES = ['day', 'week', 'month', 'year', 'all'];
const PAID = { status: { $in: ['active', 'expired', 'cancelled'] } };
/** All time is shown by month up to this many months, then by year. */
const MAX_MONTHS = 24;

const label = options => {
  const format = new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'Asia/Kolkata' });
  return date => format.format(date);
};
const hourLabel = label({ hour: 'numeric', hour12: true });
const dayLabel = label({ day: 'numeric', month: 'short' });
const monthLabel = label({ month: 'short', year: '2-digit' });
const yearLabel = label({ year: 'numeric' });

/** Start of the month `offset` months away from the month of `at`, in Indian time. */
function monthStart(at, offset = 0) {
  const local = new Date(Number(at) + REPORT_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + offset, 1) - REPORT_OFFSET_MS);
}

function everyMonth(from, at) {
  const local = date => new Date(Number(date) + REPORT_OFFSET_MS);
  const [first, last] = [local(from), local(at)];
  const months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() + 1;
  if (months <= MAX_MONTHS) {
    return { label: monthLabel, starts: Array.from({ length: months }, (_, index) => monthStart(at, index - months + 1)) };
  }
  const years = last.getUTCFullYear() - first.getUTCFullYear() + 1;
  return {
    label: yearLabel,
    starts: Array.from({ length: years }, (_, index) => new Date(Date.UTC(first.getUTCFullYear() + index, 0, 1) - REPORT_OFFSET_MS)),
  };
}

/** Points of the chart: where each one starts (Indian time), its label, and where the last one ends. */
export function reportBuckets(range, at, firstRecord = at) {
  const hour = reportHour(at).getTime();
  const today = Math.floor((Number(at) + REPORT_OFFSET_MS) / DAY_MS) * DAY_MS - REPORT_OFFSET_MS;
  const steps = (end, step, count) => Array.from({ length: count }, (_, index) => new Date(end - (count - 1 - index) * step));
  const { starts, label: name } = {
    day: () => ({ starts: steps(hour, HOUR_MS, 24), label: hourLabel }),
    week: () => ({ starts: steps(today, DAY_MS, 7), label: dayLabel }),
    month: () => ({ starts: steps(today, DAY_MS, 30), label: dayLabel }),
    year: () => everyMonth(monthStart(at, -11), at),
    all: () => everyMonth(firstRecord, at),
  }[range]();
  return { starts, labels: starts.map(name), end: new Date(Number(at) + 1) };
}

/** Real numbers for Overview and Analytics, counted from accounts, payments and playback. */
export function createAnalyticsService({ now = () => Date.now() } = {}) {
  async function firstRecord(at) {
    const [user, payment, watch] = await Promise.all([
      AppUser.findOne({}, 'createdAt').sort({ createdAt: 1 }).lean(),
      Subscription.findOne({ paidAt: { $ne: null } }, 'paidAt').sort({ paidAt: 1 }).lean(),
      WatchTime.findOne({}, 'hour').sort({ hour: 1 }).lean(),
    ]);
    return Math.min(at, ...[user?.createdAt, payment?.paidAt, watch?.hour].filter(Boolean).map(Number));
  }

  async function series(Model, { starts, labels, end }, field, sum, filter = {}, scale = 1) {
    const rows = await Model.aggregate([
      { $match: { ...filter, [field]: { $gte: starts[0], $lt: end } } },
      { $bucket: { groupBy: `$${field}`, boundaries: [...starts, end], default: 'other', output: { value: { $sum: sum } } } },
    ]);
    const byStart = new Map(rows.map(row => [Number(row._id), row.value]));
    const round = value => Math.round((value / scale) * 100) / 100;
    const values = starts.map(start => byStart.get(Number(start)) ?? 0);
    return {
      total: round(values.reduce((total, value) => total + value, 0)),
      points: values.map((value, index) => ({ label: labels[index], value: round(value) })),
    };
  }

  return {
    async report(range = 'week') {
      const at = now();
      const buckets = reportBuckets(range, at, range === 'all' ? await firstRecord(at) : at);
      const active = { status: 'active', endDate: { $gt: new Date(at) } };
      const [subscribers, watch, signups, revenue, test] = await Promise.all([
        Subscription.distinct('user', active),
        series(WatchTime, buckets, 'hour', '$seconds', {}, 3600),
        series(AppUser, buckets, 'createdAt', 1),
        series(Subscription, buckets, 'paidAt', '$totalAmount', { ...PAID, paymentGateway: 'razorpay' }),
        // Payments made with PAYMENT_DEV_MODE: no money moved, so they are not revenue.
        series(Subscription, buckets, 'paidAt', '$totalAmount', { ...PAID, paymentGateway: 'dev' }),
      ]);
      return { range, activeSubscribers: subscribers.length, watch, signups, revenue, testPayments: test.total };
    },
  };
}
