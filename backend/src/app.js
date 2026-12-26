import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { AppError, ServiceUnavailableError } from './errors/AppError.js';
import { createAppSupportService } from './services/appSupportService.js';
import { createHealthRoutes } from './routes/healthRoutes.js';
import { createAppSupportRoutes } from './routes/appSupportRoutes.js';
import { createAuthServices } from './auth/index.js';
import { createAuthGuards } from './auth/httpAuth.js';
import { createAdminAuthRoutes } from './routes/adminAuthRoutes.js';
import { createUserAuthRoutes } from './routes/userAuthRoutes.js';
import { errorSchema, registerApiDocs } from './docs/apiDocs.js';
import { addCatalogSchemas } from './docs/catalogSchemas.js';
import { createAppCatalogRoutes } from './routes/appCatalogRoutes.js';
import { createAppAccountRoutes } from './routes/appAccountRoutes.js';
import { createAdminCatalogRoutes } from './routes/adminCatalogRoutes.js';
import { createSubscriptionService } from './services/subscriptionService.js';
import { createPreferencesService } from './services/preferencesService.js';
import { createProfileService } from './services/profileService.js';
import { createProfileRoutes } from './routes/profileRoutes.js';
import { createCatalogService } from './services/catalogService.js';
import { createLibraryService } from './services/libraryService.js';
import { createNotificationService } from './services/notificationService.js';
import { createAdminCatalogService } from './services/adminCatalogService.js';
import { createAccountService } from './services/accountService.js';
import { createAdminManagementService } from './services/adminManagementService.js';
import { createAvatarService } from './services/avatarService.js';
import { createAvatarRoutes } from './routes/avatarRoutes.js';
import { createBannerService } from './services/bannerService.js';
import { createBannerRoutes } from './routes/bannerRoutes.js';
import { createContentUploadService } from './services/contentUploadService.js';
import { createContentUploadRoutes } from './routes/contentUploadRoutes.js';
import { createLocalFileStorage } from './storage/fileStorage.js';
import { createFirebaseMessaging, createPushService } from './services/pushService.js';
import { createPushRoutes } from './routes/pushRoutes.js';
import { createSmtpEmailSender } from './auth/providers.js';
import { getDatabaseStatus } from './config/database.js';
import { MAX_PROFILES } from './models/AppUser.js';
import { DEFAULT_COMPANY } from './seeds/seedData.js';
import { createAdUnitService } from './services/adUnitService.js';
import { createAdminActivityService } from './services/adminActivityService.js';
import { createAdminSupportService } from './services/adminSupportService.js';
import { createAnalyticsService } from './services/analyticsService.js';
import { createAppInfoService } from './services/appInfoService.js';
import { createAppSettingsService } from './services/appSettingsService.js';
import { createAdminAppRoutes } from './routes/adminAppRoutes.js';
import { createAppInfoRoutes } from './routes/appInfoRoutes.js';

/**
 * Catalog, library, subscription, notification and preference services. Everything except
 * preferences reads MongoDB directly through the Mongoose models.
 */
export function createContentServices({ config = {}, authServices, fetchImpl, messaging, mailer, logger, now = () => Date.now() }) {
  const subscriptionService = createSubscriptionService({
    taxPercent: config.taxPercent ?? 18,
    currency: config.currency ?? 'INR',
    razorpay: config.razorpay ?? {},
    paymentDevMode: config.nodeEnv !== 'production' && Boolean(config.paymentDevMode ?? true),
    fetchImpl,
    now,
  });
  // Settings page: the preferences a viewer has until they change them.
  const appSettingsService = createAppSettingsService({ now });
  const preferencesService = createPreferencesService({ store: authServices.store, defaults: appSettingsService.defaults, now });
  // Uploaded files (avatars, banners): this server's disk for now (UPLOADS_DIR); swap in third-party storage later.
  const uploads = config.uploadsDir ? createLocalFileStorage({ rootDir: config.uploadsDir }) : null;
  // Push notifications through Firebase Cloud Messaging, with the Firebase service account.
  const pushService = createPushService({
    messaging: messaging !== undefined ? messaging : config.firebaseServiceAccount ? createFirebaseMessaging(config.firebaseServiceAccount) : null,
    androidChannelId: config.fcmAndroidChannelId,
    defaults: appSettingsService.defaults,
    logger,
    now,
  });
  const avatarService = createAvatarService({ storage: uploads });
  const libraryService = createLibraryService({ now });
  const profileService = createProfileService({
    store: authServices.store,
    sessions: authServices.sessions,
    preferences: preferencesService,
    avatars: avatarService,
    // Fewer than the app's maximum when the user's plan says so.
    profileLimit: async userId => {
      const active = getDatabaseStatus() === 'connected' ? await subscriptionService.getActive(userId) : null;
      return active?.plan?.maxProfiles || MAX_PROFILES;
    },
  });
  const accountService = createAccountService({ users: authServices.user, preferences: preferencesService, profileService, libraryService, pushService, now });
  const appInfoService = createAppInfoService();
  return {
    accountService,
    appInfoService,
    appSettingsService,
    adUnitService: createAdUnitService(),
    adminSupportService: createAdminSupportService({
      // Support replies go out from the account that sends the email OTP.
      mailer: mailer !== undefined ? mailer : config.email?.user && config.email?.pass ? createSmtpEmailSender(config.email) : null,
      appInfoService,
      now,
    }),
    analyticsService: createAnalyticsService({ now }),
    adminActivityService: createAdminActivityService({ now }),
    pushService,
    subscriptionService,
    preferencesService,
    profileService,
    catalogService: createCatalogService({ subscriptions: subscriptionService, preferences: preferencesService, now }),
    libraryService,
    notificationService: createNotificationService({ subscriptions: subscriptionService, push: pushService, now }),
    adminCatalogService: createAdminCatalogService({ now }),
    avatarService,
    bannerService: createBannerService({ storage: uploads, now }),
    contentUploadService: createContentUploadService({ storage: uploads }),
    adminManagementService: createAdminManagementService({
      subscriptions: subscriptionService,
      sessions: authServices.sessions,
      users: authServices.user,
      accounts: accountService,
      library: libraryService,
      settings: appSettingsService,
      now,
    }),
  };
}

