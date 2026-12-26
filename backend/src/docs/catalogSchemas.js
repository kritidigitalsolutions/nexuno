/**
 * Shared JSON schemas for the catalog, library, subscription, notification and preference APIs.
 * They validate requests, filter responses and are shown in Swagger (/api/docs).
 */
const str = { type: 'string' };
const nstr = { type: ['string', 'null'] };
const num = { type: 'number' };
const int = { type: 'integer' };
const bool = { type: 'boolean' };
const strings = { type: 'array', items: str };

export const objectId = { type: 'string', pattern: '^[a-fA-F0-9]{24}$', description: 'MongoDB id' };

export const mediaRef = {
  type: ['object', 'null'],
  properties: { url: str, format: { type: 'string', description: 'auto | hls | dash | file | image | vtt' } },
};

export const ok = (data, description) => ({
  type: 'object',
  ...(description ? { description } : {}),
  properties: { success: bool, message: str, data },
});
export const okMessage = { type: 'object', properties: { success: bool, message: str } };

const cardProperties = {
  id: str,
  slug: str,
  title: str,
  type: { type: 'string', enum: ['film', 'series', 'documentary', 'short'] },
  poster: mediaRef,
  thumbnail: mediaRef,
  ageRating: nstr,
  releaseYear: { type: ['integer', 'null'] },
  language: nstr,
  genres: strings,
  access: { type: 'string', enum: ['free', 'subscription'] },
  runtimeMinutes: num,
  totalSeasons: int,
  totalEpisodes: int,
  // Content (home) and Details only: see catalogService directVideo.
  video: {
    ...mediaRef,
    description:
      'Main video `{ url, format }` of a film / documentary / short, when this user may play it now (free, or an active plan, and allowed by parental controls). `null` when locked and for series (play episodes with the Play API).',
  },
};

const episodeProperties = {
  id: str,
  seasonNumber: int,
  episodeNumber: int,
  title: str,
  description: str,
  runtimeMinutes: num,
  thumbnail: mediaRef,
};

const progressSchema = {
  type: ['object', 'null'],
  properties: {
    episodeId: nstr,
    positionSeconds: num,
    durationSeconds: num,
    completed: bool,
    lastWatchedAt: nstr,
  },
};

export const card = { $ref: 'ContentCard#' };
export const episode = { $ref: 'Episode#' };
export const episodeOrNull = { type: ['object', 'null'], properties: episodeProperties };
export const cardWith = extra => ({ type: 'object', properties: { ...cardProperties, ...extra } });
export const cardWithProgress = cardWith({ progress: progressSchema });
export const progress = progressSchema;

export const page = items => ({
  type: 'object',
  properties: { items: { type: 'array', items }, page: int, limit: int, total: { type: ['integer', 'null'] }, hasMore: bool },
});

export const pagingQuery = {
  page: { type: 'integer', minimum: 1, default: 1 },
  limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
};

const planProperties = {
  id: str,
  name: str,
  description: str,
  price: num,
  currency: str,
  cycle: { type: 'string', enum: ['monthly', 'yearly'] },
  durationDays: int,
  videoQuality: str,
  screens: int,
  devices: int,
  downloads: bool,
  kidsProfiles: bool,
  maxProfiles: { type: 'integer', description: 'Profiles the account can have on this plan' },
  features: strings,
  isRecommended: bool,
  icon: { type: 'string', description: 'star | film | layers | member, or empty' },
  accentColor: { type: 'string', description: '#rrggbb, or empty for the app\'s own color' },
};

const subscriptionProperties = {
  id: str,
  planId: str,
  planName: str,
  planCycle: str,
  status: { type: 'string', enum: ['pending', 'active', 'cancelled', 'expired', 'failed'] },
  amount: num,
  taxAmount: num,
  totalAmount: num,
  currency: str,
  paymentMethod: str,
  startDate: nstr,
  endDate: nstr,
  nextBillingDate: nstr,
};

export const plan = { $ref: 'Plan#' };
export const planOrNull = { type: ['object', 'null'], properties: planProperties };
export const subscription = { $ref: 'Subscription#' };
export const subscriptionOrNull = { type: ['object', 'null'], properties: subscriptionProperties };

