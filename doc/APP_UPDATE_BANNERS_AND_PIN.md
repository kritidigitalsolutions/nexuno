# App update: no parental PIN, and banners per profile

Two changes for the Nexuno mobile app (Flutter). Paths start with the base URL, for example `https://api.nexuno.io/api`. This replaces what [APP_LOGIN_AND_PROFILES.md](./APP_LOGIN_AND_PROFILES.md) said about the PIN before 25 December 2026.

1. **The parental PIN is gone.** Nothing asks for a PIN any more, and any profile can be selected at any time.
2. **Banners are chosen per profile type.** The Studio Panel now sets whether a banner is for Kids, Teen or Adult, and `GET /app/banners` answers for the active profile.

## 1. Remove the PIN

**Who's Watching**

- [ ] Remove the "Enable Kids Profile Lock?" dialog (Later / Set PIN) that opens after a Kids or Teen profile is added. After `POST /app/profiles` succeeds, close the form and reload the profile list.
- [ ] Remove the PIN dialog when switching profiles. Call `POST /app/profiles/{id}/select` directly.
- [ ] Stop reading `pinRequired`. It is always `false`.

**Parental Controls**

- [ ] Remove the "Require PIN for Mature Content" switch
- [ ] Remove the "Kids Profile Lock" switch
- [ ] Remove the "Parental PIN" section (PIN field and "Save Parental PIN")
- [ ] Keep the "Parental Controls" switch and "Allowed Content Rating". Save them with a normal Save button, or as soon as they change.

**Everywhere**

- [ ] Remove the `X-Parental-Pin` header
- [ ] Remove the handling of `PARENTAL_PIN_REQUIRED`, `PARENTAL_PIN_INVALID`, `PARENTAL_PIN_LOCKED`, `PARENTAL_PIN_NOT_SET` and `INVALID_PIN_FORMAT`. The server no longer sends them.

Parental Controls now saves two fields. Send only what changed:

```json
PUT /app/preferences/parental
{ "enabled": true, "allowedRating": "U/A 13+" }
```

The answer has all preferences. Read only `enabled` and `allowedRating` from `parental`:

```json
"parental": { "enabled": true, "allowedRating": "U/A 13+", "requirePinForMature": false, "kidsProfileLock": false, "pinSet": false }
```

`requirePinForMature`, `kidsProfileLock` and `pinSet` are always `false`. They are only there so that installed versions of the app do not crash. Remove them from the model.

With Parental Controls on, a title above the allowed rating does not play for any profile. `/play` and `/download` answer `403 CONTENT_RESTRICTED`: show `message` and a button to Parental Controls.

Versions already on phones keep working. They still show the old dialog, but a PIN set there does nothing.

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
Future<void> selectProfile(Profile profile) async {
  await dio.post('/app/profiles/${profile.id}/select');
  clearCaches();   // home, banners, search, My List, history, notifications
  await loadHome(); // calls GET /app/banners and GET /app/content with the token
}

Future<List<AppBanner>> fetchBanners() async {
  final res = await dio.get('/app/banners'); // the interceptor adds the token
  return (res.data['data'] as List).map((e) => AppBanner.fromJson(e)).toList();
}
```

Errors: `401 TOKEN_EXPIRED` (refresh the token and repeat the call) and `403 PROFILE_REQUIRED` (the selected profile was deleted: open "Who's watching?").

## Check it

1. Add a Kids profile and a Teen profile. No dialog about a PIN opens.
2. Switch Kids → Adult → Teen. No PIN is asked.
3. In the Studio Panel, open Banners and add one banner for Kids, one for Teen and one for Adult.
4. In the app, switch between the three profiles. Each shows its own banner straight away.
5. Set that Kids banner to Draft, open the Kids profile again: no carousel, and no empty space.
