import { ConflictError, NotFoundError, ValidationError } from '../errors/AppError.js';
import { AppUser, MAX_PROFILES } from '../models/AppUser.js';
import { AuthSession } from '../models/AuthSession.js';
import { DeviceToken } from '../models/DeviceToken.js';
import { CYCLE_DAYS, Plan, PLAN_ICONS, VIDEO_QUALITIES } from '../models/Plan.js';
import { Subscription } from '../models/Subscription.js';
import { UserLoginLog } from '../models/UserLoginLog.js';
import { APP_LANGUAGES, readPreferences } from './preferencesService.js';
import { accountProfiles, cleanName, cleanProfileType, PROFILE_MAX_RATING } from './profileFields.js';
import { isObjectId } from './subscriptionService.js';

const toIso = value => (value ? new Date(value).toISOString() : null);
const toDay = value => (value ? new Date(value).toISOString().slice(0, 10) : '');
const CYCLE_LABELS = { monthly: 'Monthly', yearly: 'Yearly' };
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Plan in the Studio Panel's shape (`amount`, `cycle` label, `quality`, `kids`, `state`). */
export function formatAdminPlan(plan, subscribers = { active: 0, total: 0 }) {
  return {
    id: String(plan._id),
    name: plan.name,
    amount: plan.price,
    currency: plan.currency,
    cycle: CYCLE_LABELS[plan.cycle],
    durationDays: plan.durationDays,
    quality: plan.videoQuality,
    screens: plan.screens,
    devices: plan.devices,
    downloads: plan.downloads,
    kids: plan.kidsProfiles,
    maxProfiles: plan.maxProfiles ?? null,
    features: plan.features || [],
    recommended: Boolean(plan.isRecommended),
    icon: plan.icon || '',
    accentColor: plan.accentColor || '',
    sortOrder: plan.sortOrder,
    state: plan.isActive ? 'Active' : 'Archived',
    description: plan.description || '',
    // Viewers on the plan now, and everyone who ever had it.
    activeSubscribers: subscribers.active,
    totalSubscribers: subscribers.total,
    createdAt: toIso(plan.createdAt),
    updatedAt: toIso(plan.updatedAt),
  };
}

function formatAdminUser(user, subscription, pushDevices = 0) {
  return {
    id: String(user._id),
    accountId: user.accountId,
    name: user.fullName || user.profileName || '',
    email: user.email || '',
    mobile: user.mobile ? `${user.countryCode || ''} ${user.mobile}` : '',
    country: user.country || '',
    language: user.preferences?.language?.appLanguage || 'English',
    joined: toDay(user.createdAt),
    state: user.status === 'blocked' ? 'Suspended' : 'Active',
    plan: subscription?.planName || null,
    planExpiresAt: toIso(subscription?.endDate),
    lastLoginAt: toIso(user.lastLoginAt),
    lastActiveAt: toIso(user.lastActiveAt),
    loginCount: user.loginCount || 0,
    // Devices registered for push (FCM); fcmTokenUpdatedAt = when the latest one was last seen.
    pushDevices,
    fcmTokenUpdatedAt: toIso(user.fcmTokenUpdatedAt),
    avatarUrl: user.avatarUrl || null,
  };
}

const SUBSCRIPTION_STATE = { pending: 'Pending', active: 'Active', cancelled: 'Canceled', expired: 'Expired', failed: 'Failed' };

const USER_FIELDS = 'fullName profileName email countryCode mobile avatarUrl accountId';