export const preferencesSchema = {
  $id: 'Preferences',
  type: 'object',
  properties: {
    playback: {
      type: 'object',
      properties: {
        videoQuality: str,
        autoplayNextEpisode: bool,
        skipIntro: bool,
        previewAutoplay: bool,
        pictureInPicture: bool,
        audioLanguage: str,
        subtitleLanguage: str,
        alwaysShowSubtitles: bool,
        dataSaver: bool,
      },
    },
    notifications: {
      type: 'object',
      properties: { all: bool, newReleases: bool, newEpisodes: bool, continueWatching: bool, billing: bool, offers: bool },
    },
    language: { type: 'object', properties: { appLanguage: str, contentLanguages: strings } },
    parental: {
      type: 'object',
      properties: { enabled: bool, allowedRating: str, requirePinForMature: bool, kidsProfileLock: bool, pinSet: bool },
    },
    theme: { type: 'string', enum: ['dark', 'light'] },
  },
};

const adminAsset = {
  type: ['object', 'null'],
  properties: { kind: { type: 'string', enum: ['url'] }, url: str, format: str, id: str, name: str },
};

/** Studio Panel title (frontend catalogModel.initialContent). */
export const adminTitleProperties = {
  id: str,
  etag: str,
  slug: str,
  name: str,
  type: { type: 'string', enum: ['Film', 'Series', 'Documentary', 'Short'] },
  genre: { type: 'string', description: 'Comma-separated' },
  language: str,
  synopsis: str,
  originalTitle: str,
  releaseDate: { type: 'string', description: 'YYYY-MM-DD' },
  rating: { type: 'string', enum: ['', 'U', 'U/A 7+', 'U/A 13+', 'U/A 16+', 'A'] },
  runtime: { type: ['integer', 'string'], description: 'Minutes' },
  cast: { type: 'string', description: 'Comma-separated names' },
  director: str,
  producer: str,
  tags: { type: 'string', description: 'Comma-separated' },
  categoryId: str,
  status: { type: 'string', enum: ['Draft', 'Scheduled', 'Published'] },
  publishAt: str,
  access: { type: 'string', enum: ['Subscription', 'Free'] },
  territories: str,
  featured: bool,
  bannerPriority: int,
  priority: {
    type: ['integer', 'null'],
    minimum: 1,
    maximum: 9999,
    description: 'App order: 1 is shown first (Trending, category rows, browse and search). `null` = no priority: after the prioritized titles.',
  },
  date: { type: 'string', description: 'Last update day (YYYY-MM-DD), read-only' },
  assets: {
    type: 'object',
    properties: { main: adminAsset, trailer: adminAsset, poster: adminAsset, thumbnail: adminAsset },
  },
  episodes: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: str,
        season: { type: ['integer', 'string'] },
        number: { type: ['integer', 'string'] },
        name: str,
        runtime: { type: ['integer', 'string'] },
        synopsis: str,
        video: adminAsset,
        thumbnail: adminAsset,
      },
    },
  },
  subtitles: {
    type: 'array',
    items: { type: 'object', properties: { id: str, language: str, label: str, file: adminAsset } },
  },
  views: int,
  createdAt: nstr,
  updatedAt: nstr,
  // Get title (View) only.
  categoryName: str,
  stats: { type: 'object', properties: { watchlists: int, viewers: int, completed: int, watchHours: num } },
};

const readOnlyTitleKeys = ['id', 'etag', 'slug', 'views', 'createdAt', 'updatedAt', 'date', 'categoryName', 'stats'];
export const adminTitleBody = {
  type: 'object',
  properties: Object.fromEntries(Object.entries(adminTitleProperties).filter(([key]) => !readOnlyTitleKeys.includes(key))),
};

export const adminCategoryProperties = {
  id: str,
  name: str,
  slug: str,
  description: str,
  order: int,
  state: { type: 'string', enum: ['Visible', 'Hidden'] },
  curatedTitleIds: strings,
  titleCount: int,
  createdAt: nstr,
  updatedAt: nstr,
};

