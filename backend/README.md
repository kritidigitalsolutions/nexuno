# Bhiyu Universum Backend API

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

## API docs (Swagger)

Live API docs are served by the backend itself, generated from the route schemas, so they always match the running code:

- Swagger UI: `http://localhost:8080/api/docs` — try any API with **Try it out**; use **Authorize** to paste `userToken`, `refreshToken` or `adminToken`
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
- `GET /api/app/help-support` — Help & Support banner, support email, issue types, and FAQs
- `POST /api/app/help-support` — Submit a Contact Support ticket (`subject`, `email`, `type`, `message`)

### Admin auth (Studio Panel)

- `POST /api/admin/auth/login` — Email + password sign-in; returns a Bearer token and sets an HttpOnly `bhiyu_admin_session` cookie
- `GET /api/admin/auth/me` — Signed-in admin
- `POST /api/admin/auth/logout` — End the session and clear the cookie
- `PUT /api/admin/auth/credentials` — Change admin email/password (`currentPassword` required)

The first admin is created on start from `ADMIN_EMAIL` / `ADMIN_PASSWORD` when no admin exists. Outside production it falls back to the local demo login `admin@gmail.com` / `123456`.

### App user auth

Sign Up: `send-otp` → `verify-otp` → `register` (Create Password) → `profile-setup`
Login: `send-otp` → `verify-otp` → `login` (Enter Password), or `reset-password` (Forgot Password)

- `POST /api/app/auth/send-otp` — `purpose` (`signup` | `login`), `countryCode` + `mobile` or `email`, `fullName` for signup. Call again to resend (after 30 s)
- `POST /api/app/auth/verify-otp` — `purpose`, same mobile/email, `otp` → `verificationToken` (valid 10 minutes)
- `POST /api/app/auth/register` — `verificationToken`, `password`, `confirmPassword` → account + `token`
- `POST /api/app/auth/login` — `verificationToken`, `password` → `token`
- `POST /api/app/auth/reset-password` — login `verificationToken`, `password`, `confirmPassword` → `token`
- `GET /api/app/banners` — home carousel: Published banners `{ id, title, headline, imageUrl, action }`; `action.type` `content` → open GET /api/app/contents/{contentId}, `url` → open the link (no token)
- `GET /api/app/avatars` — avatar picker: Published avatars from the Studio Panel `{ id, name, category, imageUrl }` (no token)
- `POST /api/app/auth/profile-setup` — `avatar` (an avatar `id`), `fullName`, `profileType` (Bearer)
- `GET /api/app/profile` — Account ID, account details and profile (Bearer)
- `PUT /api/app/profile` — Edit Profile, also used for Update Information: `fullName`, `profileName`, `avatar`, `email`, `countryCode`, `mobile`, `country`, `dateOfBirth`; send only what changed (Bearer)
- `POST /api/app/auth/google` — Continue with Google (sign in and sign up): `idToken` = Firebase ID token after Google sign-in → `token`, `refreshToken`, `isNewUser`. Needs the Firebase service account (see `.env.example`); otherwise `503 GOOGLE_SIGN_IN_NOT_CONFIGURED`
- `POST /api/app/auth/refresh-token` — `Authorization: Bearer <refreshToken>`, no body → new `token` (access, 1 hour) + new `refreshToken` (30 days); the old refresh token stops working
- `POST /api/app/auth/logout` — `Authorization: Bearer <token or refreshToken>`

Register, login and reset-password return `token` + `refreshToken`. When a signed-in call returns `401 TOKEN_EXPIRED`, call `refresh-token` and retry.

Email OTPs are sent by SMTP when `EMAIL_USER` / `EMAIL_PASS` are set (Gmail with an App Password by default; the server logs "Email OTP: SMTP ready" on start). Mobile OTPs need an SMS provider; until then they are only printed in the server log outside production. Outside production, OTPs are printed in the server log and returned as `devOtp`. In production no OTP is exposed, and `send-otp` returns `503 OTP_DELIVERY_NOT_CONFIGURED` until an SMS/email sender is passed to `createAuthServices({ otpSender })`.

### How auth works

- Access tokens are **JWTs** (HS256, `{ id, role }` with `role` `USER` or `ADMIN`) signed with `JWT_SECRET`, as in the reference backend. Their hash is also stored with the session, so logout, password change, password reset and suspending a user end them before they expire.
- Refresh tokens stay opaque and rotate on every use (only their hash is stored).
- Passwords and the parental PIN are hashed with **bcrypt** (12 rounds). Accounts created with the older scrypt hashes still sign in and move to bcrypt on their next login.
- Every sign-in writes a `user_login_logs` row and bumps `loginCount`; signed-in calls update `lastActiveAt` at most every 2 minutes.
- Set `JWT_SECRET` (32+ characters) in production. Without it in development, a random secret is used and access tokens end on restart (the refresh token still works).

