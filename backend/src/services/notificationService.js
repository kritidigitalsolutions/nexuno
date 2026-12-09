import { NotFoundError, ValidationError } from '../errors/AppError.js';
import { Content } from '../models/Content.js';
import { Notification, NOTIFICATION_TYPES, NotificationRead } from '../models/Notification.js';
import { isObjectId } from './subscriptionService.js';

const toIso = value => (value ? new Date(value).toISOString() : null);

/** Studio Panel labels ↔ stored values. */
export const NOTIFICATION_TYPE_LABELS = {
  new_releases: 'New Releases',
  episodes: 'Episodes',
  subscriptions: 'Subscriptions',
  offers: 'Offers',
  continue_watching: 'Continue Watching',
};
const AUDIENCE_LABELS = { all: 'All users', subscribers: 'Subscribers' };
const fromLabel = (labels, value) => Object.keys(labels).find(key => labels[key] === value || key === value);

/** Notification in the Studio Panel's shape (`name`, label types, `state`). */
export function formatAdminNotification(row) {
  return {
    id: String(row._id),
    name: row.title,
    message: row.message,
    type: NOTIFICATION_TYPE_LABELS[row.type],
    audience: AUDIENCE_LABELS[row.audience],
    state: row.status === 'published' ? 'Published' : 'Draft',
    contentId: row.content ? String(row.content) : null,
    publishedAt: toIso(row.publishedAt),
    updated: toIso(row.updatedAt)?.slice(0, 10) ?? '',
  };
}

/**
 * In-app notifications: written and published in the Studio Panel, listed in the app with read
 * state. "subscribers" notifications are only shown to users with an active plan.
 */
export function createNotificationService({ subscriptions, now = () => Date.now() }) {
  async function visibleFilter(userId, type) {
    const active = await subscriptions.getActive(userId);
    const filter = { status: 'published', publishedAt: { $lte: new Date(now()) } };
    if (!active) filter.audience = 'all';
    if (type) {
      if (!NOTIFICATION_TYPES.includes(type)) throw new ValidationError(`type must be one of: ${NOTIFICATION_TYPES.join(', ')}.`);
      filter.type = type;
    }
    return filter;
  }

  /** Reads a Studio Panel notification body (`name`, `type` label, `audience` label, `state`). */
  async function readPatch(body, existing) {
    const patch = {};
    if (body.name !== undefined) patch.title = String(body.name).trim();
    if (body.message !== undefined) patch.message = String(body.message).trim();
    if (body.type !== undefined) {
      patch.type = fromLabel(NOTIFICATION_TYPE_LABELS, body.type);
      if (!patch.type) throw new ValidationError(`type must be one of: ${Object.values(NOTIFICATION_TYPE_LABELS).join(', ')}.`);
    }
    if (body.audience !== undefined) {
      patch.audience = fromLabel(AUDIENCE_LABELS, body.audience);
      if (!patch.audience) throw new ValidationError('audience must be "All users" or "Subscribers".');
    }
    if (body.contentId !== undefined) {
      if (body.contentId === null || body.contentId === '') patch.content = null;
      else if (!isObjectId(body.contentId) || !(await Content.exists({ _id: body.contentId }))) {
        throw new ValidationError('contentId does not match a title.', 'CONTENT_NOT_FOUND');
      } else patch.content = body.contentId;
    }
    if (body.state !== undefined) {
      if (!['Draft', 'Published'].includes(body.state)) throw new ValidationError('state must be Draft or Published.');
      patch.status = body.state === 'Published' ? 'published' : 'draft';
      if (patch.status === 'published' && !existing?.publishedAt) patch.publishedAt = new Date(now());
    }
    const merged = { ...existing, ...patch };
    if (!merged.title || !merged.message) throw new ValidationError('Enter a title and a message.');
    if (merged.title.length > 120 || merged.message.length > 500) {
      throw new ValidationError('Keep the title under 120 and the message under 500 characters.');
    }
    return patch;
  }

  return {
    /** Notifications screen. `type` filters by chip: new_releases, episodes, subscriptions, offers. */
    async list(userId, { type, page = 1, limit = 20 } = {}) {
      const filter = await visibleFilter(userId, type);
      const size = Math.min(50, Math.max(1, Number(limit) || 20));
      const skip = (Math.max(1, Number(page) || 1) - 1) * size;
      const [rows, total, allIds] = await Promise.all([
        Notification.find(filter).sort({ publishedAt: -1 }).skip(skip).limit(size).lean(),
        Notification.countDocuments(filter),
        Notification.find(await visibleFilter(userId)).distinct('_id'),
      ]);
      const reads = await NotificationRead.find({ user: userId, notification: { $in: allIds } }, 'notification').lean();
      const readIds = new Set(reads.map(row => String(row.notification)));
      return {
        items: rows.map(row => ({
          id: String(row._id),
          title: row.title,
          message: row.message,
          type: row.type,
          contentId: row.content ? String(row.content) : null,
          publishedAt: toIso(row.publishedAt),
          read: readIds.has(String(row._id)),
        })),
        total,
        unreadCount: allIds.filter(id => !readIds.has(String(id))).length,
      };
    },

    async markRead(userId, notificationId) {
      const filter = await visibleFilter(userId);
      const found = isObjectId(notificationId) && (await Notification.exists({ ...filter, _id: notificationId }));
      if (!found) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      await NotificationRead.updateOne(
        { user: userId, notification: notificationId },
        { $setOnInsert: { user: userId, notification: notificationId } },
        { upsert: true }
      );
    },

    /** "Mark all Read". */
    async markAllRead(userId) {
      const ids = await Notification.find(await visibleFilter(userId)).distinct('_id');
      if (ids.length) {
        await NotificationRead.bulkWrite(
          ids.map(id => ({
            updateOne: {
              filter: { user: userId, notification: id },
              update: { $setOnInsert: { user: userId, notification: id } },
              upsert: true,
            },
          })),
          { ordered: false }
        );
      }
      return { marked: ids.length };
    },

    // Studio Panel
    async adminList() {
      const rows = await Notification.find().sort({ createdAt: -1 }).limit(500).lean();
      return rows.map(formatAdminNotification);
    },

    async adminCreate(body) {
      const row = await Notification.create({ status: 'draft', ...(await readPatch(body, null)) });
      return formatAdminNotification(row.toObject());
    },

    async adminUpdate(id, body) {
      const existing = isObjectId(id) ? await Notification.findById(id).lean() : null;
      if (!existing) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      const row = await Notification.findByIdAndUpdate(id, { $set: await readPatch(body, existing) }, { new: true }).lean();
      return formatAdminNotification(row);
    },

    async adminDelete(id) {
      const row = isObjectId(id) ? await Notification.findByIdAndDelete(id).lean() : null;
      if (!row) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      await NotificationRead.deleteMany({ notification: row._id });
    },
  };
}
