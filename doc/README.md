# Bhiyu Universum — App API Documentation

Simple, focused REST APIs for the Studio Panel and the mobile/web app covering **admin and user authentication**, **Terms & Conditions**, **FAQs**, and **Help & Support**.

- **Base URL (Local):** `http://localhost:8080/api`
- **Swagger (live docs):** `http://localhost:8080/api/docs` — always matches the running server. OpenAPI JSON: `/api/docs/json` (Postman → Import → Link)
- **Postman Collection:** [`auth.json`](./auth.json) (Import into Postman — `baseUrl` is preconfigured)

## Admin UI design

- [Bhiyu design system](./DESIGN_SYSTEM.md): Current project guidance and shared styles.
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
| Login / Sign Up → Send OTP | `POST /api/app/auth/send-otp` | 4-digit code by mobile or email (call again to resend) |
| Verify & Continue | `POST /api/app/auth/verify-otp` | Check the code → `verificationToken` |
| Create Password (Sign Up) | `POST /api/app/auth/register` | Create the account → Bearer token |
| Enter Password (Login) | `POST /api/app/auth/login` | Sign in → Bearer token |
| Forgot Password | `POST /api/app/auth/reset-password` | New password after the login OTP → Bearer token |
| Set up your profile | `POST /api/app/auth/profile-setup` | Avatar, name, profile type |
| Account details / Profile | `GET /api/app/profile` | Account ID, details and profile |
| Edit Profile / Update Information | `PUT /api/app/profile` | One API: name, profile name, picture, email, mobile, country, date of birth |
| Refresh Token | `POST /api/app/auth/refresh-token` | New access token + new refresh token |
| Sign out | `POST /api/app/auth/logout` | End the app session (Bearer access or refresh token) |
| Home (For You / category tabs) | `GET /api/app/home` | Banners, Continue Watching, Trending Now, category rows (`?category=movies`) |
| See All / Movies / Popular | `GET /api/app/contents` | Filter by `type`, `category`, `genre`, `language`; `sort` popular / latest / title |
| Title details | `GET /api/app/contents/:id` | Info, cast, trailer, seasons, My List state, progress, `locked` |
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
| Notifications / Mark all Read | `GET /api/app/notifications`, `POST /api/app/notifications/read-all` | `?type=` chips; one: `POST /api/app/notifications/:id/read` |
| Playback / Notification / Language / Parental settings | `GET /api/app/preferences`, `PUT /api/app/preferences/{playback,notifications,language,parental,theme}` | Parental PIN is set with `pin` |
| Change Password | `POST /api/app/auth/change-password` | Signs out other devices |
| Delete Account | `DELETE /api/app/account` | |
| Studio titles / categories / plans / notifications / viewers / subscriptions | `/api/admin/...` | See Swagger tags Admin Catalog and Admin Membership |

Full request and response bodies for every API are in Swagger at `/api/docs`.

---

## Payload Shapes

### 1. Terms & Conditions (`GET /api/app/terms-and-conditions`)
```json
{
  "success": true,
  "data": {
    "title": "Terms & Conditions",
    "intro": "By accessing or using Bhiyu Universum, you agree to the following terms:",
    "items": [
      {
        "order": 1,
        "title": "Account",
        "text": "Provide accurate information and keep your login credentials secure."
      }
    ],
    "contactEmail": "support@bhiyuuniversum.com",
    "footer": "By continuing to use Bhiyu Universum, you acknowledge and accept these Terms & Conditions.",
    "body": "By accessing or using Bhiyu Universum, you agree to the following terms:\n\n...",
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
  "message": "Signed in to Bhiyu Studio.",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6Ii4uLiIsInJvbGUiOiJBRE1JTiJ9.…",
    "tokenType": "Bearer",
    "expiresAt": "2026-12-08T20:00:00.000Z",
    "admin": { "id": "…", "name": "Bhiyu Studio", "email": "admin@gmail.com", "role": "super_admin", "status": "active", "lastLoginAt": "…", "createdAt": "…" }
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
Sign Up: send-otp → verify-otp → register (Create Password) → profile-setup
Login:   send-otp → verify-otp → login (Enter Password)
Forgot:  send-otp (purpose login) → verify-otp → reset-password
```

**1. Send OTP** — `POST /api/app/auth/send-otp`
```json
{ "purpose": "signup", "fullName": "Anaya Sharma", "countryCode": "+91", "mobile": "9876543210" }
```
Use `"email": "anaya@gmail.com"` instead of `countryCode` + `mobile` for email. `fullName` only for signup. Calling again resends a new code (after 30 seconds).
```json
{ "success": true, "message": "We've sent a 4-digit verification code to +91 9876543210.",
  "data": { "destination": "+91 9876543210", "otpLength": 4, "expiresInSeconds": 300, "resendAfterSeconds": 30, "devOtp": "4821" } }
```
`devOtp` only outside production. Login with an unknown number/email → `404 ACCOUNT_NOT_FOUND`; signup with a registered one → `409 ACCOUNT_EXISTS`.

**2. Verify OTP** — `POST /api/app/auth/verify-otp`
```json
{ "purpose": "signup", "countryCode": "+91", "mobile": "9876543210", "otp": "4821" }
```
```json
{ "success": true, "message": "Code verified.", "data": { "verificationToken": "…", "expiresInSeconds": 600 } }
```
Wrong code → `400 OTP_INVALID` (`details.attemptsRemaining`), expired → `400 OTP_EXPIRED`, 5 wrong tries → `429 OTP_TOO_MANY_ATTEMPTS`.

**3a. Create Password (Sign Up)** — `POST /api/app/auth/register` → `201`
```json
{ "verificationToken": "…", "password": "Bhiyu@123", "confirmPassword": "Bhiyu@123" }
```
**3b. Enter Password (Login)** — `POST /api/app/auth/login`
```json
{ "verificationToken": "…", "password": "Bhiyu@123" }
```
Wrong password → `401 INVALID_PASSWORD` (`details.attemptsRemaining`); after 5 → `429 TOO_MANY_PASSWORD_ATTEMPTS` (request a new OTP).

**3c. Forgot Password** — `POST /api/app/auth/reset-password` with the **login** `verificationToken`, `password`, `confirmPassword`. Signs out other devices.

Password: at least 8 characters with letters, numbers and symbols (`400 WEAK_PASSWORD`, `400 PASSWORD_MISMATCH`).

Response of 3a / 3b / 3c:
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
      "profile": { "name": "Anaya Sharma", "avatar": null, "type": "Personal", "dateOfBirth": null },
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
{ "avatar": "avatar-1", "fullName": "Anaya", "profileType": "Personal" }
```
`avatar`: `avatar-1` … `avatar-6`; `profileType`: `Personal` | `Kids`. Returns the user.

**Profile** (Bearer) — `GET /api/app/profile` returns the user (Account ID, details and profile).

**Edit Profile** — `PUT /api/app/profile`. One API for both the Edit Profile (Save Changes) and account Update Information screens. Send only what changed:
```json
{
  "fullName": "Anaya Sharma",
  "profileName": "Anaya",
  "avatar": "avatar-3",
  "email": "anaya@email.com",
  "countryCode": "+91",
  "mobile": "9876543210",
  "country": "India",
  "dateOfBirth": "1998-04-21"
}
```
`avatar`: `avatar-1` … `avatar-6`; `country`: `India` | `United States` | `United Kingdom`; `dateOfBirth`: `YYYY-MM-DD`. Email/mobile already used by another account → `409 EMAIL_TAKEN` / `409 MOBILE_TAKEN`. Returns the updated user.