export const adminPlanProperties = {
  id: str,
  name: str,
  amount: num,
  currency: str,
  cycle: { type: 'string', enum: ['Monthly', 'Yearly'] },
  durationDays: int,
  quality: { type: 'string', enum: ['360p', '480p', '720p', '1080p', '4K'] },
  screens: int,
  devices: int,
  downloads: bool,
  kids: bool,
  maxProfiles: { type: ['integer', 'null'] },
  features: strings,
  recommended: bool,
  icon: str,
  accentColor: str,
  sortOrder: int,
  state: { type: 'string', enum: ['Active', 'Archived'] },
  description: str,
  activeSubscribers: int,
  totalSubscribers: int,
  createdAt: nstr,
  updatedAt: nstr,
};

export const adminNotificationProperties = {
  id: str,
  name: str,
  message: str,
  type: { type: 'string', enum: ['New Releases', 'Episodes', 'Subscriptions', 'Offers', 'Continue Watching'] },
  audience: { type: 'string', enum: ['All users', 'Subscribers'] },
  state: { type: 'string', enum: ['Draft', 'Published'] },
  contentId: nstr,
  publishedAt: nstr,
  // Outcome of the last push: status sent | no_recipients | not_configured | failed.
  push: {
    type: ['object', 'null'],
    properties: {
      status: str,
      users: { type: 'integer' },
      tokens: { type: 'integer' },
      successCount: { type: 'integer' },
      failureCount: { type: 'integer' },
      removedTokens: { type: 'integer' },
      sentAt: str,
    },
  },
  createdAt: nstr,
  updatedAt: nstr,
  updated: str,
};

export const adminUserProperties = {
  id: str,
  accountId: str,
  name: str,
  email: str,
  mobile: str,
  country: str,
  language: str,
  joined: str,
  state: { type: 'string', enum: ['Active', 'Suspended'] },
  plan: nstr,
  planExpiresAt: nstr,
  lastLoginAt: nstr,
  lastActiveAt: nstr,
  loginCount: int,
  pushDevices: int,
  fcmTokenUpdatedAt: nstr,
  avatarUrl: nstr,
};

const adminActivityProperties = {
  id: str,
  profileId: str,
  contentId: str,
  title: { ...nstr, description: 'null when the title was deleted' },
  type: nstr,
  ageRating: nstr,
  posterUrl: nstr,
};
const listOfObjects = properties => ({ type: 'array', items: { type: 'object', properties } });

/** Users → View: the list fields plus everything stored about the viewer. */
export const adminUserDetailProperties = {
  ...adminUserProperties,
  countryCode: str,
  mobileNumber: str,
  dateOfBirth: str,
  googleLinked: bool,
  profileCompleted: bool,
  createdAt: nstr,
  signedInDevices: int,
  profiles: listOfObjects({ id: str, name: str, type: str, avatar: nstr, avatarUrl: nstr, isMain: bool, maxRating: str }),
  watchlist: listOfObjects({ ...adminActivityProperties, addedAt: nstr }),
  watchHistory: listOfObjects({
    ...adminActivityProperties,
    episode: { type: ['object', 'null'], properties: { seasonNumber: int, episodeNumber: int, title: str } },
    positionSeconds: num,
    durationSeconds: num,
    completed: bool,
    lastWatchedAt: nstr,
  }),
  payments: { type: 'array', items: { $ref: 'AdminSubscription#' } },
  devices: listOfObjects({ id: str, platform: str, appVersion: str, lastSeenAt: nstr }),
  logins: listOfObjects({
    id: str,
    event: str,
    provider: str,
    ipAddress: str,
    userAgent: str,
    loginAt: nstr,
    lastActiveAt: nstr,
  }),
  preferences: { $ref: 'Preferences#' },
};

export const adminSubscriptionProperties = {
  id: str,
  user: str,
  userName: { ...nstr, description: 'null when the account was deleted' },
  userEmail: str,
  userMobile: str,
  userAvatarUrl: nstr,
  accountId: str,
  plan: str,
  planName: str,
  cycle: str,
  state: { type: 'string', enum: ['Pending', 'Active', 'Canceled', 'Expired', 'Failed'] },
  amount: num,
  taxAmount: num,
  totalAmount: num,
  currency: str,
  paymentMethod: str,
  paymentGateway: str,
  upiId: str,
  orderId: nstr,
  paymentId: nstr,
  invoiceNumber: nstr,
  granted: { type: 'boolean', description: 'Given by an admin, without a payment' },
  paidAt: nstr,
  cancelledAt: nstr,
  createdAt: nstr,
  updatedAt: nstr,
  subscribedAt: str,
  expiresAt: str,
  endsAt: nstr,
};

