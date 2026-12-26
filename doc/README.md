# Nexuno — App API Documentation

Simple, focused REST APIs for the Studio Panel and the mobile/web app covering **admin and user authentication**, **Terms & Conditions**, **FAQs**, and **Help & Support**.

- **Base URL (Local):** `http://localhost:8080/api`
- **Base URL (Production):** `https://api.nexuno.io/api`
- **Swagger (live docs):** `http://localhost:8080/api/docs` — always matches the running server. OpenAPI JSON: `/api/docs/json` (Postman → Import → Link)
- **App Postman Collection:** [`bhiyu-app-api.postman.json`](./bhiyu-app-api.postman.json): every app API in screen order (Sign Up → Home → Player → Settings …), with a setup folder that uploads test content to this server. Run it top to bottom.
- **Postman Collection (auth, support, avatars, banners):** [`postman.json`](./postman.json) (Import into Postman — `baseUrl` is preconfigured)

## App changes

- **[Frontend guide](./APP_FRONTEND_GUIDE.md): start here.** What to build now, which APIs to use and which not, login, profiles, PIN, errors and tests in one file. The pages below have more detail on single topics.
- [Login without a password, and profiles](./APP_LOGIN_AND_PROFILES.md): what to change in the mobile app, with every request, response and error.
- [Parental PIN rules, and banners per profile](./APP_UPDATE_BANNERS_AND_PIN.md): when the app asks for the PIN, how it is set, and every error.

## Deployment

- [Deployment guide](./DEPLOYMENT.md): the server, the first deployment, updates and backups for nexuno.io.

## Admin UI design

- [Nexuno design system](./DESIGN_SYSTEM.md): Current project guidance and shared styles.
- [Badge Design System reference](./BADGE_DESIGN_SYSTEM.md): The original badge specification used for palette and component references.


---

## Endpoints

