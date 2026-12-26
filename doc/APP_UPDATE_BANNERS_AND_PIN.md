# App update: parental PIN rules, and banners per profile

Two changes for the Nexuno mobile app (Flutter). Paths start with the base URL, for example `https://api.nexuno.io/api`.

1. **The parental PIN is back, with new rules** (26 December 2026). It is asked only when a Kids or Teen profile goes to an Adult profile, or creates or changes one. The version of this page from 25 December said to remove the PIN; that no longer applies.
2. **Banners are chosen per profile type.** The Studio Panel now sets whether a banner is for Kids, Teen or Adult, and `GET /app/banners` answers for the active profile.

## 1. Parental PIN

### Is a PIN set? `GET /app/profiles`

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
| `pinConfigured` | `false`: the account has no PIN. Offer "Set PIN for Kids & Teens" on Home after an Adult profile is set up |
| `kidsProfileLock` | `true`: the lock works. It needs Parental Controls on, the lock on and a PIN |
| `pinRequired` | Ask for the PIN before selecting this profile. Load the list again after every switch, because it depends on the active profile |

### Set the PIN: `PUT /app/preferences/parental`

```json
{ "enabled": true, "kidsProfileLock": true, "pin": "1234" }
```

- Send `enabled: true` together with the lock. With Parental Controls off, the lock does not work.
- `pin` is a string of 4 digits, so that `"0042"` keeps its zeros. Leave it out, or send it empty, to keep the saved one.
- The answer has all preferences, with `parental.kidsProfileLock` and `parental.pinSet`. The PIN itself is never returned.
- `requirePinForMature` is always `false`. A PIN does not open titles above the allowed rating: `/play` and `/download` answer `403 CONTENT_RESTRICTED`.

**While the lock is on, a Kids or Teen profile must send the current PIN in `X-Parental-Pin` to change anything on this screen.** Otherwise a child could switch the lock off. An Adult profile needs no PIN here, also to set a new one.

### Switch: `POST /app/profiles/{id}/select`

| From | To | PIN |
| --- | --- | --- |
| Adult | any | No |
| Kids or Teen | Kids or Teen | No |
| Kids or Teen | Adult | **Yes**, with `kidsProfileLock: true` |

```http
POST /app/profiles/6b2e3d6c806487d8fbd4de12/select
Authorization: Bearer <token>
X-Parental-Pin: 1234
```

If the active profile was deleted (`activeProfileId: null`), an Adult profile needs the PIN too.

### Create and edit: `POST /app/profiles`, `PUT /app/profiles/{id}`

| Active profile | Can create and edit | An Adult profile |
| --- | --- | --- |
| Adult | Adult, Teen, Kids | Yes |
| Kids or Teen, lock off | Teen, Kids | `403 ADULT_PROFILE_FORBIDDEN` |
| Kids or Teen, lock on | Teen, Kids | With the PIN in `X-Parental-Pin` |

"An Adult profile" means creating one, changing a Kids or Teen profile to Adult, and any edit of an existing Adult profile, its name and avatar included. In a Kids or Teen profile with the lock off, hide the Adult option and the edit button of Adult profiles.

`POST /app/auth/profile-setup` with `profileType: "Adult"` also needs the PIN when it is sent from a Kids or Teen profile with the lock on. After a normal sign-up it does not.

**An account whose main profile is Kids or Teen** has no Adult profile to start from. To add the first one, set the PIN from the profile it has (this works while the account has no PIN), then send `POST /app/profiles` with the `X-Parental-Pin` header.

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

With the lock on, a Kids or Teen profile also needs the PIN to change the email or mobile number in `PUT /app/profile`, because the code goes there.

### Errors

