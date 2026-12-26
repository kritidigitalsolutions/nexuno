# Nexuno Backend API

Node.js + Fastify + MongoDB (Mongoose) backend providing **admin and app-user authentication** and app APIs for **Terms & Conditions**, **FAQs**, and **Help & Support**.

> Postman collection and API documentation live in [`../doc/auth.json`](../doc/auth.json) and [`../doc/README.md`](../doc/README.md).

## Quick Start

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Default base URL: `http://localhost:8080/api`

## Production

api.nexuno.io runs in Docker with the settings in `.env.production`, a copy of [`.env.production.example`](.env.production.example) that exists only on the server. See the [deployment guide](../doc/DEPLOYMENT.md).

## API docs (Swagger)

Live API docs are served by the backend itself, generated from the route schemas, so they always match the running code:

- Swagger UI: `http://localhost:8080/api/docs` — try any API with **Try it out**; use **Authorize** to paste `userToken` or `adminToken` (the refresh token is a cookie)
- OpenAPI JSON: `http://localhost:8080/api/docs/json` — in Postman use **Import → Link** with this URL to get an always-current collection

Set `API_DOCS=false` in `.env` to hide the docs. When adding or changing an API, give the route a `schema` with `tags`, `summary`, `body` and `response` so it shows up correctly.

To manually seed default Terms & Conditions and FAQs:

```bash
npm run seed
```

## Endpoints