| Screen / Feature | Method & Path | Description |
| --- | --- | --- |
| Health | `GET /api/health` | Server and MongoDB status |
| Terms & Conditions | `GET /api/app/terms-and-conditions` | Intro, numbered items (1–8), `contactEmail`, `footer`, and `body` |
| FAQ | `GET /api/app/faqs` | Published FAQs list (`?category=` and `?search=` optional) |
| Help & Support | `GET /api/app/help-support` | Complete screen payload: banner text, `supportEmail`, `issueTypes`, and `faqs` |
| Contact Support | `POST /api/app/help-support` | Submit a support request (`subject`, `email`, `type`, `message`) |
| Studio sign in | `POST /api/admin/auth/login` | Admin email + password → Bearer token + HttpOnly cookie |
| Studio session | `GET /api/admin/auth/me` | Signed-in admin |
| Studio sign out | `POST /api/admin/auth/logout` | End the admin session |
| Profile → Admin sign-in | `PUT /api/admin/auth/credentials` | Change admin email/password |
| Login / Sign Up → Send OTP | `POST /api/app/auth/send-otp` | 6-digit code by mobile or email (call again to resend) |
| Verify & Continue | `POST /api/app/auth/verify-otp` | Check the code → `verificationToken` |
| Sign Up, after Verify OTP | `POST /api/app/auth/register` | `verificationToken` → creates the account → Bearer token (no password) |
| Login, after Verify OTP | `POST /api/app/auth/login` | `verificationToken` → Bearer token (no password) |
| Who's watching? | `GET` / `POST /api/app/profiles`, `PUT` / `DELETE /api/app/profiles/:id`, `POST /api/app/profiles/:id/select` | Up to 5 profiles: `Kids` (up to U/A 7+), `Teen` (up to U/A 16+), `Adult` (everything). The selected one decides what every catalog API returns |
| Avatar picker | `GET /api/app/avatars` | Avatars uploaded in the Studio Panel (Published), `?category=` optional; no token |
| Set up your profile | `POST /api/app/auth/profile-setup` | Avatar, name, profile type |
| Account details / Profile | `GET /api/app/profile` | Account ID, details and profile |
| Edit Profile / Update Information | `PUT /api/app/profile` | One API: name, profile name, picture, email, mobile, country, date of birth |
| Continue with Google | `POST /api/app/auth/google` | Sign in / sign up with the Firebase ID token → Bearer token (`isNewUser`) |
| Refresh Token | `POST /api/app/auth/refresh-token` | New access token + new refresh token |
| Sign out | `POST /api/app/auth/logout` | End the app session (Bearer access or refresh token) |
| Home content (For You / category tabs) | `GET /api/app/content` | Categories, Continue Watching, Trending Now, category rows (`?category=movies`), rows paged with `?page=1&limit=10` (`pagination.hasMore`); the banner carousel is `GET /api/app/banners` |
| See All / Movies / Popular | `GET /api/app/contents` | Filter by `type`, `category`, `genre`, `language`; `sort` popular / latest / title |
| Title details | `GET /api/app/contents/:id` | Info, cast, trailer, main `video`, seasons, My List state, progress, `locked`. `video` (also on `GET /api/app/content` cards) is the film's URL when the user may play it now (free or active plan, parental OK); otherwise `null` — series use Play |
| Episodes tab | `GET /api/app/contents/:id/episodes` | `?season=1` |
| More Like This | `GET /api/app/contents/:id/similar` | Same category or genre |
| Search | `GET /api/app/search` | `?q=`; empty → Suggested for you |
| Play Now | `GET /api/app/contents/:id/play` | Stream URL, subtitles, resume position, next episode (plan + parental checks) |
| Download | `GET /api/app/contents/:id/download` | File URL when the plan includes downloads |
| My Watchlist / + My List | `GET /api/app/watchlist`, `POST` / `DELETE /api/app/watchlist/:contentId` | |
| Player position | `PUT /api/app/watch-history/:contentId` | Feeds Continue Watching and Watch History |
| Watch History / Clear History | `GET` / `DELETE /api/app/watch-history` | Remove one: `DELETE /api/app/watch-history/:contentId` |
| Subscription & Plans | `GET /api/app/plans`, `GET /api/app/subscription` | Plans and the current plan card |
| Billing details | `GET /api/app/plans/:planId/quote` | Amount, taxes, total payable |
| Continue to Payment | `POST /api/app/subscription/checkout` → `POST /api/app/subscription/verify` | Razorpay order, then signature check activates the plan |
| Billing & Transactions | `GET /api/app/billing` | Total paid and history |
| Notifications / Mark all Read | `GET /api/app/notifications`, `POST /api/app/notifications/read-all` | `?type=` chips; one: `POST /api/app/notifications/:id/read`. Delete (only for this user): `DELETE /api/app/notifications/:id`; clear all: `DELETE /api/app/notifications` (optional `?type=`) |
| Playback / Notification / Language / Parental settings | `GET /api/app/preferences`, `PUT /api/app/preferences/{playback,notifications,language,parental,theme}` | Parental Controls saves `enabled`, `allowedRating`, `kidsProfileLock` and a 4-digit `pin` ([rules](./APP_UPDATE_BANNERS_AND_PIN.md)). `allowedRating`: `U`, `U/A 7+`, `U/A 13+`, `U/A 16+`, `A`; the labels `All Ages` / `All` / `Kids` are saved as `U` and `A - Adults` as `A` (the response has the saved rating) |
| Forgot Parental PIN | `POST /api/app/preferences/parental/forgot-pin` → `POST /api/app/preferences/parental/reset-pin` | A code to the account's mobile number or email, then the code with the new PIN |
| Delete Account | `DELETE /api/app/account` | Permanent. Removes the profiles, My List and watch history, signs out every device and cancels an active plan (no refund); say so in the confirmation |
| Push notifications (FCM token) | `POST /api/app/device-token`, `DELETE /api/app/device-token` | The app gets the token from `FirebaseMessaging.instance.getToken()` and registers it after login and on every refresh; remove it before logout |
| Studio push | `GET /api/admin/push/status`, `POST /api/admin/push/test`, `POST /api/admin/notifications/:id/push` | Publishing a notification also sends it as a push |
| Home carousel banners | `GET /api/app/banners` | Banners from the Studio Panel (Published, in order) for the active profile (Kids, Teen or Adult), with a tap `action`; send the token |
| Studio Banners page | `GET` / `POST /api/admin/banners`, `PATCH` / `DELETE /api/admin/banners/:id` | Upload (base64) or link artwork; who sees it (`audience`); priority; tap opens a title or a web link |
| Content upload (local) | `POST /api/admin/uploads?type=image\|video\|subtitle` | Raw file body → stored in `backend/uploads/content` → asset URL for titles |
| Studio Avatars page | `GET` / `POST /api/admin/avatars`, `PATCH` / `DELETE /api/admin/avatars/:id` | Upload (base64) or link avatar artwork; Draft / Published |
| Studio titles / categories / plans / notifications / viewers / subscriptions | `/api/admin/...` | See Swagger tags Admin Catalog and Admin Membership |
| Content priority (app order) | `PATCH /api/admin/titles/:id` `{ "priority": 1 }` | 1 is shown first in Trending, category rows, browse and search; `null` removes it; titles without a priority follow |

