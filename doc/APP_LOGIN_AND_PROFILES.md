# App update: login without a password, and profiles

What to change in the Nexuno mobile app (Flutter) for the new backend. All paths start with the base URL, for example `https://api.nexuno.io/api`.

1. **Passwords are gone.** The OTP, or Continue with Google, signs the user in.
2. **Profiles are new.** One account has up to 5 profiles ("Who's watching?"). Each is **Kids**, **Teen** or **Adult**, and the server only sends titles that profile may see.

| Profile type | Gets titles rated | Does not get |
| --- | --- | --- |
| `Kids` | U, U/A 7+ | U/A 13+, U/A 16+, A |
| `Teen` | U, U/A 7+, U/A 13+, U/A 16+ | A (18+) |
| `Adult` | Everything | – |

The app does not filter anything itself. It selects a profile once, and the existing APIs then answer for that profile.

> A parental PIN can protect the Adult profiles from the Kids and Teen ones. The rules, fields and errors are in [APP_UPDATE_BANNERS_AND_PIN.md](./APP_UPDATE_BANNERS_AND_PIN.md).

## Checklist

**Remove**
- [ ] Create Password, Enter Password, Forgot Password and Reset Password screens
- [ ] My Space → Privacy & Security → Change Password
- [ ] Calls to `POST /app/auth/reset-password` and `POST /app/auth/change-password` (they now answer `404`)
- [ ] `hasPassword` in the user model (it is no longer sent)

**Change**
- [ ] After Verify OTP, call `register` or `login` straight away, without another screen
- [ ] "Set up your profile": the Profile Type options are now `Adult`, `Teen`, `Kids` (before: Personal, Family, Kids)
- [ ] `user.profile.type` now comes back as `Adult`, `Teen` or `Kids`. Old `Personal` and `Family` accounts come back as `Adult`. Update any enum or dropdown that expects the old values.
- [ ] Send the token with `GET /app/banners` too
- [ ] Handle the new error `403 PROFILE_REQUIRED` in the HTTP interceptor

**Add**
- [ ] "Who's watching?" screen
- [ ] Add / edit / delete profile
- [ ] Switch Profile in My Space

## 1. Login and sign up

```
Sign up: send-otp → verify-otp → register → profile-setup → Home
Login:   send-otp → verify-otp → login    → Who's watching? → Home
Google:  auth/google → profile-setup (if profileSetupRequired) or Who's watching? → Home
```

The requests of `send-otp` and `auth/google` are unchanged. The code from `send-otp` now has **6 digits** (it was 4): draw as many boxes as `otpLength` in its answer says.

**Verify OTP**: `POST /app/auth/verify-otp`

```json
{ "countryCode": "+91", "mobile": "9876543210", "otp": "007519" }
```
```json
{
  "success": true,
  "message": "Code verified.",
  "data": { "verificationToken": "m91eE0nb3IV-…", "expiresInSeconds": 600, "purpose": "signup", "isNewUser": true }
}
```

**Then, straight away**, send only the `verificationToken`:

- `isNewUser: true` → `POST /app/auth/register` (answers `201`)
- `isNewUser: false` → `POST /app/auth/login` (answers `200`)

```json
{ "verificationToken": "m91eE0nb3IV-…", "fcmToken": "…", "platform": "android", "deviceId": "…" }
```

`fcmToken`, `platform` and `deviceId` are optional, as before. The answer is the same for both:

```json
{
  "success": true,
  "message": "Your account has been created.",
  "data": {
    "token": "eyJhbGciOi…",
    "tokenType": "Bearer",
    "expiresAt": "2027-01-01T09:54:52.627Z",
    "profileSetupRequired": true,
    "user": {
      "id": "6b2e3d6c806487d8fbd4de12",
      "accountId": "BHY-746383",
      "fullName": "Anaya Sharma",
      "email": null,
      "countryCode": "+91",
      "mobile": "9876543210",
      "country": "India",
      "profile": { "name": "Anaya Sharma", "avatar": null, "avatarUrl": null, "type": "Adult", "dateOfBirth": null },
      "profileSetupRequired": true,
      "googleLinked": false,
      "createdAt": "2026-12-25T09:54:52.624Z",
      "lastLoginAt": "2026-12-25T09:54:52.624Z"
    }
  }
}
```