- `GET /api/health` — Service & MongoDB status
- `GET /api/app/terms-and-conditions` — Published Terms & Conditions (intro, 8 items, contactEmail, footer, body)
- `GET /api/app/faqs` — Published FAQs (supports `?category=` and `?search=`)
- `GET /api/app/help-support` — Help & Support banner, support email (the company profile's), issue types, and FAQs
- `GET /api/app/company` — Company profile from Studio → Company Info (no token)
- `GET /api/app/pages[?group=info|legal]`, `GET /api/app/pages/:slug` — Published text pages from Studio → Company Info and Legal Policies; `terms` is always the Terms & Conditions (no token)
- `GET /api/app/ads[?platform=android|ios]` — Google AdMob units that are on, from Studio → Google AdMob (no token)
- `POST /api/app/help-support` — Submit a Contact Support ticket (`subject`, `email`, `type`, `message`)

### Admin auth (Studio Panel)

- `POST /api/admin/auth/login` — Email + password sign-in; returns a Bearer token and sets an HttpOnly `bhiyu_admin_session` cookie
- `GET /api/admin/auth/me` — Signed-in admin
- `POST /api/admin/auth/logout` — End the session and clear the cookie
- `PUT /api/admin/auth/credentials` — Change the admin's `name`, `email` or password (`currentPassword` required; a new password signs out the other sessions)

The first admin is created on start from `ADMIN_EMAIL` / `ADMIN_PASSWORD` when no admin exists. Outside production it falls back to `admin@gmail.com` / `123456`; change that password in the Studio Panel (Profile) after the first sign-in. The Studio Panel has no other sign-in.

### App user auth

Sign Up: `send-otp` → `verify-otp` → `register` → `profile-setup`
Login: `send-otp` → `verify-otp` → `login`

App users have no passwords. What this changes in the app: [`../doc/APP_LOGIN_AND_PROFILES.md`](../doc/APP_LOGIN_AND_PROFILES.md).

- `POST /api/app/auth/send-otp` — `purpose` (`signup` | `login`), `countryCode` + `mobile` or `email`, `fullName` for signup. Call again to resend (after 30 s). A code takes 5 tries; 10 wrong tries in an hour stop new codes (`429 OTP_TOO_MANY_ATTEMPTS`)
- `POST /api/app/auth/verify-otp` — same mobile/email, `otp` (`purpose` optional: the newest code sent to that mobile/email is checked, as in the reference backend) → `verificationToken` (valid 10 minutes), `purpose` and `isNewUser` (`true` → register, `false` → login). Verifying the same code again gives a new token. `+91 98765-43210`, `919876543210` and `09876543210` all mean `9876543210`
- `POST /api/app/auth/register` — `verificationToken` → account + `token`. Register, login and google also take optional `fcmToken`, `platform`, `deviceId` to save the device for push (as the reference backend's verify-otp / google-login)
- `POST /api/app/auth/login` — `verificationToken` → `token`
- `GET /api/app/banners` — home carousel: Published banners `{ id, title, headline, imageUrl, action }`; `action.type` `content` → open GET /api/app/contents/{contentId}, `url` → open the link (token optional: with it the list is for the active profile, without it for Adult)
- `GET /api/app/avatars` — avatar picker: Published avatars from the Studio Panel `{ id, name, category, imageUrl }` (no token)
- `POST /api/app/auth/profile-setup` — `avatar` (an avatar `id`), `fullName`, `profileType` (`Kids` | `Teen` | `Adult`) for the main profile (Bearer)
- `GET|POST /api/app/profiles`, `PUT|DELETE /api/app/profiles/:id`, `POST /api/app/profiles/:id/select` — see Profiles below (Bearer)
- `GET /api/app/profile` — Account ID, account details and profile (Bearer)
- `PUT /api/app/profile` — Edit Profile, also used for Update Information: `fullName`, `profileName`, `avatar`, `email`, `countryCode`, `mobile`, `country`, `dateOfBirth`; send only what changed (Bearer)
- `POST /api/app/auth/google` — Continue with Google (sign in and sign up): `idToken` = Firebase ID token after Google sign-in → `token` (refresh token in the cookie), `isNewUser`. Needs the Firebase service account (see `.env.example`); otherwise `503 GOOGLE_SIGN_IN_NOT_CONFIGURED`
- `POST /api/app/auth/refresh-token` — no body, no Authorization header: the HttpOnly `bhiyu_refresh_token` cookie is sent → new access token in `token` (7 days) and a new refresh cookie (30 days); the old refresh token stops working. (`Authorization: Bearer <refresh token>` still works for clients without a cookie store.)
- `POST /api/app/auth/logout` — `Authorization: Bearer <token>` (or just the refresh cookie); clears the refresh cookie; optional body `{ fcmToken }` stops pushes to this device

Register, login and google return the access token in `token` only. The refresh token is never in a response body: it is set as the HttpOnly cookie `bhiyu_refresh_token` (30 days, `Path=/api/app/auth`, `Secure` in production). When a signed-in call returns `401 TOKEN_EXPIRED`, call `refresh-token` (the cookie goes with it) and retry with the new `token`. Flutter: use `dio_cookie_manager` with a `PersistCookieJar` so the cookie survives app restarts.

Email OTPs are sent by SMTP when `EMAIL_USER` / `EMAIL_PASS` are set (Gmail with an App Password by default; the server logs "Email OTP: SMTP ready" on start). Mobile OTPs are sent by SMSGatewayHub when the `SMS_GH_*` settings are complete (see `.env.example`; the server logs "Mobile OTP: SMSGatewayHub ready" with the SMS balance on start, or what is missing). They go to Indian (+91) numbers only, because the DLT template and route are Indian; other numbers answer `503 OTP_DELIVERY_NOT_CONFIGURED`. The log line of each SMS has the JobId to find its delivery report in the gateway's panel: "accepted" does not mean delivered, a text that differs from the DLT template is blocked later. Outside production, OTPs are printed in the server log and returned as `devOtp`. In production no OTP is exposed, and `send-otp` returns `503 OTP_DELIVERY_NOT_CONFIGURED` for a channel (mobile or email) without its settings.

### How auth works

- Access tokens are **JWTs** (HS256, `{ id, role }` with `role` `USER` or `ADMIN`) signed with `JWT_SECRET`, as in the reference backend. Their hash is also stored with the session, so logout and suspending a user end them before they expire.
- Refresh tokens stay opaque and rotate on every use (only their hash is stored).
- Admin passwords are hashed with **bcrypt** (12 rounds). Admins with the older scrypt hashes still sign in and move to bcrypt on their next login.
- Every sign-in writes a `user_login_logs` row and bumps `loginCount`; signed-in calls update `lastActiveAt` at most every 2 minutes.
- Set `JWT_SECRET` (32+ characters), also in development: without it a random secret is used on every start. An access token signed with an earlier secret answers `401 TOKEN_EXPIRED` (not a sign-out), so the app refreshes it with the refresh token.
- Access tokens last 7 days (`USER_ACCESS_TOKEN_HOURS`, as the reference backend's `JWT_EXPIRE=7d`), refresh tokens 30 days.

### Profiles

Up to 5 profiles per account (`MAX_PROFILES`), each `Kids`, `Teen` or `Adult`. The highest age rating of each type is `PROFILE_MAX_RATING` in `src/services/profileFields.js`, the one place to change it.

- The main profile is the account itself (`profileName`, `avatar`, `profileType`) and has the account's id. The others are in `app_users.profiles`. `watchlists.user` and `watch_progress.user` hold the profile id, so rows from before profiles existed belong to the main profile and no migration is needed.
- The selected profile is on the session (`auth_sessions.profileId`). `viewerOf(request)` gives routes the account, the profile and its ratings; the catalog, library, banner and notification services filter by it. A new API that returns titles must do the same.
- Titles without an age rating are never shown to Kids and Teen.
- If the selected profile was deleted, the catalog answers `403 PROFILE_REQUIRED`; it never falls back to an adult profile.
- The parental PIN keeps Kids and Teen profiles out of the Adult ones. With the Kids Profile Lock working (Parental Controls and the lock on, and a PIN), a Kids or Teen session sends it in `X-Parental-Pin` to select, create or change an Adult profile, to change Parental Controls, or to make the main profile Adult in `profile-setup`. Without the lock, creating or changing an Adult profile from there is `403 ADULT_PROFILE_FORBIDDEN`. A session whose profile was deleted counts as a child's. The rules are in `src/services/profileService.js`.
- Forgot PIN (`POST /api/app/preferences/parental/forgot-pin`, then `reset-pin`) sends a code to the account's own mobile number or email. It is an `otp_requests` row with purpose `parental_pin`, with the limits of the sign-in codes, and cannot be used to sign in. So that a child cannot redirect it, a Kids or Teen session with the lock on needs the PIN to change the email or mobile number. SMS uses the same DLT template as the login code.
- The PIN is a bcrypt hash in `app_users.parentalPinHash`. 5 wrong tries lock it for 15 minutes for the account; a try is counted before the PIN is compared, so parallel requests get no extra ones. PINs saved before 25 December 2026 (`preferences.parental.pinHash`) are not used. `requirePinForMature` is always `false`, for app builds that still read it.
- Banners have an `audience` of profile types. One made before that field goes to every type when it opens a title, otherwise only to Adult (`audienceOf` in `src/services/bannerService.js`). The age rating of the linked title always applies as well.
- Pushes go to every device of the account, whichever profile is selected.

### App catalog & My Space (Bearer user token, MongoDB required)

- Cards in `GET /api/app/content` and `GET /api/app/contents/:id` carry `video` `{ url, format }` for films the user may play now (free, or an active plan, and allowed by parental controls); `null` otherwise and for series (use `/play`)
- `GET /api/app/content` (home screen; `?category=<slug>` for a tab; `?page=&limit=` pages the `sections` rows, default 10), `GET /api/app/categories`
- `GET /api/app/contents` (See All: `type`, `category`, `genre`, `language`, `sort`, `page`, `limit`), `GET /api/app/contents/:id` (id or slug), `GET /api/app/contents/:id/episodes?season=`, `GET /api/app/contents/:id/similar`, `GET /api/app/search?q=`
- `GET /api/app/contents/:id/play?episodeId=` — stream URL; `403 SUBSCRIPTION_REQUIRED` without a plan, `403 CONTENT_RESTRICTED` above the rating allowed in Parental Controls
- `GET /api/app/contents/:id/download` — needs a plan with downloads
- `GET|POST|DELETE /api/app/watchlist[/:contentId]` — My List
- `GET /api/app/watch-history`, `PUT /api/app/watch-history/:contentId` (player position), `DELETE /api/app/watch-history[/:contentId]`
- `GET /api/app/plans`, `GET /api/app/plans/:planId/quote`, `GET /api/app/subscription`, `POST /api/app/subscription/checkout`, `POST /api/app/subscription/verify`, `GET /api/app/billing`
- `GET /api/app/notifications?type=`, `POST /api/app/notifications/:id/read`, `POST /api/app/notifications/read-all`
- `DELETE /api/app/notifications/:id` (delete one), `DELETE /api/app/notifications?type=` (clear all, or one chip) — hidden for this user only; other users and later notifications are not affected
- `GET /api/app/preferences`, `PUT /api/app/preferences/{playback|notifications|language|parental|theme}`
- `DELETE /api/app/account` — removes the account, its profiles, My List, watch history, sessions and push devices, and cancels an active plan (no refund). Payment records and the sign-in log stay

### Push notifications (Firebase Cloud Messaging, MongoDB required)

The FCM token is created **in the app** by the Firebase Messaging SDK (`FirebaseMessaging.instance.getToken()`, and again on `onTokenRefresh`); the server cannot generate it. The app registers it here, and the server sends pushes with the Firebase service account (the same one as Continue with Google, `backend/keys/` or `FIREBASE_SERVICE_ACCOUNT_*`).

- `POST /api/app/device-token` `{ fcmToken, platform: android|ios|web, deviceId, appVersion }` — after login, sign up, app start and every token refresh. Up to 10 devices per account; a token signed in on another account moves to it. `PUT` does the same for older builds (empty `fcmToken` removes).
- `POST|PATCH /api/app/fcm-token` — the same, with the reference backend's body names: the token as `fcmToken`, `fcm_token` or `token`. Answers `FCM token connected to user successfully` with `userId`, `hasFcmToken`.
- `DELETE /api/app/device-token` `{ fcmToken }` — before logout. Delete Account removes all devices.
- `GET /api/app/devices` — the account's registered devices (tokens are never returned).
- Publishing a notification in the Studio Panel (create or edit with `state: Published`) sends it once as a push to its audience (All users / Subscribers with an active plan), only to users whose notification settings allow its type (`all` off → none; New Releases → `newReleases`, Episodes → `newEpisodes`, Continue Watching → `continueWatching`, Subscriptions → `billing`, Offers → `offers`). Message `data`: `notificationId`, `type`, `contentId`, `click_action`. The outcome is in the notification's `push` (`sent`, `no_recipients`, `not_configured`, `failed`). Tokens FCM reports as unregistered are deleted.
- Admin: `GET /api/admin/push/status`, `POST /api/admin/push/test` `{ userId | fcmToken, title, body, data }`, `POST /api/admin/notifications/:id/push` (send again).
- Without a service account, devices are still saved; pushes are skipped and the admin push APIs answer `503 PUSH_NOT_CONFIGURED`. `FCM_ANDROID_CHANNEL_ID` (optional) sets the Android notification channel the app creates.

### Studio Panel catalog & membership (admin token, MongoDB required)

Bodies use the Studio Panel's field names (`frontend/src/features/catalog/catalogModel.js`, `managementRepository.js`).

- `GET|POST /api/admin/titles`, `GET|PATCH|DELETE /api/admin/titles/:id` — with episodes and subtitles; `If-Match: <etag>` refuses stale saves (`412`)
- App priority: `PATCH /api/admin/titles/:id` `{ "priority": 1 }` — 1 is shown first in the app (Trending, category rows, browse, search); `null` removes it. Studio Panel: Content Library → Priority column, or Distribution in the editor
- `GET|POST /api/admin/categories`, `PATCH|DELETE /api/admin/categories/:id`, `PUT /api/admin/categories/order`
- `GET|POST /api/admin/plans`, `PATCH|DELETE /api/admin/plans/:id` — with `activeSubscribers` and `totalSubscribers`. `state: Archived` stops selling a plan; a plan with active subscribers cannot be deleted
- `GET|POST /api/admin/notifications`, `PATCH|DELETE /api/admin/notifications/:id` — publishing sends a push (see Push notifications)
- `GET /api/admin/users`, `GET /api/admin/users/:id` — the second one returns everything stored about the viewer: profiles, My List and watch history of every profile, plans and payments, sessions, push devices, sign-in log and app settings
- `PATCH /api/admin/users/:id` — any of `name`, `email`, `countryCode`, `mobile`, `country`, `dateOfBirth`, `language`, `profiles` (`[{ id, name?, type? }]`), `state` (`Suspended` blocks and signs out). Contact details follow the same rules as Edit Profile in the app; a new mobile or email is what the user signs in with from then on
- `DELETE /api/admin/users/:id` — permanent, same as Delete Account in the app
- `GET|POST /api/admin/subscriptions` (POST gives a viewer a plan without payment), `PATCH /api/admin/subscriptions/:id` — `expiresAt` (last day), `state: Canceled`, or `state: Active` with `expiresAt` to start it again; `DELETE` removes the record of a plan that is not active
- `GET|PUT /api/admin/company` — company profile
- `GET|POST /api/admin/pages`, `PATCH|DELETE /api/admin/pages/:id` — text pages (`name`, `group`, `body`, `state`, `order`). `terms` is always listed, has `items` (sections) instead of one text, and cannot be deleted
- `GET|POST /api/admin/faqs`, `PATCH|DELETE /api/admin/faqs/:id`
- `GET|POST /api/admin/support-tickets`, `PATCH|DELETE /api/admin/support-tickets/:id` — `reply` keeps the answer with the request; `sendReply: true` also emails it (needs `EMAIL_USER` / `EMAIL_PASS`)
- `GET|PUT /api/admin/settings` — what new viewers start with in the app (playback, notifications, language, parental controls, theme). A viewer's own choices win
- `GET|POST /api/admin/ad-units`, `PATCH|DELETE /api/admin/ad-units/:id` — Google AdMob units; `state: Active` needs the `unitId`
- `GET /api/admin/activity?limit=`, `POST /api/admin/activity/read` `{ ids? }`, `DELETE /api/admin/activity[/:id]` — sign-ups, sign-ins, plans, payments and support requests of the last 90 days, read from the stored records. Reading or removing an entry only changes this admin's list
- `GET /api/admin/analytics?range=day|week|month|year|all` — active subscribers, watch hours, sign-ups and Razorpay revenue in Indian time. Watch hours are counted from `PUT /api/app/watch-history/:contentId` into `watch_time` since 26 December 2026; earlier viewing is not in them
- `POST /api/admin/uploads?type=image|video|subtitle&name=<file>` — local upload for title media: raw file body (Postman Body → binary) with its Content-Type; image 20 MB, video 2 GB (MP4/WebM), subtitle 2 MB (WebVTT). Returns `{ kind: 'url', url, format, … }` for the title's assets. Files in `backend/uploads/content`, served with Range support at `/api/media/uploads/<folder>/<file>`; `DELETE /api/admin/uploads/<folder>/<file>`
- `GET|POST /api/admin/banners`, `GET|PATCH|DELETE /api/admin/banners/:id` — Banners page: `name`, `headline`, `status` (Draft | Published), `audience` (any of Kids, Teen, Adult), `priority` (1 = first), artwork as `image` (base64, up to 10 MB) or `imageUrl`, tap action `linkType` (`none` | `content` + `contentId` | `url` + `linkUrl`). Files in `backend/uploads/banners`, served at `/api/media/banners/:id`
- `GET|POST /api/admin/avatars`, `GET|PATCH|DELETE /api/admin/avatars/:id` — Avatars page: `name`, `category`, `status` (Draft | Published), `sortOrder`, artwork as `image` (base64, PNG/JPG/WebP/AVIF up to 5 MB) or `imageUrl` (HTTPS). Uploaded files are saved on this server in `backend/uploads/avatars` (`UPLOADS_DIR`) and served at `/api/media/avatars/:id`

With the local file store (no MongoDB) these answer `503 DATABASE_REQUIRED`. On a new database the server adds the default categories (Movies, Web Series, Originals, Comedy) and plans (Basic, Premium, Family) when those collections are empty.

### Payments

Checkout adds `TAX_PERCENT` (default 18%). With `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`, checkout creates a Razorpay order; the app opens Razorpay Checkout and sends `razorpayOrderId`, `razorpayPaymentId` and `razorpaySignature` to `/subscription/verify`, which checks the HMAC signature before activating the plan. Outside production, without Razorpay keys, `PAYMENT_DEV_MODE` lets `verify` activate the plan with just the `subscriptionId`.

## Tests

```bash
npm test
```

The catalog tests start an in-memory MongoDB (`mongodb-memory-server`); the first run downloads the MongoDB binary.