Full request and response bodies for every API are in Swagger at `/api/docs`.

---

## Payload Shapes

### 1. Terms & Conditions (`GET /api/app/terms-and-conditions`)
```json
{
  "success": true,
  "data": {
    "title": "Terms & Conditions",
    "intro": "By accessing or using Nexuno, you agree to the following terms:",
    "items": [
      {
        "order": 1,
        "title": "Account",
        "text": "Provide accurate information and keep your login credentials secure."
      }
    ],
    "contactEmail": "support@bhiyuuniversum.com",
    "footer": "By continuing to use Nexuno, you acknowledge and accept these Terms & Conditions.",
    "body": "By accessing or using Nexuno, you agree to the following terms:\n\n...",
    "version": "1.0",
    "effectiveDate": "2026-12-01",
    "updatedAt": "2026-12-07T06:00:00.000Z"
  }
}
```

### 2. FAQs (`GET /api/app/faqs`)
Optional query params:
- `category`: `Subscription & Payments` | `Playback Problem` | `Account & Login` | `Other`
- `search`: keyword string

```json
{
  "success": true,
  "data": [
    {
      "id": "675401a1b2c3d4e5f6000001",
      "order": 1,
      "question": "How do I change my subscription?",
      "answer": "Go to My Space > Subscription and choose the plan you want. Your new plan starts from the next billing cycle.",
      "category": "Subscription & Payments",
      "updatedAt": "2026-12-07T06:00:00.000Z"
    }
  ],
  "total": 6
}
```

### 3. Help & Support (`GET /api/app/help-support`)
```json
{
  "success": true,
  "data": {
    "heading": "How can we help you?",
    "subtitle": "Find answers to common questions or contact our support team",
    "actionLabel": "Contact Support",
    "supportEmail": "support@bhiyuuniversum.com",
    "issueTypes": [
      "Subscription & Payments",
      "Playback Problem",
      "Account & Login",
      "Other"
    ],
    "faqs": [ ... ]
  }
}
```

### 4. Contact Support (`POST /api/app/help-support`)
Request body:
```json
{
  "subject": "Playback stops midway",
  "email": "user@example.com",
  "type": "Playback Problem",
  "message": "Video buffering every few minutes on mobile app."
}
```