| Status and code | `message` | App |
| --- | --- | --- |
| `403 PARENTAL_PIN_REQUIRED` | "Enter your Parental PIN to continue." or "Parental PIN is required to create or modify an Adult profile." | Open the PIN dialog, then send the same call with the header |
| `403 PARENTAL_PIN_INVALID` | "Incorrect PIN." | Clear the field and ask again |
| `429 PARENTAL_PIN_LOCKED` | "Too many incorrect PIN attempts. Try again later." | Show how long: `details.retryAfterSeconds` |
| `403 ADULT_PROFILE_FORBIDDEN` | "Kids and Teen profiles cannot create an Adult profile." or "… cannot change an Adult profile." | Show `message` |
| `400 PARENTAL_PIN_NOT_SET` | "Set a 4-digit Parental PIN first." | The lock was switched on without a PIN: ask for one |
| `400 INVALID_PIN_FORMAT` | "Enter a 4-digit PIN." | Show `message` |
| `400 OTP_INVALID`, `400 OTP_EXPIRED`, `404 OTP_NOT_FOUND`, `429 OTP_TOO_MANY_ATTEMPTS` | About the Forgot PIN code | Show `message`, offer Resend |

The first 5 wrong tries answer `PARENTAL_PIN_INVALID`. After that every try, also with the right PIN, answers `429` for 15 minutes, on all devices of the account. A correct PIN starts the count again.

```json
{ "success": false, "message": "Too many incorrect PIN attempts. Try again later.", "code": "PARENTAL_PIN_LOCKED", "details": { "retryAfterSeconds": 840 } }
```

**PINs from before 25 December** are not used any more. Those accounts have `pinConfigured: false` until a new PIN is set.

```dart
Future<void> selectProfile(Profile profile, {String? pin}) async {
  await dio.post(
    '/app/profiles/${profile.id}/select',
    options: Options(headers: {if (pin != null) 'X-Parental-Pin': pin}),
  );
  clearCaches();   // home, banners, search, My List, history, notifications
  await loadHome(); // calls GET /app/banners and GET /app/content with the token
}
```

## 2. Banners per profile

`GET /app/banners` has the same response as before. Only the list changes:

| Active profile | Gets |
| --- | --- |
| Kids | Banners marked **Kids** in the Studio Panel |
| Teen | Banners marked **Teen** |
| Adult, or no token | Banners marked **Adult** |

One banner can be marked for several types. A banner that opens a title above the profile's age rating is left out, even if it was marked for that type. The app does not filter anything.

- [ ] Send `Authorization: Bearer <token>` with `GET /app/banners`. Without it the app gets the Adult banners, also in a Kids profile.
- [ ] Load the banners again after `POST /app/profiles/{id}/select`, and do not show the previous profile's banners while they load.
- [ ] If banners are cached, use the profile id in the cache key.
- [ ] When `data` is an empty list, hide the carousel. That is normal when no banner is marked for the profile type.

```json
{
  "success": true,
  "data": [
    {
      "id": "675b0c2e9f1b2c3d4e5f6a01",
      "title": "Weekend premiere",
      "headline": "Watch Tiranga now",
      "imageUrl": "https://api.nexuno.io/api/media/banners/675b0c2e9f1b2c3d4e5f6a01",
      "action": { "type": "content", "contentId": "675a0f1e9f1b2c3d4e5f6a10", "slug": "tiranga", "contentType": "film", "title": "Tiranga" }
    }
  ]
}
```

A tap works as before: `content` opens the title, `url` opens the link, `none` does nothing.

```dart
Future<List<AppBanner>> fetchBanners() async {
  final res = await dio.get('/app/banners'); // the interceptor adds the token
  return (res.data['data'] as List).map((e) => AppBanner.fromJson(e)).toList();
}
```

Errors: `401 TOKEN_EXPIRED` (refresh the token and repeat the call) and `403 PROFILE_REQUIRED` (the selected profile was deleted: open "Who's watching?").

## Check it

1. On a new account, in the Adult profile: `pinConfigured` is `false`. Add a Kids and a Teen profile. No PIN is asked.
2. Set the PIN 1234. Switch Adult → Kids → Teen → Kids. No PIN is asked.
3. Kids → Adult: the PIN dialog opens. A wrong PIN shows "Incorrect PIN.", 1234 opens the profile.
4. In the Kids profile, add an Adult profile, and switch the lock off in Parental Controls: both ask for the PIN.
5. Enter a wrong PIN 6 times: the sixth shows how long to wait.
6. In the Studio Panel, open Banners and add one banner for Kids, one for Teen and one for Adult.
7. In the app, switch between the three profiles. Each shows its own banner straight away.
8. Set that Kids banner to Draft, open the Kids profile again: no carousel, and no empty space.