const publishState = { type: 'string', enum: ['Draft', 'Published'] };
const timestamps = { createdAt: nstr, updatedAt: nstr };

const companyProperties = { name: str, legalName: str, email: str, phone: str, website: str, address: str, summary: str };

/** Company Info and Legal Policies pages; `kind: terms` is Terms & Conditions with its sections. */
const adminPageProperties = {
  id: str,
  kind: { type: 'string', enum: ['page', 'terms'] },
  slug: str,
  name: str,
  group: { type: 'string', enum: ['info', 'legal'] },
  body: str,
  state: publishState,
  order: int,
  intro: str,
  items: listOfObjects({ title: str, text: str }),
  footer: str,
  contactEmail: str,
  version: str,
  effectiveDate: str,
  ...timestamps,
};

const adminFaqProperties = { id: str, name: str, answer: str, type: str, order: int, state: publishState, ...timestamps };

export const adminTicketProperties = {
  id: str,
  name: str,
  email: str,
  type: str,
  message: str,
  reply: str,
  repliedAt: nstr,
  state: { type: 'string', enum: ['Open', 'In progress', 'Resolved'] },
  viewer: {
    type: ['object', 'null'],
    description: 'The account with this email, if there is one',
    properties: { id: str, name: str, mobile: str, avatarUrl: nstr },
  },
  ...timestamps,
};

const adminAdUnitProperties = {
  id: str,
  name: str,
  platform: str,
  format: str,
  placement: str,
  unitId: str,
  state: { type: 'string', enum: ['Active', 'Inactive'] },
  ...timestamps,
};

const adminActivityEntryProperties = {
  id: str,
  at: str,
  type: str,
  title: str,
  message: str,
  read: bool,
  userId: nstr,
  accountName: str,
  email: str,
  mobile: str,
  avatarUrl: nstr,
  plan: str,
  amount: num,
  paymentMethod: str,
  expiresAt: nstr,
  reference: str,
};

/** Registers the shared schemas once on the root instance (so Swagger lists them as components). */
export function addCatalogSchemas(fastify) {
  fastify.addSchema({ $id: 'ContentCard', type: 'object', properties: cardProperties });
  fastify.addSchema({ $id: 'Episode', type: 'object', properties: episodeProperties });
  fastify.addSchema({ $id: 'Plan', type: 'object', properties: planProperties });
  fastify.addSchema({ $id: 'Subscription', type: 'object', properties: subscriptionProperties });
  fastify.addSchema(preferencesSchema);
  fastify.addSchema({ $id: 'AdminTitle', type: 'object', properties: adminTitleProperties });
  fastify.addSchema({ $id: 'AdminCategory', type: 'object', properties: adminCategoryProperties });
  fastify.addSchema({ $id: 'AdminPlan', type: 'object', properties: adminPlanProperties });
  fastify.addSchema({ $id: 'AdminNotification', type: 'object', properties: adminNotificationProperties });
  fastify.addSchema({ $id: 'AdminViewer', type: 'object', properties: adminUserProperties });
  fastify.addSchema({ $id: 'AdminSubscription', type: 'object', properties: adminSubscriptionProperties });
  fastify.addSchema({ $id: 'AdminViewerDetail', type: 'object', properties: adminUserDetailProperties });
  fastify.addSchema({ $id: 'Company', type: 'object', properties: companyProperties });
  fastify.addSchema({ $id: 'AdminPage', type: 'object', properties: adminPageProperties });
  fastify.addSchema({ $id: 'AdminFaq', type: 'object', properties: adminFaqProperties });
  fastify.addSchema({ $id: 'AdminTicket', type: 'object', properties: adminTicketProperties });
  fastify.addSchema({ $id: 'AdminAdUnit', type: 'object', properties: adminAdUnitProperties });
  fastify.addSchema({ $id: 'AdminActivity', type: 'object', properties: adminActivityEntryProperties });
}