Response (`201 Created`):
```json
{
  "success": true,
  "message": "Your support request has been submitted.",
  "data": {
    "id": "675402b1b2c3d4e5f6000010",
    "subject": "Playback stops midway",
    "email": "user@example.com",
    "type": "Playback Problem",
    "message": "Video buffering every few minutes on mobile app.",
    "state": "Open",
    "createdAt": "2026-12-07T06:20:00.000Z"
  }
}
```

---

## Authentication

Errors use the same shape everywhere: `{ "success": false, "message": "...", "code": "...", "details": { ... } }`. `429` responses also send a `Retry-After` header.

### Admin (Studio Panel)

`POST /api/admin/auth/login`
```json
{ "email": "admin@gmail.com", "password": "123456" }
```
Response `200` (also sets `bhiyu_admin_session` HttpOnly cookie, 8 hours):
```json
{
  "success": true,
  "message": "Signed in to Nexuno Studio.",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Ii4uLiIsInJvbGUiOiJBRE1JTiJ9.…",
    "tokenType": "Bearer",
    "expiresAt": "2026-12-08T20:00:00.000Z",
    "admin": { "id": "…", "name": "Nexuno Studio", "email": "admin@gmail.com", "role": "super_admin", "status": "active", "lastLoginAt": "…", "createdAt": "…" }
  }
}
```
Protected admin routes accept `Authorization: Bearer <token>` or the cookie. Five wrong passwords lock the account for 15 minutes (`429 ADMIN_LOCKED`).

`PUT /api/admin/auth/credentials` (signed in)
```json
{ "email": "admin@gmail.com", "currentPassword": "123456", "newPassword": "new-password", "confirmPassword": "new-password" }
```
Leave `newPassword` empty to change only the email. A password change signs out the admin's other sessions.

### App user

```
Sign Up: send-otp → verify-otp → register → profile-setup
Login:   send-otp → verify-otp → login → profiles (Who's watching?)
```

**1. Send OTP** — `POST /api/app/auth/send-otp`
```json
{ "purpose": "signup", "fullName": "Anaya Sharma", "countryCode": "+91", "mobile": "9876543210" }
```
Use `"email": "anaya@gmail.com"` instead of `countryCode` + `mobile` for email. `fullName` only for signup. Calling again resends a new code (after 30 seconds).
```json
{ "success": true, "message": "We've sent a 6-digit verification code to +91 9876543210.",
  "data": { "destination": "+91 9876543210", "otpLength": 6, "expiresInSeconds": 300, "resendAfterSeconds": 30, "devOtp": "482136" } }
```
`devOtp` only outside production. Mobile codes arrive by SMS on Indian (+91) numbers; other countries answer `503 OTP_DELIVERY_NOT_CONFIGURED`: offer email instead. Login with an unknown number/email → `404 ACCOUNT_NOT_FOUND`; signup with a registered one → `409 ACCOUNT_EXISTS`.

**2. Verify OTP** — `POST /api/app/auth/verify-otp`
```json
{ "purpose": "signup", "countryCode": "+91", "mobile": "9876543210", "otp": "482136" }
```
```json
{ "success": true, "message": "Code verified.", "data": { "verificationToken": "…", "expiresInSeconds": 600, "purpose": "signup", "isNewUser": true } }
```
Wrong code → `400 OTP_INVALID` (`details.attemptsRemaining`), expired → `400 OTP_EXPIRED`, 5 wrong tries → `429 OTP_TOO_MANY_ATTEMPTS`. After 10 wrong tries in an hour Send OTP answers the same.

**3a. Register (Sign Up)** — `POST /api/app/auth/register` → `201`, when `isNewUser` is `true`
**3b. Login** — `POST /api/app/auth/login`, when `isNewUser` is `false`
```json
{ "verificationToken": "…" }
```
Call it straight after Verify OTP. There are no passwords. The `verificationToken` works once (`401 VERIFICATION_EXPIRED`).

