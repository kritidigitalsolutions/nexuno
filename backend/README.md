# Bhiyu Universum Backend API

Node.js + Fastify + MongoDB (Mongoose) backend providing **admin and app-user authentication** and app APIs for **Terms & Conditions**, **FAQs**, and **Help & Support**.

> Postman collection and API documentation live in [`../doc/postman.json`](../doc/postman.json) and [`../doc/README.md`](../doc/README.md).

## Quick Start

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Default base URL: `http://localhost:8080/api`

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

- `POST /api/app/auth/otp/send` — Login or Sign Up OTP by mobile or email (`channel`, `purpose`, `countryCode`, `mobile` | `email`, `fullName` for sign up)
- `POST /api/app/auth/otp/resend` — Resend Code (`requestId`)
- `POST /api/app/auth/otp/verify` — Verify & Continue (`requestId`, `otp`); returns a Bearer token
- `POST /api/app/auth/google` — Continue with Google (`idToken`; needs `GOOGLE_CLIENT_IDS`)
- `GET /api/app/auth/profile-options` — Avatars and profile types
- `POST /api/app/auth/profile-setup` — Set up your profile (Bearer)
- `GET /api/app/auth/me` — Current account and profiles (Bearer)
- `POST /api/app/auth/logout` — End the app session (Bearer)

Outside production, OTPs are printed in the server log and returned as `devOtp`. In production no OTP is exposed, and OTP endpoints return `503 OTP_DELIVERY_NOT_CONFIGURED` until an SMS/email sender is passed to `createAuthServices({ otpSender })`.

## Tests

```bash
npm test
```
