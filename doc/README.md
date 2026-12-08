# Bhiyu Universum — App API Documentation

Simple, focused REST APIs for the Studio Panel and the mobile/web app covering **admin and user authentication**, **Terms & Conditions**, **FAQs**, and **Help & Support**.

- **Base URL (Local):** `http://localhost:8080/api`
- **Postman Collection:** [`postman.json`](./postman.json) (Import into Postman — `baseUrl` is preconfigured)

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
| Login / Sign Up → Send OTP | `POST /api/app/auth/otp/send` | 4-digit code by mobile or email |
| Resend Code | `POST /api/app/auth/otp/resend` | New code for the same request |
| Verify & Continue | `POST /api/app/auth/otp/verify` | Log in or create the account → Bearer token |
| Continue with Google | `POST /api/app/auth/google` | Google ID token → Bearer token |
| Set up your profile | `GET /api/app/auth/profile-options`, `POST /api/app/auth/profile-setup` | Avatars/profile types; create the first profile |
| Account | `GET /api/app/auth/me` | Account ID, name, email, mobile, profiles |
| Sign out | `POST /api/app/auth/logout` | End the app session |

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
    "token": "kQ7bX2mN9pR4sT1vW6yZ3aC8dF5gH0jL2nP7qS4uV9x",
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

Flow: **Send OTP → Verify → (if `profileSetupRequired`) Set up profile**.

`POST /api/app/auth/otp/send`
```json
{ "channel": "mobile", "purpose": "signup", "countryCode": "+91", "mobile": "9876543210", "fullName": "Anaya Sharma" }
```
- `channel`: `mobile` | `email` (send `email` instead of `mobile`)
- `purpose`: `login` | `signup` (`fullName` required for sign up)
- Login for an unknown account → `404 ACCOUNT_NOT_FOUND`; sign up for a registered one → `409 ACCOUNT_EXISTS`

Response `200`:
```json
{
  "success": true,
  "message": "We've sent a 4-digit verification code to +91 9876543210.",
  "data": {
    "requestId": "8b0e…",
    "channel": "mobile",
    "purpose": "signup",
    "destination": "+91 9876543210",
    "otpLength": 4,
    "expiresInSeconds": 300,
    "resendAfterSeconds": 30,
    "resendsRemaining": 3,
    "devOtp": "4821"
  }
}
```
`devOtp` appears only outside production.

`POST /api/app/auth/otp/resend` → `{ "requestId": "8b0e…" }` (30-second cooldown, 3 resends).

`POST /api/app/auth/otp/verify` → `{ "requestId": "8b0e…", "otp": "4821" }`

Response `201` on sign up, `200` on login:
```json
{
  "success": true,
  "message": "Your account has been created.",
  "data": {
    "token": "Zt3Lw8Qe1Ry6Ui4Op9As2Df7Gh5Jk0Lz3Xc8Vb1Nm6M",
    "tokenType": "Bearer",
    "expiresAt": "2027-01-07T10:00:00.000Z",
    "isNewUser": true,
    "profileSetupRequired": true,
    "user": {
      "id": "…",
      "accountId": "BHY-102486",
      "fullName": "Anaya Sharma",
      "email": null,
      "countryCode": "+91",
      "mobile": "9876543210",
      "country": "India",
      "emailVerified": false,
      "mobileVerified": true,
      "authProviders": ["mobile"],
      "status": "active",
      "profileSetupRequired": true,
      "profiles": [],
      "createdAt": "…",
      "lastLoginAt": "…"
    }
  }
}
```
Wrong code → `400 OTP_INVALID` (`details.attemptsRemaining`), expired → `400 OTP_EXPIRED`, 5 wrong tries → `429 OTP_TOO_MANY_ATTEMPTS`.

`POST /api/app/auth/google` → `{ "idToken": "<Google Sign-In ID token>" }`. Same response as verify. Requires `GOOGLE_CLIENT_IDS`; otherwise `503 GOOGLE_SIGNIN_NOT_CONFIGURED`.

`POST /api/app/auth/profile-setup` (Bearer)
```json
{ "avatar": "avatar-1", "name": "Anaya", "profileType": "Personal" }
```
`avatar`: `avatar-1` … `avatar-6` (see `GET /api/app/auth/profile-options`), `profileType`: `Personal` | `Kids`. Returns the updated user (`201`). Only once per account (`409 PROFILE_ALREADY_SETUP`).