- The refresh token is still the HttpOnly cookie `bhiyu_refresh_token`. Nothing changes there.
- A `verificationToken` works once. Disable the button while the call runs; a second call answers `401 VERIFICATION_EXPIRED`.
- **Mobile codes now arrive by SMS**, on Indian (+91) numbers. The request is unchanged. For other countries `send-otp` answers `503 OTP_DELIVERY_NOT_CONFIGURED`: show `message` and offer email. If the SMS could not be sent it answers `503 OTP_DELIVERY_FAILED`, and the user can tap Resend at once.
- **New limit:** after 10 wrong codes in an hour, `send-otp` answers `429 OTP_TOO_MANY_ATTEMPTS`. Show `message`; `details.retryAfterSeconds` says how long to wait.

Example (dio):

```dart
Future<Session> verifyAndSignIn(Map<String, dynamic> contact, String otp) async {
  final verified = await dio.post('/app/auth/verify-otp', data: {...contact, 'otp': otp});
  final data = verified.data['data'];
  final path = data['isNewUser'] == true ? '/app/auth/register' : '/app/auth/login';
  final res = await dio.post(path, data: {'verificationToken': data['verificationToken']});
  return Session.fromJson(res.data['data']);
}
```

## 2. Set up your profile

`POST /app/auth/profile-setup` sets the **main profile**. Only the types changed:

```json
{ "avatar": "avatar-1", "fullName": "Anaya", "profileType": "Adult" }
```

If the user picks `Kids` here, the whole account gets kids content until another profile is added and selected.

## 3. Profiles

All calls need `Authorization: Bearer <token>`.

### Who's watching: `GET /app/profiles`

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
| `activeProfileId` | Profile this device is watching with. `null`: it was deleted, so show "Who's watching?" |
| `profileSelected` | `false` after every sign-in until one is selected. Show "Who's watching?" while it is `false` |
| `maxProfiles` | Hide "Add profile" when `items` has this many |
| `pinConfigured`, `kidsProfileLock` | Does the account have a parental PIN, and is the lock on |
| `pinRequired` | Ask for the PIN before selecting this profile |
| `isMain` | Made at sign up. Hide Delete for it |
| `avatarUrl` | Image to show. When it is `null`, use the built-in artwork for `avatar` (`avatar-1` … `avatar-6`) |

If the account has one profile, you can skip the screen and go to Home: the main profile is used until another is selected.

### Select: `POST /app/profiles/{id}/select`

No body. The answer is the profile, with `isActive: true`. When the item has `pinRequired: true`, send the PIN in the `X-Parental-Pin` header.

The choice is kept on the server for this login. Do not send a profile id in other calls. It survives an app restart and Refresh Token, and other devices are not affected.

After it succeeds, **clear cached data and reload** Home, categories, banners, search, My List, Continue Watching, Watch History and notifications.

### Add: `POST /app/profiles` (answers `201`)

```json
{ "name": "Aarav", "type": "Kids", "avatar": "avatar-3" }
```

`name` and `type` are required. `avatar` is optional: an `id` from `GET /app/avatars`, or `avatar-1` … `avatar-6`. A Kids or Teen profile cannot add or edit an Adult one without the PIN.

### Edit: `PUT /app/profiles/{id}`

Send only what changed: `name`, `type`, `avatar`. It works for the main profile too.

### Delete: `DELETE /app/profiles/{id}`

Also deletes the My List and history of that profile. Ask for confirmation first.

No request body. Send only the token:

```
DELETE /app/profiles/6b2e3d6c806487d8fbd4de20
Authorization: Bearer <token>
```
```json
{ "success": true, "message": "The profile has been deleted." }
```