/**
 * Builds and configures the Fastify application instance.
 */
export async function buildApp({
  config = {},
  appSupportService,
  authServices = createAuthServices({ config }),
  contentServices = createContentServices({ config, authServices }),
  getDbStatus,
  logger = false,
} = {}) {
  const fastify = Fastify({
    logger,
    ajv: {
      customOptions: {
        coerceTypes: true,
        removeAdditional: 'all',
        allowUnionTypes: true,
      },
    },
  });

  await fastify.register(helmet, {
    contentSecurityPolicy: false,
  });

  await fastify.register(cors, {
    origin: config.corsOrigin ?? true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'If-Match', 'X-Parental-Pin'],
    exposedHeaders: ['ETag', 'Retry-After'],
  });

  fastify.decorateRequest('auth', null);

  // Accept an empty body with `Content-Type: application/json` (refresh-token / logout send no
  // body, but many app HTTP clients still set the header). Non-empty bodies use Fastify's parser.
  const parseJson = fastify.getDefaultJsonParser('error', 'error');
  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    if (body.trim() === '') return done(null, undefined);
    return parseJson(request, body, done);
  });

  fastify.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      if (error.details?.retryAfterSeconds) reply.header('retry-after', String(error.details.retryAfterSeconds));
      return reply.status(error.statusCode).send({
        success: false,
        message: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      });
    }

    if (error.validation) {
      return reply.status(400).send({
        success: false,
        message: error.message,
        code: 'VALIDATION_ERROR',
      });
    }

    request.log.error(error);
    return reply.status(error.statusCode || 500).send({
      success: false,
      message: 'An unexpected server error occurred.',
      code: 'INTERNAL_ERROR',
    });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      success: false,
      message: `Route ${request.method} ${request.url} was not found.`,
      code: 'ROUTE_NOT_FOUND',
    });
  });

  // Shared error body referenced by route schemas, then Swagger UI at /api/docs (spec at
  // /api/docs/json), generated from the route schemas below.
  fastify.addSchema(errorSchema);
  addCatalogSchemas(fastify);
  if (config.apiDocs !== false) await registerApiDocs(fastify);

  await fastify.register(createHealthRoutes(getDbStatus), { prefix: '/api' });
  const supportService =
    appSupportService ??
    createAppSupportService({}, {
      supportEmail: async () => (getDbStatus?.() === 'connected' ? (await contentServices.appInfoService.company()).email : DEFAULT_COMPANY.email),
    });
  await fastify.register(createAppSupportRoutes(supportService), { prefix: '/api/app' });

  const guards = createAuthGuards({
    adminAuthService: authServices.admin,
    userAuthService: authServices.user,
  });
  await fastify.register(
    createAdminAuthRoutes({
      adminAuthService: authServices.admin,
      guards,
      cookieSecure: config.cookieSecure ?? config.nodeEnv === 'production',
    }),
    { prefix: '/api/admin/auth' }
  );
  // Catalog, library, plans and notifications read MongoDB; with the local file store they answer 503.
  const isDatabaseAvailable = () => (getDbStatus ? getDbStatus() === 'connected' : false);
  await fastify.register(
    createUserAuthRoutes({
      userAuthService: authServices.user,
      profileService: contentServices.profileService,
      guards,
      publicBaseUrl: config.publicBaseUrl,
      // Sign-in calls may carry the device's FCM token, as in the reference backend.
      pushService: contentServices.pushService,
      isDatabaseAvailable,
      // Refresh token cookie: Secure outside local development.
      cookieSecure: config.cookieSecure ?? config.nodeEnv === 'production',
    }),
    { prefix: '/api/app' }
  );

  const requireDatabase = async () => {
    if (!isDatabaseAvailable()) {
      throw new ServiceUnavailableError('This feature needs the MongoDB database. Set MONGODB_URI and restart.', 'DATABASE_REQUIRED');
    }
  };
  requireDatabase.isAvailable = isDatabaseAvailable;

  const routeDeps = { ...contentServices, guards, requireDatabase, userAuthService: authServices.user, publicBaseUrl: config.publicBaseUrl };
  await fastify.register(createProfileRoutes(routeDeps), { prefix: '/api/app' });
  await fastify.register(createAppCatalogRoutes(routeDeps), { prefix: '/api/app' });
  await fastify.register(createAppAccountRoutes(routeDeps), { prefix: '/api/app' });
  await fastify.register(createAdminCatalogRoutes(routeDeps), { prefix: '/api/admin' });
  await fastify.register(createAdminAppRoutes(routeDeps), { prefix: '/api/admin' });
  await fastify.register(createAppInfoRoutes(routeDeps), { prefix: '/api/app' });
  await fastify.register(createAvatarRoutes(routeDeps), { prefix: '/api' });
  await fastify.register(createBannerRoutes(routeDeps), { prefix: '/api' });
  await fastify.register(createContentUploadRoutes(routeDeps), { prefix: '/api' });
  await fastify.register(createPushRoutes(routeDeps), { prefix: '/api' });

  return fastify;
}