Response of 3a / 3b:
```json
{
  "success": true,
  "message": "Your account has been created.",
  "data": {
    "token": "…",
    "tokenType": "Bearer",
    "expiresAt": "2026-12-09T11:00:00.000Z",
    "refreshToken": "…",
    "refreshExpiresAt": "2027-01-08T10:00:00.000Z",
    "profileSetupRequired": true,
    "user": {
      "id": "…",
      "accountId": "BHY-102486",
      "fullName": "Anaya Sharma",
      "email": null,
      "countryCode": "+91",
      "mobile": "9876543210",
      "country": "India",
      "profile": { "name": "Anaya Sharma", "avatar": null, "avatarUrl": null, "type": "Adult", "dateOfBirth": null },
      "profileSetupRequired": true,
      "createdAt": "…",
      "lastLoginAt": "…"
    }
  }
}
```

**Tokens** — `token` is the access token (send as `Authorization: Bearer <token>`, valid 1 hour). `refreshToken` is valid 30 days.
When a signed-in call returns `401 TOKEN_EXPIRED`, call **Refresh Token** and retry:

`POST /api/app/auth/refresh-token` — no body, refresh token in the header:
```
Authorization: Bearer <refreshToken>
```
```json
{ "success": true, "message": "Token refreshed.",
  "data": { "token": "…", "tokenType": "Bearer", "expiresAt": "…", "refreshToken": "…", "refreshExpiresAt": "…" } }
```
Save **both** new tokens: the old refresh token stops working (`401 REFRESH_TOKEN_INVALID` → log in again).
Logout: `POST /api/app/auth/logout` with `Authorization: Bearer <token>` (the access token, or the refresh token if the access token has expired).