### App catalog & My Space (Bearer user token, MongoDB required)

- `GET /api/app/home` (`?category=<slug>` for a tab), `GET /api/app/categories`
- `GET /api/app/contents` (See All: `type`, `category`, `genre`, `language`, `sort`, `page`, `limit`), `GET /api/app/contents/:id` (id or slug), `GET /api/app/contents/:id/episodes?season=`, `GET /api/app/contents/:id/similar`, `GET /api/app/search?q=`
- `GET /api/app/contents/:id/play?episodeId=` — stream URL; `403 SUBSCRIPTION_REQUIRED` without a plan, parental PIN in the `X-Parental-Pin` header when asked
- `GET /api/app/contents/:id/download` — needs a plan with downloads
- `GET|POST|DELETE /api/app/watchlist[/:contentId]` — My List
- `GET /api/app/watch-history`, `PUT /api/app/watch-history/:contentId` (player position), `DELETE /api/app/watch-history[/:contentId]`
- `GET /api/app/plans`, `GET /api/app/plans/:planId/quote`, `GET /api/app/subscription`, `POST /api/app/subscription/checkout`, `POST /api/app/subscription/verify`, `GET /api/app/billing`
- `GET /api/app/notifications?type=`, `POST /api/app/notifications/:id/read`, `POST /api/app/notifications/read-all`
- `GET /api/app/preferences`, `PUT /api/app/preferences/{playback|notifications|language|parental|theme}`
- `POST /api/app/auth/change-password`, `DELETE /api/app/account`, `PUT /api/app/device-token`

### Studio Panel catalog & membership (admin token, MongoDB required)

Bodies use the Studio Panel's field names (`frontend/src/features/catalog/catalogModel.js`, `managementRepository.js`).

- `GET|POST /api/admin/titles`, `GET|PATCH|DELETE /api/admin/titles/:id` — with episodes and subtitles; `If-Match: <etag>` refuses stale saves (`412`)
- `GET|POST /api/admin/categories`, `PATCH|DELETE /api/admin/categories/:id`, `PUT /api/admin/categories/order`
- `GET|POST /api/admin/plans`, `PATCH /api/admin/plans/:id`
- `GET|POST /api/admin/notifications`, `PATCH|DELETE /api/admin/notifications/:id`
- `GET /api/admin/users`, `PATCH /api/admin/users/:id` (`state: Suspended` blocks and signs out)
- `GET|POST /api/admin/subscriptions` (POST gives a viewer a plan without payment)
- `POST /api/admin/uploads?type=image|video|subtitle&name=<file>` — local upload for title media: raw file body (Postman Body → binary) with its Content-Type; image 20 MB, video 2 GB (MP4/WebM), subtitle 2 MB (WebVTT). Returns `{ kind: 'url', url, format, … }` for the title's assets. Files in `backend/uploads/content`, served with Range support at `/api/media/uploads/<folder>/<file>`; `DELETE /api/admin/uploads/<folder>/<file>`
- `GET|POST /api/admin/banners`, `GET|PATCH|DELETE /api/admin/banners/:id` — Banners page: `name`, `headline`, `status` (Draft | Published), `priority` (1 = first), artwork as `image` (base64, up to 10 MB) or `imageUrl`, tap action `linkType` (`none` | `content` + `contentId` | `url` + `linkUrl`). Files in `backend/uploads/banners`, served at `/api/media/banners/:id`
- `GET|POST /api/admin/avatars`, `GET|PATCH|DELETE /api/admin/avatars/:id` — Avatars page: `name`, `category`, `status` (Draft | Published), `sortOrder`, artwork as `image` (base64, PNG/JPG/WebP/AVIF up to 5 MB) or `imageUrl` (HTTPS). Uploaded files are saved on this server in `backend/uploads/avatars` (`UPLOADS_DIR`) and served at `/api/media/avatars/:id`

With the local file store (no MongoDB) these answer `503 DATABASE_REQUIRED`. On a new database the server adds the default categories (Movies, Web Series, Originals, Comedy) and plans (Basic, Premium, Family) when those collections are empty.

### Payments

Checkout adds `TAX_PERCENT` (default 18%). With `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`, checkout creates a Razorpay order; the app opens Razorpay Checkout and sends `razorpayOrderId`, `razorpayPaymentId` and `razorpaySignature` to `/subscription/verify`, which checks the HMAC signature before activating the plan. Outside production, without Razorpay keys, `PAYMENT_DEV_MODE` lets `verify` activate the plan with just the `subscriptionId`.

## Tests

```bash
npm test
```

The catalog tests start an in-memory MongoDB (`mongodb-memory-server`); the first run downloads the MongoDB binary.
