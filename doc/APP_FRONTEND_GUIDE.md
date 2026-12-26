# Nexuno app: frontend guide

For the Nexuno mobile app developer (Flutter). Last updated 26 December 2026.

This file says what to build now, which APIs to use and which ones not to use. It is complete on its own.

- [1. Before you start](#1-before-you-start)
- [2. What to build now](#2-what-to-build-now)
- [3. APIs to use](#3-apis-to-use)
- [4. APIs not to use](#4-apis-not-to-use)
- [5. Login and sign up](#5-login-and-sign-up)
- [6. Profiles](#6-profiles)
- [7. Parental PIN](#7-parental-pin)
- [8. Banners, company pages and ads](#8-banners-company-pages-and-ads)
- [9. Errors](#9-errors)
- [10. Test before release](#10-test-before-release)

## 1. Before you start

**Server.** All paths below start with the base URL.

| Server | Base URL | State on 26 December |
| --- | --- | --- |
| Live | `https://api.nexuno.io/api` | Has the new APIs. Google sign-in, mobile codes and 6-digit codes come with its next update |
| Development | Ask the backend team | Has everything in this file |

Build and test against the development server. Release the app only after the live server is updated.

**Token.** Send `Authorization: Bearer <token>` with every call, except those marked "No token" in section 3.

**Refresh.** On `401 TOKEN_EXPIRED`, call `POST /app/auth/refresh-token` (no body, the cookie is sent by itself), save the new `token` and repeat the call. The refresh token is an HttpOnly cookie, so the app needs a cookie jar.

**Answers.** Success is `{ "success": true, "data": … }`. An error is `{ "success": false, "message": "…", "code": "…" }`. Decide by `code`, show `message`.

## 2. What to build now

Do them in this order.

1. [ ] **Login without a password.** Remove the password screens. [Section 5](#5-login-and-sign-up)
2. [ ] **Who's Watching.** List, add, edit, delete and select profiles. [Section 6](#6-profiles)
3. [ ] **Parental PIN.** PIN dialog, "Set PIN for Kids & Teens" on Home, Kids Profile Lock in Parental Controls, Forgot PIN. [Section 7](#7-parental-pin)
4. [ ] **Banners per profile.** Send the token and load them again after a profile switch. [Section 8](#8-banners-company-pages-and-ads)
5. [ ] **Company details, policy pages and ads from the server.** [Section 8](#8-banners-company-pages-and-ads)
6. [ ] **Remove** everything in [section 4](#4-apis-not-to-use).

## 3. APIs to use

**NEW**: not in the app yet. **CHANGED**: used today, but something is different. **SAME**: nothing to do.

### Login and account

| API | Screen | State |
| --- | --- | --- |
| `POST /app/auth/send-otp` | Send OTP, Resend. No token | **CHANGED**: the code has 6 digits |
| `POST /app/auth/verify-otp` | Verify & Continue. No token | **CHANGED**: the code has 6 digits |
| `POST /app/auth/register` | Right after Verify OTP, new user. No token | **CHANGED**: no password |
| `POST /app/auth/login` | Right after Verify OTP, existing user. No token | **CHANGED**: no password |
| `POST /app/auth/google` | Continue with Google. No token | SAME |
| `POST /app/auth/refresh-token` | On `401 TOKEN_EXPIRED`. No token, cookie only | SAME |
| `POST /app/auth/logout` | Log Out | SAME |
| `POST /app/auth/profile-setup` | Set up your profile (main profile) | **CHANGED**: types are Adult, Teen, Kids |
| `GET /app/profile` | Account details | **CHANGED**: `profile.type` is Adult, Teen or Kids; no `hasPassword` |
| `PUT /app/profile` | Edit Profile, Update Information | **CHANGED**: a new email or mobile number can need the PIN |
| `DELETE /app/account` | Delete Account | SAME |
| `GET /app/avatars` | Avatar picker. No token | SAME |

### Profiles and PIN

| API | Screen | State |
| --- | --- | --- |
| `GET /app/profiles` | Who's Watching, Home (is a PIN set?) | **NEW** |
| `POST /app/profiles` | Add profile | **NEW** |
| `PUT /app/profiles/{id}` | Edit profile | **NEW** |
| `DELETE /app/profiles/{id}` | Delete profile | **NEW** |
| `POST /app/profiles/{id}/select` | Tap on a profile | **NEW** |
| `PUT /app/preferences/parental` | Parental Controls, Set PIN | **CHANGED**: new PIN rules |
| `POST /app/preferences/parental/forgot-pin` | Forgot PIN: send the code | **NEW** |
| `POST /app/preferences/parental/reset-pin` | Forgot PIN: set the new PIN | **NEW** |

### Home, titles and player

These answer for the selected profile. The app does not filter by age.

| API | Screen | State |
| --- | --- | --- |
| `GET /app/banners` | Home carousel | **CHANGED**: send the token |
| `GET /app/content` | Home, category tabs | SAME |
| `GET /app/categories` | Category tabs | SAME |
| `GET /app/contents` | See All | SAME |
| `GET /app/contents/{id}` | Title details | SAME |
| `GET /app/contents/{id}/episodes` | Episodes tab | SAME |
| `GET /app/contents/{id}/similar` | More Like This | SAME |
| `GET /app/search` | Search | SAME |
| `GET /app/contents/{id}/play` | Play Now | **CHANGED**: no PIN |
| `GET /app/contents/{id}/download` | Download | **CHANGED**: no PIN |
| `GET /app/ads` | Ads. No token | **NEW** |

### My List and history

| API | Screen | State |
| --- | --- | --- |
| `GET /app/watchlist` | My Watchlist | SAME, one list per profile |
| `POST /app/watchlist/{contentId}`, `DELETE /app/watchlist/{contentId}` | Add to and remove from My List | SAME |
| `GET /app/watch-history`, `DELETE /app/watch-history` | Watch History, Clear History | SAME, one history per profile |
| `PUT /app/watch-history/{contentId}` | Player: about every 15 seconds, on pause and on close | SAME |
| `DELETE /app/watch-history/{contentId}` | Remove one title | SAME |

### Plans and payment

| API | Screen | State |
| --- | --- | --- |
| `GET /app/plans` | Choose Your Plan | **CHANGED**: also has `maxProfiles`, `icon`, `accentColor` |
| `GET /app/subscription` | Current plan | SAME, same new plan fields |
| `GET /app/plans/{planId}/quote` | Billing details | SAME |
| `POST /app/subscription/checkout` | Continue to Payment | SAME |
| `POST /app/subscription/verify` | After Razorpay | SAME |
| `GET /app/billing` | Billing & Transactions | SAME |

### Notifications and settings

| API | Screen | State |
| --- | --- | --- |
| `GET /app/notifications`, `DELETE /app/notifications` | List, Clear all | SAME |
| `POST /app/notifications/read-all`, `POST /app/notifications/{id}/read`, `DELETE /app/notifications/{id}` | Mark all, mark one, delete one | SAME |
| `POST /app/device-token`, `DELETE /app/device-token` | Push token: after login and on token refresh; delete before logout | SAME |
| `GET /app/preferences` | All settings | **CHANGED**: read `parental.kidsProfileLock` and `parental.pinSet` |
| `PUT /app/preferences/playback`, `PUT /app/preferences/notifications`, `PUT /app/preferences/language`, `PUT /app/preferences/theme` | Settings screens | SAME |

### Help and company

| API | Screen | State |
| --- | --- | --- |
| `GET /app/help-support`, `POST /app/help-support` | Help & Support with FAQs, Contact Support. No token | SAME |
| `GET /app/company` | About, Contact us. No token | **NEW** |
| `GET /app/pages`, `GET /app/pages/{slug}` | Privacy, Refund, Terms, About. No token | **NEW** |

## 4. APIs not to use

### Gone: remove the calls and the screens

| Do not call | Why | Remove from the app |
| --- | --- | --- |
| `POST /app/auth/reset-password` | Removed, answers `404` | Forgot Password and Reset Password |
| `POST /app/auth/change-password` | Removed, answers `404` | Privacy & Security → Change Password |

Also remove Create Password and Enter Password. There is no password anywhere.

### Works, but use the other one

| Do not call | Use instead |
| --- | --- |
| `PUT /app/device-token` | `POST /app/device-token` |
| `POST /app/fcm-token`, `PATCH /app/fcm-token` | `POST /app/device-token` |
| `POST /user/fcm-token`, `PATCH /user/fcm-token` | `POST /app/device-token` |
| `GET /app/terms-and-conditions` | `GET /app/pages/terms` (same text). Fine to keep where it already works |
| `GET /app/faqs` | `GET /app/help-support` has the same FAQs. Only for a separate FAQ screen |

### Not for the app

| Do not call | Why |
| --- | --- |
| Everything under `/admin/` | Studio Panel only. An app token is refused |
| `GET /health` | Server monitoring |
| `GET /app/devices` | No screen needs it |

### Fields and headers to stop using

| Do not use | Instead |
| --- | --- |
| `password` in register and login, `hasPassword` | Nothing |
| Profile types `Personal`, `Family` | `Adult`, `Teen`, `Kids` |
| `parental.requirePinForMature`, and its switch "Require PIN for Mature Content" | Nothing. It is always `false` |
| `X-Parental-Pin` on `/play` and `/download` | Nothing. A PIN does not open a blocked title |
| A profile id in other calls | `select` once. The server remembers it for this login |
| A fixed limit of 5 profiles | `maxProfiles` from `GET /app/profiles` |

## 5. Login and sign up

```
Sign up: send-otp → verify-otp → register → profile-setup → Home
Login:   send-otp → verify-otp → login    → Who's Watching → Home
Google:  auth/google → profile-setup when profileSetupRequired is true, else Who's Watching → Home
```

`verify-otp` answers `data.verificationToken` and `data.isNewUser`. Send the token straight on, without another screen:

- `isNewUser: true` → `POST /app/auth/register`
- `isNewUser: false` → `POST /app/auth/login`

```json
{ "verificationToken": "m91eE0nb3IV-…" }
```

- [ ] The token works once. Disable the button while the call runs.
- [ ] The answer has `data.token`, `data.user` and `data.profileSetupRequired`.
- [ ] The code now has **6 digits** (it was 4), by SMS and by email. Draw as many boxes as `otpLength` in the `send-otp` answer says. A 4-digit code is refused with `400 VALIDATION_ERROR`. The Parental PIN stays 4 digits.
- [ ] Mobile OTP works for +91 numbers only. For others offer email.

**Set up your profile:** `POST /app/auth/profile-setup`

```json
{ "avatar": "avatar-1", "fullName": "Anaya", "profileType": "Adult" }
```

## 6. Profiles

| Type | Sees titles rated |
| --- | --- |
| `Kids` | U, U/A 7+ |
| `Teen` | U, U/A 7+, U/A 13+, U/A 16+ |
| `Adult` | Everything |

### `GET /app/profiles`

```json
{
  "success": true,
  "data": {
    "activeProfileId": "6b2e3d6c806487d8fbd4de20",
    "profileSelected": true,
    "maxProfiles": 5,
    "pinConfigured": true,
    "kidsProfileLock": true,
    "items": [
      { "id": "6b2e3d6c806487d8fbd4de12", "name": "Anaya", "avatar": "avatar-1", "avatarUrl": null, "type": "Adult", "maxRating": "A", "isMain": true, "isActive": false, "pinRequired": true },
      { "id": "6b2e3d6c806487d8fbd4de20", "name": "Aarav", "avatar": "avatar-3", "avatarUrl": null, "type": "Kids", "maxRating": "U/A 7+", "isMain": false, "isActive": true, "pinRequired": false }
    ]
  }
}
```

| Field | Use |
| --- | --- |
| `profileSelected` | `false` after every login. Show Who's Watching |
| `activeProfileId` | The profile in use. `null`: it was deleted, show Who's Watching |
| `maxProfiles` | Hide "Add profile" when the list has this many |
| `pinConfigured` | `false`: no PIN yet, offer "Set PIN for Kids & Teens" |
| `kidsProfileLock` | `true`: the PIN lock is working |
| `pinRequired` | `true`: ask for the PIN before selecting this profile |
| `isMain` | Hide Delete |
| `avatarUrl` | The image. When `null`, use the app's own artwork for `avatar` |

### Add, edit, delete

| Call | Body | Answer |
| --- | --- | --- |
| `POST /app/profiles` | `{ "name": "Aarav", "type": "Kids", "avatar": "avatar-3" }` (`avatar` optional) | `201`, the profile |
| `PUT /app/profiles/{id}` | Only what changed: `name`, `type`, `avatar` | `200`, the profile |
| `DELETE /app/profiles/{id}` | None. Ask for confirmation first | `200`. Its My List and history are deleted too |

### Select: `POST /app/profiles/{id}/select`

- [ ] No body. Afterwards clear the caches and reload Home, banners, search, My List, history and notifications.
- [ ] The choice stays after an app restart, for this device only.
- [ ] Save the profile id with each download on the phone, and show only the downloads of the active profile.

## 7. Parental PIN

The PIN keeps Kids and Teen profiles out of the Adult ones.

### When to ask

| Active profile | Action | PIN |
| --- | --- | --- |
| Adult | Anything | No |
| Kids or Teen | Go to Kids or Teen | No |
| Kids or Teen | Add or edit a Kids or Teen profile | No |
| Kids or Teen | Go to an **Adult** profile | **Yes** |
| Kids or Teen | Add an **Adult** profile, make a profile Adult, or edit an Adult one | **Yes** |
| Kids or Teen | Save Parental Controls | **Yes** |
| Kids or Teen | `profile-setup` with type Adult | **Yes** |
| Kids or Teen | Change the email or mobile number (`PUT /app/profile`) | **Yes** |
| Any | Forgot PIN | No |

"Yes" is with `kidsProfileLock: true`. When it is `false`, nothing asks for a PIN, and adding or editing an Adult profile from Kids or Teen answers `403 ADULT_PROFILE_FORBIDDEN`.

The PIN goes in a header:

```http
POST /app/profiles/6b2e3d6c806487d8fbd4de12/select
Authorization: Bearer <token>
X-Parental-Pin: 1234
```

### One helper for all these calls

Write `showPinDialog` yourself: 4 digits, number keyboard, hidden input. It returns the PIN, or `null` when closed.

```dart
/// Makes the call. When the server wants the parental PIN, asks for it and repeats the call.
/// Answers null when the user closes the dialog. Other errors are thrown, PARENTAL_PIN_LOCKED too.
Future<T?> withParentalPin<T>(
  BuildContext context,
  Future<T> Function(Options options) call, {
  bool pinRequired = false,
}) async {
  var ask = pinRequired;
  String? error;
  while (true) {
    String? pin;
    if (ask) {
      if (!context.mounted) return null;
      pin = await showPinDialog(context, error: error); // 4 digits, or null when closed
      if (pin == null) return null;
    }
    try {
      return await call(Options(headers: {if (pin != null) 'X-Parental-Pin': pin}));
    } on DioException catch (e) {
      final data = e.response?.data;
      final code = data is Map ? data['code'] : null;
      if (code != 'PARENTAL_PIN_REQUIRED' && code != 'PARENTAL_PIN_INVALID') rethrow;
      ask = true;
      error = code == 'PARENTAL_PIN_INVALID' ? '${data['message']}' : null;
    }
  }
}
```

Who's Watching uses it like this. Use it in the same way for add profile, edit profile, Parental Controls and Update Information.

```dart
Future<void> selectProfile(BuildContext context, Profile profile) async {
  final done = await withParentalPin(
    context,
    (options) => dio.post('/app/profiles/${profile.id}/select', options: options),
    pinRequired: profile.pinRequired,
  );
  if (done == null) return; // dialog closed: stay in the current profile
  clearCaches(); // home, banners, search, My List, history, notifications
  await loadHome();
}
```

- [ ] Do not save the PIN on the phone. Ask each time.
- [ ] Show a lock icon on profiles with `pinRequired: true`. Load the list again each time the screen opens, because it depends on the active profile.

### Home: "Set PIN for Kids & Teens"

After an Adult profile is set up and `pinConfigured` is `false`, show the dialog and save:

```http
PUT /app/preferences/parental
Authorization: Bearer <token>
Content-Type: application/json

{ "enabled": true, "kidsProfileLock": true, "pin": "1234" }
```

- [ ] Send all three. The lock works only with `enabled: true`.
- [ ] Send `pin` as a string. As a number, `0042` loses its zeros.
- [ ] Load `GET /app/profiles` again afterwards.

### Parental Controls screen

- [ ] Show four things: Parental Controls switch (`enabled`), Allowed Content Rating (`allowedRating`), Kids Profile Lock switch (`kidsProfileLock`), and Set or Change PIN (`pin`).
- [ ] Send only what changed. Send `pin` only when the user typed a new one.
- [ ] When the lock is switched on and `pinSet` is `false`, ask for a new PIN and send both together.
- [ ] In a Kids or Teen profile, the header is the current PIN and `pin` in the body is the new one. An Adult profile sets a new PIN without the old one.

### Forgot PIN

Two calls. They need only the token, no PIN, so they work from a Kids or Teen profile and while the PIN is locked. The code goes to the account's own mobile number or email.

**1. Send the code:** `POST /app/preferences/parental/forgot-pin`

The body is optional. `channel` is `mobile` or `email`; without it the code goes to the mobile number when there is one.

```json
{ "channel": "mobile" }
```
```json
{
  "success": true,
  "message": "We sent a code to +91 ******3210.",
  "data": {
    "channel": "mobile",
    "destination": "+91 ******3210",
    "channels": ["mobile", "email"],
    "otpLength": 6,
    "expiresInSeconds": 300,
    "resendAfterSeconds": 30
  }
}
```

On the development server `data` also has `devOtp`, the code itself.

**2. Set the new PIN:** `POST /app/preferences/parental/reset-pin`

```json
{ "otp": "482136", "pin": "5678" }
```
```json
{
  "success": true,
  "message": "Your Parental PIN has been changed.",
  "data": { "pinConfigured": true, "kidsProfileLock": true }
}
```

- [ ] Add "Forgot PIN?" to the PIN dialog and to Parental Controls. It opens one screen: the code, the new PIN, and the new PIN again.
- [ ] Show `destination` on that screen. When `channels` has both values, add "Send to email instead" (or "Send to mobile instead").
- [ ] Enable Resend after `resendAfterSeconds`. A new code replaces the old one.
- [ ] Send `otp` and `pin` as strings, so that leading zeros stay.
- [ ] Afterwards the old PIN stops working and the 15-minute lock ends. The active profile does not change: the user taps the Adult profile again and enters the new PIN.
- [ ] Show "Forgot PIN?" only when `pinConfigured` is `true`.

### In a Kids or Teen profile, hide

- [ ] The Adult type and the edit button of Adult profiles, when the lock is off
- [ ] Delete on Adult profiles, and Delete Account. **The server does not ask for a PIN there**
- [ ] Subscription, Privacy & Security and Log Out

If the account has no Adult profile (its main profile is Kids or Teen) and no PIN, offer "Set PIN" first. After that an Adult profile can be added with the PIN.

## 8. Banners, company pages and ads

**Banners:** `GET /app/banners`

- [ ] Send the token. Without it the app gets the Adult banners, also in a Kids profile.
- [ ] Load them again after every profile switch. If they are cached, put the profile id in the cache key.
- [ ] An empty list is normal: hide the carousel.
- [ ] On tap, `action.type` is `content` (open the title), `url` (open the link) or `none`.

**Company details:** `GET /app/company` gives `name`, `legalName`, `email`, `phone`, `website`, `address` and `summary`.

- [ ] Hide the line when a value is empty.

**Policy pages:** `GET /app/pages` gives the list (`slug`, `title`, `group`, `updatedAt`). `GET /app/pages/{slug}` also gives `body`, which is plain text.

- [ ] Build the menu from the list. Do not write page names in the app: the admin can add, rename and hide pages.
- [ ] `404 PAGE_NOT_FOUND`: the page was hidden. Load the list again.

**Ads:** `GET /app/ads?platform=android` (or `ios`)

```json
{ "id": "6b2f5d895797219bb92d3aa0", "name": "Home banner", "platform": "android", "format": "banner", "placement": "home", "unitId": "ca-app-pub-1234567890123456/1234567890" }
```

- [ ] `format`: `banner`, `interstitial`, `rewarded`, `native`, `app_open`. `placement`: `home`, `title`, `player`, `search`, `downloads`, `other`. Skip values the app does not know.
- [ ] No unit for a place means no ad and no empty space.
- [ ] The AdMob App ID stays in `AndroidManifest.xml` and `Info.plist`. Use Google's test units in debug builds.

## 9. Errors

| Status and code | When | App |
| --- | --- | --- |
| `401 TOKEN_EXPIRED` | The token is old | Refresh, repeat the call |
| `401 REFRESH_TOKEN_REQUIRED`, `401 REFRESH_TOKEN_INVALID` | The login has ended | Login screen |
| `401 VERIFICATION_EXPIRED` | `verificationToken` used twice or older than 10 minutes | Send a new OTP |
| `429 OTP_RESEND_TOO_SOON`, `429 OTP_TOO_MANY_ATTEMPTS` | Too fast, or too many wrong codes | Show `message` |
| `503 OTP_DELIVERY_NOT_CONFIGURED`, `503 OTP_DELIVERY_FAILED` | The code could not be sent | Show `message`, offer email |
| `403 PROFILE_REQUIRED` | The selected profile was deleted | Who's Watching |
| `404 PROFILE_NOT_FOUND` | The profile no longer exists | Load the list again |
| `400 PROFILE_LIMIT_REACHED` | Too many profiles for the plan | Show `message` |
| `400 MAIN_PROFILE_REQUIRED` | Deleting the main profile | Hide Delete for it |
| `403 PARENTAL_PIN_REQUIRED` | The PIN header is missing | The helper opens the dialog |
| `403 PARENTAL_PIN_INVALID` | Wrong PIN | The helper asks again |
| `429 PARENTAL_PIN_LOCKED` | 5 wrong tries. Locked for 15 minutes on all devices | Close the dialog, show the time from `details.retryAfterSeconds` |
| `403 ADULT_PROFILE_FORBIDDEN` | Kids or Teen wants an Adult profile, lock off | Show `message` |
| `400 PARENTAL_PIN_NOT_SET` | The lock was switched on, or Forgot PIN was used, without a PIN | Ask for a new PIN |
| `400 INVALID_PIN_FORMAT` | The new PIN is not 4 digits | Show `message` |
| `400 OTP_INVALID` | Wrong Forgot PIN code | Show `message`; `details.attemptsRemaining` |
| `400 OTP_EXPIRED`, `404 OTP_NOT_FOUND` | The code is older than 5 minutes, already used or replaced | Offer Resend |
| `400 OTP_CHANNEL_UNAVAILABLE` | The account has no such email or mobile number | Use a value from `channels` |
| `404 CONTENT_NOT_FOUND` | The title is not for this profile, or is gone | "This title is not available on this profile" |
| `403 CONTENT_RESTRICTED` | Above the allowed rating | Show `message` |
| `403 SUBSCRIPTION_REQUIRED` | Needs a plan | Plans screen |

## 10. Test before release

1. Sign up and log in with an OTP. No password is asked anywhere.
2. New account, Adult profile: "Set PIN" opens on Home. Close it, add a Kids and a Teen profile. No PIN is asked.
3. In the Kids profile the Adult type is not offered, and Home, search and banners show kids content only.
4. Go back to Adult and set the PIN 1234. Switch Adult → Kids → Teen → Kids: no PIN is asked.
5. Kids → Adult: 9999 shows "Incorrect PIN." and asks again, 1234 opens the profile.
6. In the Kids profile, add an Adult profile, and switch the lock off in Parental Controls: both ask for the PIN.
7. Enter a wrong PIN 6 times: the sixth shows how long to wait.
8. In the Kids profile tap an Adult profile, then "Forgot PIN?". Enter the code and the PIN 5678. 1234 is refused, 5678 opens the Adult profile.
9. My List and history are different in each profile.
10. Hide a policy page in the Studio Panel: it is gone from the app's menu.