**4. Set up your profile** — `POST /api/app/auth/profile-setup` (Bearer)
```json
{ "avatar": "675a1c2e9f1b2c3d4e5f6a7b", "fullName": "Anaya", "profileType": "Adult" }
```
`avatar`: the `id` the user picked from [Avatars](#avatars-profile-picture) (built-in `avatar-1` … `avatar-6` also work); `profileType`: `Kids` | `Teen` | `Adult` (any letter case; `Personal` and `Family` from older app versions are saved as `Adult`). Returns the user, with `profile.avatar` (id) and `profile.avatarUrl` (image).

### Avatars (profile picture)

Avatars are uploaded on the Studio Panel **Avatars** page. The app shows the Published ones on "Set up your profile" and "Edit Profile", and saves the one the user taps.

**1. Get avatars** — `GET /api/app/avatars` (no token needed; optional `?category=General|Kids|Featured`)
```json
{
  "success": true,
  "data": [
    { "id": "675a1c2e9f1b2c3d4e5f6a7b", "name": "Explorer", "category": "General", "imageUrl": "http://localhost:8080/api/media/avatars/675a1c2e9f1b2c3d4e5f6a7b" },
    { "id": "675a1c2e9f1b2c3d4e5f6a7c", "name": "Pilot", "category": "Kids", "imageUrl": "https://cdn.example.com/avatars/pilot.png" }
  ]
}
```
Show `imageUrl`; the list is already in display order.

**2. Save the chosen avatar** — send its `id` as `avatar`:
- New account: `POST /api/app/auth/profile-setup` → `{ "avatar": "<id>", "fullName": "Anaya", "profileType": "Adult" }`
- Later: `PUT /api/app/profile` (Bearer) → `{ "avatar": "<id>" }`

```json
{
  "success": true,
  "message": "Your profile has been saved.",
  "data": {
    "id": "675a1c2e9f1b2c3d4e5f6a00",
    "profile": {
      "name": "Anaya",
      "avatar": "675a1c2e9f1b2c3d4e5f6a7b",
      "avatarUrl": "http://localhost:8080/api/media/avatars/675a1c2e9f1b2c3d4e5f6a7b",
      "type": "Adult",
      "dateOfBirth": null
    }
  }
}
```
(the rest of the user is the same as Get Profile). An id that is not in the list (deleted or Draft) → `400 AVATAR_NOT_FOUND`. If the Studio Panel deletes an avatar, profiles using it get `avatar: null` again.

**Studio Panel (admin token)**
- `POST /api/admin/avatars`: `{ "name": "Explorer", "category": "General", "status": "Published", "sortOrder": 1, "image": "data:image/png;base64,..." }`. Use `imageUrl` (HTTPS) instead of `image` for a link. PNG, JPG, WebP or AVIF, up to 5 MB.
- `GET /api/admin/avatars`: every avatar, drafts included.
- `PATCH /api/admin/avatars/:id`: send only what changed.
- `DELETE /api/admin/avatars/:id`

Uploaded files are saved on the backend server in `backend/uploads/avatars` for now (folder set by `UPLOADS_DIR`); a third-party storage can replace it later without changing these APIs.

Every page of the Studio Panel uses the backend. The panel talks to `REACT_APP_STUDIO_API_URL` (default `http://localhost:8080/api` on localhost) and has one sign-in: the backend's admin account (`ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env` create the first one). The app reads the company profile, text pages and ads with the APIs in [APP_COMPANY_PAGES_AND_ADS.md](./APP_COMPANY_PAGES_AND_ADS.md).

### Content upload (local)

Posters, videos and subtitles for titles are uploaded to **this server** (no third-party storage yet). Send the file itself as the request body (Postman: Body → binary) with its `Content-Type`:

`POST /api/admin/uploads?type=video&name=movie.mp4` (admin token, `Content-Type: video/mp4`)

| `type` | Files | Limit |
| --- | --- | --- |
| `image` | PNG, JPG, WebP, AVIF (poster, thumbnail, cover) | 20 MB |
| `video` | MP4, WebM (main video, trailer, episodes) | 2 GB |
| `subtitle` | WebVTT `.vtt` | 2 MB |

**Response 201**
```json
{
  "success": true,
  "message": "File uploaded.",
  "data": {
    "kind": "url",
    "url": "http://localhost:8080/api/media/uploads/videos/0b6f1c9e-4a8e-4a8f-9a57-2f1d3c6b7e10.mp4",
    "format": "file",
    "name": "movie.mp4",
    "size": 734003200,
    "contentType": "video/mp4",
    "path": "videos/0b6f1c9e-4a8e-4a8f-9a57-2f1d3c6b7e10.mp4"
  }
}
```
Put `{ "kind": "url", "url": "...", "format": "..." }` in the title (`assets.poster`, `assets.main`, `assets.trailer`, `episodes[].video`, `subtitles[].file`) with `POST` / `PATCH /api/admin/titles`. The app gets these URLs from the catalog and Play APIs; `GET /api/media/uploads/<folder>/<file>` supports `Range`, so players can seek.

The file type is checked from its content. Errors: `400 UPLOAD_INVALID_TYPE`, `400 UPLOAD_EMPTY`, `413 UPLOAD_TOO_LARGE`. Remove a file uploaded by mistake with `DELETE /api/admin/uploads/<path>`. Files live in `backend/uploads/content/{images,videos,subtitles}` (`UPLOADS_DIR`); a third-party storage can replace this later without changing the title APIs.

### Banners (home carousel)

Banners are uploaded on the Studio Panel **Banners** page (stored like avatars, in `backend/uploads/banners`). Each has an audience (Kids, Teen, Adult), a priority and a tap action.

**Get banners** — `GET /api/app/banners` (send the token when signed in: the list is for the active profile. Without a token it has the Adult banners)
```json
{
  "success": true,
  "data": [
    {
      "id": "675b0c2e9f1b2c3d4e5f6a01",
      "title": "Weekend premiere",
      "headline": "Watch Tiranga now",
      "imageUrl": "http://localhost:8080/api/media/banners/675b0c2e9f1b2c3d4e5f6a01",
      "action": { "type": "content", "contentId": "675a0f1e9f1b2c3d4e5f6a10", "slug": "tiranga", "contentType": "film", "title": "Tiranga" }
    },
    {
      "id": "675b0c2e9f1b2c3d4e5f6a02",
      "title": "Festive offer",
      "headline": "",
      "imageUrl": "https://cdn.example.com/banners/offer.webp",
      "action": { "type": "url", "url": "https://bhiyu.example/offer" }
    }
  ]
}
```
On tap:
- `action.type: "content"` → open the title: `GET /api/app/contents/{action.contentId}` (title details screen)
- `action.type: "url"` → open `action.url` in the browser
- `action.type: "none"` → do nothing

The list is already in carousel order. A banner that opens a title is left out until that title is published, and for profiles that cannot see its age rating. An empty list means there is nothing for this profile: hide the carousel.

**Studio Panel (admin token)**
- `POST /api/admin/banners`: `{ "name": "Weekend premiere", "headline": "Watch Tiranga now", "status": "Published", "audience": ["Kids", "Teen"], "priority": 1, "image": "data:image/webp;base64,...", "linkType": "content", "contentId": "<title id>" }`. Use `imageUrl` (HTTPS) instead of `image` for a link; `linkType: "url"` + `linkUrl` for a web page; `linkType: "none"` for no action. PNG, JPG, WebP or AVIF, up to 10 MB. `priority` 1 = first; the others move down. `audience`: any of `Kids`, `Teen`, `Adult`; without it a banner that opens a title goes to every type and any other banner only to Adult.
- `GET /api/admin/banners`: every banner, drafts included, with `contentTitle`, `contentRating` and `hiddenFrom` (chosen types that do not get the banner because of the title's age rating).
- `PATCH /api/admin/banners/:id`: send only what changed.
- `DELETE /api/admin/banners/:id`: the others close the gap.

Errors: `400 BANNER_IMAGE_REQUIRED`, `BANNER_IMAGE_INVALID`, `BANNER_IMAGE_TOO_LARGE`, `BANNER_CONTENT_NOT_FOUND`, `BANNER_LINK_INVALID`, `BANNER_AUDIENCE_REQUIRED`.

The app's banner carousel comes only from `GET /api/app/banners`; the home content (`GET /api/app/content`) has no banners.

Image links use the host the request came to. Behind a proxy or domain, set `PUBLIC_BASE_URL` (e.g. `https://api.bhiyu.com`).

**Profile** (Bearer) — `GET /api/app/profile` returns the user (Account ID, details and profile).

**Edit Profile** — `PUT /api/app/profile`. One API for both the Edit Profile (Save Changes) and account Update Information screens. Send only what changed:
```json
{
  "fullName": "Anaya Sharma",
  "profileName": "Anaya",
  "avatar": "675a1c2e9f1b2c3d4e5f6a7b",
  "email": "anaya@email.com",
  "countryCode": "+91",
  "mobile": "9876543210",
  "country": "India",
  "dateOfBirth": "1998-04-21"
}
```
`avatar`: an avatar `id` from `GET /api/app/avatars`; `country`: `India` | `United States` | `United Kingdom`; `dateOfBirth`: `YYYY-MM-DD`. Email/mobile already used by another account → `409 EMAIL_TAKEN` / `409 MOBILE_TAKEN`. Returns the updated user.

---

## Continue with Google (for the app developer)

One API does both sign in and sign up: `POST /api/app/auth/google`.

**Firebase setup (one time)**
1. Firebase Console → project `bhiyu-58b03` → Authentication → Sign-in method → **Google** → Enable → set the support email → **Save**.
2. Project settings → Your apps → Android app `com.company.bhiyuott` → add the **SHA-1** (and SHA-256) of the debug and release signing keys (`./gradlew signingReport`). For Play Store builds also add the SHA-1 from Play Console → App integrity.
3. Download the new `google-services.json` into the app. It must contain an `oauth_client` entry with `client_type: 3` (the Web client ID); the app passes that ID to Google Sign-In as `serverClientId` / `requestIdToken(...)`. For iOS add the `GoogleService-Info.plist` and its reversed client ID URL scheme.

**App flow**
1. Sign in with Google and then with Firebase Auth (`GoogleAuthProvider.credential(idToken, accessToken)` → `FirebaseAuth.signInWithCredential`).
2. Get the **Firebase** ID token: `await FirebaseAuth.instance.currentUser!.getIdToken()`.
3. Call the API:

```http
POST /api/app/auth/google
Content-Type: application/json

{ "idToken": "<Firebase ID token>" }
```

Response `200`:
```json
{
  "success": true,
  "message": "Welcome to Nexuno.",
  "data": {
    "token": "<access token>",
    "tokenType": "Bearer",
    "expiresAt": "2026-12-11T07:00:00.000Z",
    "refreshToken": "<refresh token>",
    "refreshExpiresAt": "2027-01-10T06:00:00.000Z",
    "isNewUser": true,
    "profileSetupRequired": true,
    "user": { "id": "…", "accountId": "BHY-102486", "fullName": "Anaya Sharma", "email": "anaya@gmail.com", "googleLinked": true, "…": "…" }
  }
}
```

- `profileSetupRequired: true` → open "Set up your profile" (`POST /api/app/auth/profile-setup`).
- Use `token` and `refreshToken` exactly like after OTP login (refresh with `POST /api/app/auth/refresh-token`).
- An account that signed up with the same email by OTP is linked to Google and signed in (`isNewUser: false`).
- A Google account can also sign in with an OTP sent to its email.
- Send the Firebase ID token, not the Google access token. It is valid 1 hour; on `401 GOOGLE_TOKEN_EXPIRED` get a fresh one (`getIdToken(true)`) and retry.

Errors: `401 GOOGLE_TOKEN_INVALID`, `401 GOOGLE_TOKEN_EXPIRED`, `400 GOOGLE_EMAIL_REQUIRED`, `403 ACCOUNT_SUSPENDED`, `409 GOOGLE_ACCOUNT_MISMATCH`, `503 GOOGLE_SIGN_IN_NOT_CONFIGURED`.

---

## Sign up / Login with Email (OTP by email)

Same APIs as mobile; send `email` instead of `countryCode` + `mobile`. The 6-digit code is emailed from the Nexuno Gmail account and is valid 5 minutes (resend after 30 seconds).

**Sign Up:** Send OTP → Verify OTP → Register → Set up your profile

```http
POST /api/app/auth/send-otp
{ "purpose": "signup", "fullName": "Anaya Sharma", "email": "anaya@gmail.com" }

POST /api/app/auth/verify-otp
{ "purpose": "signup", "email": "anaya@gmail.com", "otp": "482136" }
→ data.verificationToken

POST /api/app/auth/register
{ "verificationToken": "<from verify-otp>" }
→ data.token, data.refreshToken, data.profileSetupRequired

POST /api/app/auth/profile-setup        (Authorization: Bearer <token>)
{ "avatar": "avatar-1", "fullName": "Anaya", "profileType": "Adult" }
```

**Login:** Send OTP → Verify OTP → Login

```http
POST /api/app/auth/send-otp
{ "purpose": "login", "email": "anaya@gmail.com" }

POST /api/app/auth/verify-otp
{ "purpose": "login", "email": "anaya@gmail.com", "otp": "731048" }
→ data.verificationToken

POST /api/app/auth/login
{ "verificationToken": "<from verify-otp>" }
→ data.token, data.refreshToken
```

Email errors: `409 ACCOUNT_EXISTS` (sign up with a registered email), `404 ACCOUNT_NOT_FOUND` (login with an unknown email), `429 OTP_RESEND_TOO_SOON`, `400 OTP_INVALID`, `503 OTP_DELIVERY_FAILED` (the email could not be sent; resend right away).