/** `row.user` may be the id, or the user with USER_FIELDS (null when the account was deleted). */
function formatAdminSubscription(row) {
  const user = row.user?._id && row.user.accountId ? row.user : null;
  return {
    id: String(row._id),
    user: row.user ? String(row.user._id ?? row.user) : '',
    userName: user ? user.fullName || user.profileName || '' : null,
    userEmail: user?.email || '',
    userMobile: user?.mobile ? `${user.countryCode || ''} ${user.mobile}`.trim() : '',
    userAvatarUrl: user?.avatarUrl || null,
    accountId: user?.accountId || '',
    plan: String(row.plan),
    planName: row.planName,
    cycle: CYCLE_LABELS[row.planCycle] || '',
    state: SUBSCRIPTION_STATE[row.status],
    amount: row.amount,
    taxAmount: row.taxAmount,
    totalAmount: row.totalAmount,
    currency: row.currency,
    paymentMethod: row.paymentMethod,
    paymentGateway: row.paymentGateway,
    upiId: row.upiId || '',
    orderId: row.gatewayOrderId || null,
    paymentId: row.paymentId || null,
    invoiceNumber: row.invoiceNumber || null,
    // Given by an admin, without a payment.
    granted: row.paymentGateway === 'manual',
    paidAt: toIso(row.paidAt),
    cancelledAt: toIso(row.cancelledAt),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    subscribedAt: toDay(row.startDate || row.createdAt),
    expiresAt: toDay(row.endDate),
    endsAt: toIso(row.endDate),
  };
}

/** Profiles of an account from MongoDB; the main one has the account's id. */
const profilesOf = user => accountProfiles({ ...user, id: String(user._id) });

/**
 * Studio Panel membership pages: plans, users (view, edit, block, delete) and subscriptions (list, grant).
 */
