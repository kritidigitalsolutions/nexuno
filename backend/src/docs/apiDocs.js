import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

export const API_DOCS_PATH = '/api/docs';

/** Shared error body used in every route's 4xx/5xx responses. */
export const errorSchema = {
  $id: 'ApiError',
  type: 'object',
  properties: {
    success: { type: 'boolean', examples: [false] },
    message: { type: 'string', examples: ['Sign in to continue.'] },
    code: { type: 'string', examples: ['USER_AUTH_REQUIRED'] },
    details: { type: 'object', additionalProperties: true },
  },
};

/** `errors(400, 401)` → response entries that reference the shared error schema. */
export function errors(...codes) {
  return Object.fromEntries(codes.map(code => [code, { $ref: 'ApiError#' }]));
}

/**
 * Registers OpenAPI generation from the route schemas and serves Swagger UI at /api/docs
 * (JSON spec at /api/docs/json). Must be registered before the routes.
 */
export async function registerApiDocs(fastify) {
  await fastify.register(swagger, {
    // Show shared schemas under their $id (e.g. ApiError) instead of def-0.
    refResolver: {
      buildLocalReference: (json, baseUri, fragment, index) => json.$id || `def-${index}`,
    },
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Nexuno API',
        version: '1.0.0',
        description: [
          'Live API reference for the Nexuno app and the Studio Panel. It is generated from the server code, so it always matches the running API.',
          '',
          '**How to try authenticated APIs**',
          '1. Sign up or log in (User Auth) — the response has `token` and `refreshToken`.',
          '2. Click **Authorize** and paste `token` into **userToken** (and `refreshToken` into **refreshToken**).',
          '3. When an API returns `401 TOKEN_EXPIRED`, call **Refresh Token** and authorize again with the new tokens.',
          '',
          'Outside production, Send OTP returns the code as `devOtp`.',
          '',
          'Every error has the same body: `{ "success": false, "message": "...", "code": "...", "details": {} }`.',
        ].join('\n'),
      },
      servers: [{ url: '/', description: 'This server' }],
      tags: [
        { name: 'User Auth', description: 'App sign up and login by OTP (no password), Continue with Google, tokens' },
        { name: 'User Profile', description: 'Set up / view / edit the account and its main profile' },
        { name: 'Profiles', description: 'Who\'s watching: Kids, Teen and Adult profiles of the account; the selected one decides which titles the app gets' },
        { name: 'Avatars', description: 'Profile avatar picker (avatars uploaded in the Studio Panel)' },
        { name: 'Banners', description: 'Home carousel banners with a tap action (open a title or a link)' },
        { name: 'App Catalog', description: 'Home, browse, title details, search, play and download' },
        { name: 'My List & History', description: 'My Watchlist, Continue Watching and Watch History' },
        { name: 'Subscription & Billing', description: 'Plans, payment and Billing & Transactions' },
        { name: 'Notifications', description: 'In-app notifications' },
        { name: 'Push Notifications', description: 'Register this device\'s Firebase Cloud Messaging token (created in the app by the Firebase Messaging SDK)' },
        { name: 'Account & Preferences', description: 'Playback, notification, language and parental settings; delete account' },
        { name: 'Admin Auth', description: 'Studio Panel admin sign-in' },
        { name: 'Admin Catalog', description: 'Studio Panel titles and categories' },
        { name: 'Admin Content Upload', description: 'Upload posters, videos and subtitles to this server (local storage), then use the returned URL in a title' },
        { name: 'Admin Membership', description: 'Studio Panel plans, notifications, viewers and subscriptions' },
        { name: 'Admin Avatars', description: 'Studio Panel Avatars page: upload and manage profile avatars' },
        { name: 'Admin Push', description: 'Firebase push: status, test push, send a notification as push again' },
        { name: 'Admin Banners', description: 'Studio Panel Banners page: upload banners, order them and set where they open' },
        { name: 'Admin App Content', description: 'Studio Panel company profile, pages, default app settings and AdMob ad units' },
        { name: 'Admin Support', description: 'Studio Panel Help & Support: FAQs and support requests' },
        { name: 'Admin Reports', description: 'Studio Panel analytics and recent activity' },
        { name: 'App Content', description: 'Terms & Conditions, pages, company details, FAQs, Help & Support, ad units' },
        { name: 'Health', description: 'Service status' },
      ],
      components: {
        securitySchemes: {
          userToken: {
            type: 'http',
            scheme: 'bearer',
            description: 'App user access token (`token` from login / sign up / refresh). Valid 7 days.',
          },
          refreshCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: 'bhiyu_refresh_token',
            description: 'App user refresh token: the HttpOnly cookie set by login / sign up / refresh. Only sent to /api/app/auth (Refresh Token, Logout). Valid 30 days.',
          },
          adminToken: {
            type: 'http',
            scheme: 'bearer',
            description: 'Studio admin token (`token` from Admin Login). The admin web app can use the session cookie instead.',
          },
        },
      },
    },
  });

  await fastify.register(swaggerUi, {
    routePrefix: API_DOCS_PATH,
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
      persistAuthorization: true,
      displayRequestDuration: true,
      tryItOutEnabled: true,
    },
  });
}
