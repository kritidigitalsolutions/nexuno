import { NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError.js';
import { Content } from '../models/Content.js';
import { Notification, NOTIFICATION_TYPES, NotificationRead } from '../models/Notification.js';
import { ratingFilter } from './profileFields.js';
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
    push: row.lastPush ?? null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    updated: toIso(row.updatedAt)?.slice(0, 10) ?? '',
  };
}

/**
 * In-app notifications: written and published in the Studio Panel, listed in the app with read
 * state. "subscribers" notifications are only shown to users with an active plan. Kids and Teen
 * profiles do not get notifications about titles they cannot see. Read and deleted state is per account.
 */
export function createNotificationService({ subscriptions, push = null, now = () => Date.now() }) {
  /** Sends the push when a notification is first published, and saves the outcome on it. */
  async function pushIfNewlyPublished(row, before) {
    if (!push || row.status !== 'published' || before?.publishedAt) return row;
    return sendPush(row);
  }

  async function sendPush(row) {
    const lastPush = await push.sendNotification(row);
    return Notification.findByIdAndUpdate(row._id, { $set: { lastPush } }, { new: true }).lean();
  }

  async function visibleFilter({ userId, ratings }, type) {
    const active = await subscriptions.getActive(userId);
    const deleted = await NotificationRead.find({ user: userId, deletedAt: { $ne: null } }).distinct('notification');
    const filter = { status: 'published', publishedAt: { $lte: new Date(now()) } };
    if (deleted.length) filter._id = { $nin: deleted };
    if (!active) filter.audience = 'all';
    if (ratings) {
      const linked = await Notification.distinct('content', { status: 'published', content: { $ne: null } });
      filter.content = { $in: [null, ...(await Content.find({ _id: { $in: linked }, ...ratingFilter(ratings) }).distinct('_id'))] };
    }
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
    async list(viewer, { type, page = 1, limit = 20 } = {}) {
      const filter = await visibleFilter(viewer, type);
      const size = Math.min(50, Math.max(1, Number(limit) || 20));
      const skip = (Math.max(1, Number(page) || 1) - 1) * size;
      const [rows, total, allIds] = await Promise.all([
        Notification.find(filter).sort({ publishedAt: -1 }).skip(skip).limit(size).lean(),
        Notification.countDocuments(filter),
        Notification.find(await visibleFilter(viewer)).distinct('_id'),
      ]);
      const reads = await NotificationRead.find({ user: viewer.userId, notification: { $in: allIds } }, 'notification').lean();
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

    async markRead(viewer, notificationId) {
      const { userId } = viewer;
      const filter = await visibleFilter(viewer);
      const found = isObjectId(notificationId) && (await Notification.exists({ $and: [filter, { _id: notificationId }] }));
      if (!found) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      await NotificationRead.updateOne(
        { user: userId, notification: notificationId },
        { $setOnInsert: { user: userId, notification: notificationId } },
        { upsert: true }
      );
    },

    /** "Mark all Read". */
    async markAllRead(viewer) {
      const { userId } = viewer;
      const ids = await Notification.find(await visibleFilter(viewer)).distinct('_id');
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

    /** Deletes one notification from this user's Notifications screen (others still see it). */
    async remove(viewer, notificationId) {
      const { userId } = viewer;
      const filter = await visibleFilter(viewer);
      const found = isObjectId(notificationId) && (await Notification.exists({ $and: [filter, { _id: notificationId }] }));
      if (!found) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      await NotificationRead.updateOne(
        { user: userId, notification: notificationId },
        { $set: { deletedAt: new Date(now()) }, $setOnInsert: { user: userId, notification: notificationId } },
        { upsert: true }
      );
    },

    /** "Clear all": deletes every notification on this user's screen, or only one `type` (chip). */
    async removeAll(viewer, { type } = {}) {
      const { userId } = viewer;
      const ids = await Notification.find(await visibleFilter(viewer, type)).distinct('_id');
      if (ids.length) {
        const deletedAt = new Date(now());
        await NotificationRead.bulkWrite(
          ids.map(id => ({
            updateOne: {
              filter: { user: userId, notification: id },
              update: { $set: { deletedAt }, $setOnInsert: { user: userId, notification: id } },
              upsert: true,
            },
          })),
          { ordered: false }
        );
      }
      return { deleted: ids.length };
    },

    // Studio Panel
    async adminList() {
      const rows = await Notification.find().sort({ createdAt: -1 }).limit(500).lean();
      return rows.map(formatAdminNotification);
    },

    async adminCreate(body) {
      const row = await Notification.create({ status: 'draft', ...(await readPatch(body, null)) });
      return formatAdminNotification(await pushIfNewlyPublished(row.toObject(), null));
    },

    async adminUpdate(id, body) {
      const existing = isObjectId(id) ? await Notification.findById(id).lean() : null;
      if (!existing) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      const row = await Notification.findByIdAndUpdate(id, { $set: await readPatch(body, existing) }, { new: true }).lean();
      return formatAdminNotification(await pushIfNewlyPublished(row, existing));
    },

    /** Sends the push for a published notification again ("Send push" in the Studio Panel). */
    async adminSendPush(id) {
      const row = isObjectId(id) ? await Notification.findById(id).lean() : null;
      if (!row) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      if (row.status !== 'published') throw new ValidationError('Publish the notification before sending it as a push.', 'NOTIFICATION_NOT_PUBLISHED');
      if (!push?.configured) {
        throw new ServiceUnavailableError('Push notifications are not set up on this server. Add the Firebase service account and restart.', 'PUSH_NOT_CONFIGURED');
      }
      return formatAdminNotification(await sendPush(row));
    },

    async adminDelete(id) {
      const row = isObjectId(id) ? await Notification.findByIdAndDelete(id).lean() : null;
      if (!row) throw new NotFoundError('This notification was not found.', 'NOTIFICATION_NOT_FOUND');
      await NotificationRead.deleteMany({ notification: row._id });
    },
  };
}