export function createAdminManagementService({ subscriptions, sessions, users, accounts, library, settings, now = () => Date.now() }) {
  /** Push devices per user id. */
  async function countDevices(userIds) {
    const rows = await DeviceToken.aggregate([{ $match: { user: { $in: userIds } } }, { $group: { _id: '$user', count: { $sum: 1 } } }]);
    return new Map(rows.map(row => [String(row._id), row.count]));
  }

  async function readPlan(body, existing) {
    const patch = {};
    if (body.name !== undefined) {
      patch.name = String(body.name).trim();
      if (patch.name.length < 2 || patch.name.length > 60) throw new ValidationError('Enter a plan name (2–60 characters).');
    }
    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0) throw new ValidationError('Enter a price of 0 or more.');
      patch.price = Math.round(amount * 100) / 100;
    }
    if (body.cycle !== undefined) {
      patch.cycle = Object.keys(CYCLE_LABELS).find(key => CYCLE_LABELS[key] === body.cycle || key === body.cycle);
      if (!patch.cycle) throw new ValidationError('cycle must be Monthly or Yearly.');
      if (body.durationDays === undefined) patch.durationDays = CYCLE_DAYS[patch.cycle];
    }
    if (body.durationDays !== undefined) {
      if (!Number.isInteger(body.durationDays) || body.durationDays < 1) throw new ValidationError('durationDays must be a positive whole number.');
      patch.durationDays = body.durationDays;
    }
    if (body.quality !== undefined) {
      if (!VIDEO_QUALITIES.includes(body.quality)) throw new ValidationError(`quality must be one of: ${VIDEO_QUALITIES.join(', ')}.`);
      patch.videoQuality = body.quality;
    }
    for (const [key, field] of [['screens', 'screens'], ['devices', 'devices']]) {
      if (body[key] !== undefined) {
        if (!Number.isInteger(Number(body[key])) || Number(body[key]) < 1) throw new ValidationError(`${key} must be 1 or more.`);
        patch[field] = Number(body[key]);
      }
    }
    if (body.downloads !== undefined) patch.downloads = Boolean(body.downloads);
    if (body.kids !== undefined) patch.kidsProfiles = Boolean(body.kids);
    if (body.maxProfiles !== undefined) {
      patch.maxProfiles = body.maxProfiles === null || body.maxProfiles === '' ? null : Number(body.maxProfiles);
      if (patch.maxProfiles !== null && !(Number.isInteger(patch.maxProfiles) && patch.maxProfiles >= 1 && patch.maxProfiles <= MAX_PROFILES)) {
        throw new ValidationError(`Max profiles must be 1 to ${MAX_PROFILES}, or empty for ${MAX_PROFILES}.`);
      }
    }
    if (body.icon !== undefined) {
      if (!PLAN_ICONS.includes(body.icon)) throw new ValidationError(`icon must be empty or one of: ${PLAN_ICONS.filter(Boolean).join(', ')}.`);
      patch.icon = body.icon;
    }
    if (body.accentColor !== undefined) {
      patch.accentColor = String(body.accentColor).trim().toLowerCase();
      if (patch.accentColor && !/^#[0-9a-f]{6}$/.test(patch.accentColor)) throw new ValidationError('accentColor must look like #3b82f6.');
    }
    if (body.recommended !== undefined) patch.isRecommended = Boolean(body.recommended);
    if (body.sortOrder !== undefined) patch.sortOrder = Number(body.sortOrder) || 0;
    if (body.features !== undefined) patch.features = body.features.map(item => String(item).trim()).filter(Boolean);
    if (body.description !== undefined) patch.description = String(body.description).trim().slice(0, 300);
    if (body.state !== undefined) {
      if (!['Active', 'Archived'].includes(body.state)) throw new ValidationError('state must be Active or Archived.');
      patch.isActive = body.state === 'Active';
    }
    if (!existing) {
      if (!patch.name || patch.price === undefined) throw new ValidationError('Enter a plan name and price.');
      patch.cycle ??= 'monthly';
      patch.durationDays ??= CYCLE_DAYS[patch.cycle];
    }
    if (patch.name && (await Plan.exists({ name: patch.name, _id: { $ne: existing?._id } }))) {
      throw new ConflictError('A plan with this name already exists.', 'PLAN_EXISTS');
    }
    return patch;
  }

  async function loadPlan(id) {
    const plan = isObjectId(id) ? await Plan.findById(id).lean() : null;
    if (!plan) throw new NotFoundError('This plan was not found.', 'PLAN_NOT_FOUND');
    return plan;
  }

  /** Per plan: viewers on it now, and everyone who ever had it. */
  async function countSubscribers(planIds) {
    const live = { $and: [{ $eq: ['$status', 'active'] }, { $gt: ['$endDate', new Date(now())] }] };
    const rows = await Subscription.aggregate([
      { $match: { plan: { $in: planIds }, status: { $in: ['active', 'expired', 'cancelled'] } } },
      { $group: { _id: { plan: '$plan', user: '$user' }, live: { $max: { $cond: [live, 1, 0] } } } },
      { $group: { _id: '$_id.plan', active: { $sum: '$live' }, total: { $sum: 1 } } },
    ]);
    return new Map(rows.map(({ _id, active, total }) => [String(_id), { active, total }]));
  }
  const presentPlan = async plan => formatAdminPlan(plan, (await countSubscribers([plan._id])).get(String(plan._id)));

  const presentSubscription = async row =>
    formatAdminSubscription({ ...row, user: (await AppUser.findById(row.user, USER_FIELDS).lean()) ?? row.user });

  async function loadUser(id) {
    const user = isObjectId(id) ? await AppUser.findById(id).lean() : null;
    if (!user) throw new NotFoundError('This viewer account was not found.', 'USER_NOT_FOUND');
    return user;
  }

  /** Name and type changes of existing profiles, as a patch for the account. */
  function profilePatch(user, changes) {
    const patch = {};
    const others = (user.profiles || []).map(profile => ({ ...profile }));
    const mainId = String(user._id);
    for (const { id, name, type } of changes) {
      const main = id === mainId;
      const profile = main ? patch : others.find(item => item.id === id);
      if (!profile) throw new NotFoundError('This profile was not found.', 'PROFILE_NOT_FOUND');
      if (name !== undefined) profile[main ? 'profileName' : 'name'] = cleanName(name, 'profile name');
      if (type !== undefined) profile[main ? 'profileType' : 'type'] = cleanProfileType(type);
    }
    if (changes.some(change => change.id !== mainId)) patch.profiles = others;
    return patch;
  }

  const presentUser = async user =>
    formatAdminUser(user, await subscriptions.getActive(user._id), (await countDevices([user._id])).get(String(user._id)));

  return {
    async listPlans() {
      const plans = await Plan.find().sort({ sortOrder: 1, price: 1 }).lean();
      const subscribers = await countSubscribers(plans.map(plan => plan._id));
      return plans.map(plan => formatAdminPlan(plan, subscribers.get(String(plan._id))));
    },

    async createPlan(body) {
      return formatAdminPlan((await Plan.create(await readPlan(body, null))).toObject());
    },

    async updatePlan(id, body) {
      const existing = await loadPlan(id);
      return presentPlan(await Plan.findByIdAndUpdate(id, { $set: await readPlan(body, existing) }, { new: true, runValidators: true }).lean());
    },

    /** Payment history keeps the plan's name, so only a plan that viewers are on now must stay. */
    async deletePlan(id) {
      const plan = await loadPlan(id);
      const active = (await countSubscribers([plan._id])).get(String(plan._id))?.active ?? 0;
      if (active) {
        throw new ConflictError(
          `${active} ${active === 1 ? 'viewer is' : 'viewers are'} on this plan. Disable it instead: no one new can buy it and they keep it until it ends.`,
          'PLAN_IN_USE'
        );
      }
      await Plan.deleteOne({ _id: plan._id });
    },

    /** Users page: search by name, email, mobile or account id; filter by Active / Suspended. */
    async listUsers({ q, state, page = 1, limit = 50 } = {}) {
      const filter = {};
      if (q) {
        const pattern = new RegExp(escapeRegex(String(q).trim()), 'i');
        filter.$or = [{ fullName: pattern }, { email: pattern }, { mobile: pattern }, { accountId: pattern }];
      }
      if (state) filter.status = state === 'Suspended' ? 'blocked' : 'active';
      const size = Math.min(200, Math.max(1, Number(limit) || 50));
      const skip = (Math.max(1, Number(page) || 1) - 1) * size;
      const [rows, total] = await Promise.all([
        AppUser.find(filter, '-passwordHash -preferences.parental -parentalPinHash').sort({ createdAt: -1 }).skip(skip).limit(size).lean(),
        AppUser.countDocuments(filter),
      ]);
      const active = await Subscription.find({
        user: { $in: rows.map(row => row._id) },
        status: 'active',
        endDate: { $gt: new Date(now()) },
      }).lean();
      const byUser = new Map(active.map(row => [String(row.user), row]));
      const devices = await countDevices(rows.map(row => row._id));
      return {
        items: rows.map(row => formatAdminUser(row, byUser.get(String(row._id)), devices.get(String(row._id)))),
        total,
        page: Number(page) || 1,
        limit: size,
      };
    },

    /** Users → View: everything stored about one viewer. Tokens are never included. */
    async getUser(id) {
      const user = await loadUser(id);
      const userId = String(user._id);
      const profiles = profilesOf(user);
      const [summary, activity, payments, devices, logins, signedInDevices] = await Promise.all([
        presentUser(user),
        library.activityOf(profiles.map(profile => profile.id)),
        Subscription.find({ user: user._id }).sort({ createdAt: -1 }).limit(100).lean(),
        DeviceToken.find({ user: user._id }, 'platform appVersion lastSeenAt').sort({ lastSeenAt: -1 }).limit(50).lean(),
        UserLoginLog.find({ userId: user._id }).sort({ loginAt: -1 }).limit(50).lean(),
        AuthSession.countDocuments({ subjectType: 'user', subjectId: userId, purgeAt: { $gt: new Date(now()) } }),
      ]);
      return {
        ...summary,
        countryCode: user.countryCode || '',
        mobileNumber: user.mobile || '',
        dateOfBirth: user.dateOfBirth || '',
        googleLinked: Boolean(user.googleId),
        profileCompleted: Boolean(user.profileCompleted),
        createdAt: toIso(user.createdAt),
        signedInDevices,
        profiles: profiles.map(profile => ({ ...profile, maxRating: PROFILE_MAX_RATING[profile.type] })),
        ...activity,
        payments: payments.map(formatAdminSubscription),
        devices: devices.map(row => ({
          id: String(row._id),
          platform: row.platform || '',
          appVersion: row.appVersion || '',
          lastSeenAt: toIso(row.lastSeenAt),
        })),
        logins: logins.map(row => ({
          id: String(row._id),
          event: row.event,
          provider: row.authProvider,
          ipAddress: row.ipAddress || '',
          userAgent: row.userAgent || '',
          loginAt: toIso(row.loginAt),
          lastActiveAt: toIso(row.lastActiveAt),
        })),
        preferences: readPreferences(user, await settings.defaults()),
      };
    },

    /**
     * Users → Edit and Block / Unblock. Send only what changed. Suspending ends every session of the
     * user. Email and mobile are what the user signs in with: they stay unique and one must remain.
     */
    async updateUser(id, { state, name, language, profiles, ...details }) {
      const user = await loadUser(id);
      const patch = profiles ? profilePatch(user, profiles) : {};
      if (state !== undefined) {
        if (!['Active', 'Suspended'].includes(state)) throw new ValidationError('state must be Active or Suspended.');
        patch.status = state === 'Suspended' ? 'blocked' : 'active';
      }
      if (language !== undefined) {
        if (!APP_LANGUAGES.includes(language)) throw new ValidationError(`Language must be one of: ${APP_LANGUAGES.join(', ')}.`);
        patch['preferences.language.appLanguage'] = language;
      }
      // Checked and saved by the same code as Edit Profile in the app; nothing is saved when it fails.
      if (name !== undefined) details.fullName = name;
      if (Object.keys(details).length) await users.editProfile(String(user._id), details);
      const updated = await AppUser.findByIdAndUpdate(user._id, { $set: patch }, { new: true, runValidators: true }).lean();
      if (state === 'Suspended') await sessions.revokeAll('user', String(user._id));
      return presentUser(updated);
    },

    async deleteUser(id) {
      await accounts.deleteAccount(String((await loadUser(id))._id));
    },

    async listSubscriptions({ state, userId } = {}) {
      const filter = {};
      if (state) {
        const status = Object.keys(SUBSCRIPTION_STATE).find(key => SUBSCRIPTION_STATE[key] === state);
        if (!status) throw new ValidationError(`state must be one of: ${Object.values(SUBSCRIPTION_STATE).join(', ')}.`);
        filter.status = status;
      }
      if (userId) {
        if (!isObjectId(userId)) throw new ValidationError('userId is not valid.');
        filter.user = userId;
      }
      await subscriptions.expireDue();
      const rows = await Subscription.find(filter).sort({ createdAt: -1 }).limit(1000).populate('user', USER_FIELDS).lean();
      return rows.map(formatAdminSubscription);
    },

    /** Changes the expiry date, cancels the plan, or starts it again. */
    async updateSubscription(id, body) {
      return presentSubscription(await subscriptions.adjust(id, body));
    },

    /** Removes the record (also from the viewer's payment history). A running plan is cancelled first. */
    async deleteSubscription(id) {
      const row = isObjectId(id) ? await Subscription.findById(id).lean() : null;
      if (!row) throw new NotFoundError('This subscription was not found.', 'SUBSCRIPTION_NOT_FOUND');
      if (row.status === 'active' && row.endDate > new Date(now())) {
        throw new ConflictError('Cancel this plan before deleting its record.', 'SUBSCRIPTION_ACTIVE');
      }
      await Subscription.deleteOne({ _id: row._id });
    },

    /** Viewer plan editor: gives the user a plan now (no payment); the current plan is replaced. */
    async grantSubscription({ userId, planId }, adminId) {
      const user = await loadUser(userId);
      if (user.status !== 'active') throw new ValidationError('Only active accounts can receive a plan.', 'USER_SUSPENDED');
      return formatAdminSubscription({ ...(await subscriptions.grant(user._id, planId, adminId)), user });
    },
  };
}
