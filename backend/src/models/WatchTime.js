import mongoose from 'mongoose';
import { WatchProgress } from './WatchProgress.js';

const HOUR_MS = 60 * 60 * 1000;

/** Reports count days in Indian time (UTC+5:30, no daylight saving). */
export const REPORT_OFFSET_MS = 5.5 * HOUR_MS;

/**
 * Seconds watched per title and hour, for Overview and Analytics. watch_progress only has the last
 * position of each profile, so it cannot tell when the hours were watched.
 */
const watchTimeSchema = new mongoose.Schema(
  {
    content: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true },
    hour: { type: Date, required: true },
    seconds: { type: Number, default: 0, min: 0 },
  },
  { collection: 'watch_time' }
);

watchTimeSchema.index({ hour: 1, content: 1 }, { unique: true });
watchTimeSchema.index({ content: 1 });

export const WatchTime = mongoose.models.WatchTime || mongoose.model('WatchTime', watchTimeSchema);

/** Start of the hour in Indian time. */
export const reportHour = at => new Date(Math.floor((Number(at) + REPORT_OFFSET_MS) / HOUR_MS) * HOUR_MS - REPORT_OFFSET_MS);

export async function addWatchTime(content, seconds, at) {
  if (!(seconds > 0)) return;
  await WatchTime.updateOne({ content, hour: reportHour(at) }, { $inc: { seconds: Math.round(seconds) } }, { upsert: true });
}

/**
 * Hours watched before this collection existed, estimated from where each profile stopped. Run once.
 */
export async function backfillWatchTime() {
  const rows = await WatchProgress.aggregate([
    {
      $group: {
        _id: { content: '$content', hour: { $dateTrunc: { date: '$lastWatchedAt', unit: 'hour', timezone: '+05:30' } } },
        seconds: { $sum: { $cond: ['$completed', '$durationSeconds', '$positionSeconds'] } },
      },
    },
    { $match: { seconds: { $gt: 0 } } },
  ]);
  if (rows.length) {
    await WatchTime.bulkWrite(
      rows.map(({ _id, seconds }) => ({ updateOne: { filter: _id, update: { $setOnInsert: { seconds } }, upsert: true } })),
      { ordered: false }
    );
  }
  return rows.length;
}