The main profile (`isMain: true`) cannot be deleted: `400 MAIN_PROFILE_REQUIRED`. Afterwards reload `GET /app/profiles`. If the deleted profile was the active one, `activeProfileId` is `null`: open "Who's watching?".

### Delete the whole account: `DELETE /app/account`

My Space → Privacy & Security → Delete Account. No request body, only the token.

```json
{ "success": true, "message": "Your account has been deleted." }
```

This is permanent. It deletes the account with all its profiles, My List and history, signs out every device and cancels an active plan without a refund. Say so in the confirmation dialog. Afterwards clear the saved token and open the login screen; the old token answers `401`.

## 4. What changes in the existing APIs

The request and response shapes are the same. These now answer for the selected profile:

| API | In a Kids or Teen profile |
| --- | --- |
| `/app/content`, `/app/contents`, `/app/search`, `/contents/{id}/similar` | Only titles the profile may see. Titles without an age rating are left out |
| `/app/categories` and the tabs in `/app/content` | Only categories that have something to show |
| `/app/contents/{id}`, `/episodes`, `/play`, `/download` | `404 CONTENT_NOT_FOUND` for other titles, also from a deep link or a push. Show "This title is not available on this profile" |
| `/app/banners` (send the token) | Only the banners chosen for this profile type in the Studio Panel. Load them again after a profile is selected; an empty list means no carousel |
| `/app/notifications` | No notifications about titles it may not see |
| `/app/watchlist`, `/app/watch-history`, Continue Watching | Each profile has its own. Existing lists and history belong to the main profile |

In a Kids profile, hide Subscription, Privacy & Security and Log Out, so that a child does not change the account by mistake.

Shared by the whole account: plan and billing, playback, language and notification settings, Parental Controls, and push notifications.

Two things only the app can do:

- **Downloads** are stored on the phone. Save the profile id with each download, show only those of the active profile in My Downloads, and delete them with the profile.
- **Push notifications** go to every device of the account, whichever profile is in use. While a Kids profile is active, do not show pushes that arrive in the app.

`GET /app/profile` is the account and its main profile. For the name and avatar at the top of My Space, use the item with `isActive: true` from `GET /app/profiles`.

## 5. Error codes

| Status and code | When | App |
| --- | --- | --- |
| `403 PROFILE_REQUIRED` | The selected profile was deleted on another device | Open "Who's watching?" |
| `400 PROFILE_LIMIT_REACHED` | Already 5 profiles | Show `message` |
| `400 PROFILE_TYPE_INVALID` | `type` is not Kids, Teen or Adult | Fix the value sent |
| `400 AVATAR_NOT_FOUND` | The avatar was removed | Reload the avatars |
| `400 MAIN_PROFILE_REQUIRED` | Deleting the main profile | Hide Delete for it |
| `404 PROFILE_NOT_FOUND` | The profile no longer exists | Reload the profiles |
| `403 PARENTAL_PIN_REQUIRED`, `403 PARENTAL_PIN_INVALID`, `429 PARENTAL_PIN_LOCKED`, `403 ADULT_PROFILE_FORBIDDEN` | A Kids or Teen profile wants an Adult one | See [the PIN rules](./APP_UPDATE_BANNERS_AND_PIN.md#errors) |
| `401 VERIFICATION_EXPIRED` | `verificationToken` used twice, or older than 10 minutes | Send a new OTP |
| `503 OTP_DELIVERY_NOT_CONFIGURED` | No codes to this number (not +91) | Show `message`, offer email |
| `503 OTP_DELIVERY_FAILED` | The SMS or email could not be sent | Show `message`, let the user resend at once |
| `429 OTP_TOO_MANY_ATTEMPTS` | 5 wrong tries on one code, or 10 in an hour | Show `message` |

Try every call in Swagger (`/api/docs`, tags **User Auth** and **Profiles**) or with [`bhiyu-user-app.postman.json`](./bhiyu-user-app.postman.json), folder "03. Profiles".
