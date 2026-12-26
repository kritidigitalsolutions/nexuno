# App update: company details, text pages, ads and plan details from the Studio Panel

For the Nexuno mobile app (Flutter). Paths start with the base URL, for example `https://api.nexuno.io/api`. Nothing that exists today changes its shape, so installed versions keep working; this adds three APIs and a few fields.

| New | What for |
| --- | --- |
| `GET /app/company` | Company name, contact details and summary |
| `GET /app/pages`, `GET /app/pages/{slug}` | About, Privacy Policy, Refund Policy and other text pages |
| `GET /app/ads` | Google AdMob units that are switched on |

These need no token. The admin edits all of them in the Studio Panel, so do not keep this text or these ids in the app.

## 1. Company details

`GET /app/company`

```json
{
  "success": true,
  "data": {
    "name": "Nexuno",
    "legalName": "Nexuno Entertainment Private Limited",
    "email": "help@nexuno.example",
    "phone": "",
    "website": "https://nexuno.example",
    "address": "",
    "summary": "Films and series from across India, in one app."
  }
}
```

A value that is not filled in is an empty string: hide that line.

- [ ] Show it on About / Contact us. Open `email` with `mailto:`, `phone` with `tel:` and `website` in the browser.
- [ ] `supportEmail` in `GET /app/help-support` is now this same email. Use it as before.

## 2. Text pages

`GET /app/pages` lists the published pages, in the order to show them. `?group=legal` gives the policies, `?group=info` the others.

```json
{
  "success": true,
  "data": [
    { "slug": "terms", "title": "Terms & Conditions", "group": "legal", "updatedAt": "2026-12-26T06:24:23.513Z" },
    { "slug": "about", "title": "About Nexuno", "group": "info", "updatedAt": "2026-12-26T06:24:09.358Z" },
    { "slug": "refund-policy", "title": "Refund Policy", "group": "legal", "updatedAt": "2026-12-26T06:24:23.248Z" }
  ]
}
```

`GET /app/pages/refund-policy` gives one page with its text:

```json
{
  "success": true,
  "data": {
    "slug": "refund-policy",
    "title": "Refund Policy",
    "group": "legal",
    "updatedAt": "2026-12-26T06:24:23.248Z",
    "body": "Plans are billed once.\n\nRefunds take 5 to 7 working days."
  }
}
```

`body` is plain text. An empty line starts a new paragraph. It has no HTML or Markdown.

- [ ] Build the list of policies in My Space from `GET /app/pages`. Do not hard-code the names: the admin can add, rename, hide and delete pages.
- [ ] Open a page by its `slug`. The slug stays the same when the title changes.
- [ ] `404 PAGE_NOT_FOUND` means the page was hidden or deleted: say so and load the list again.
- [ ] `GET /app/terms-and-conditions` still works and gives the sections separately. `terms` in this list is the same text.

## 3. Ads

`GET /app/ads?platform=android` (or `ios`) lists the ad units that are on:

```json
{
  "success": true,
  "data": [
    {
      "id": "6b2f5d895797219bb92d3aa0",
      "name": "Home banner",
      "platform": "android",
      "format": "banner",
      "placement": "home",
      "unitId": "ca-app-pub-1234567890123456/1234567890"
    }
  ]
}
```

| Field | Values |
| --- | --- |
| `format` | `banner`, `interstitial`, `rewarded`, `native`, `app_open` |
| `placement` | `home`, `title`, `player`, `search`, `downloads`, `other` |

- [ ] Load the list when the app starts. For each place in the app, use the unit with that `placement` and a `format` you support there.
- [ ] No unit for a place, or an empty list, means no ad there. Leave no empty space.
- [ ] Skip a `format` or `placement` the app does not know.
- [ ] The AdMob **App ID** stays in `AndroidManifest.xml` / `Info.plist`. Only the ad unit ids come from the API.
- [ ] In debug builds use Google's test ad unit ids.

```dart
Future<List<AdUnit>> fetchAds() async {
  final res = await dio.get('/app/ads', queryParameters: {'platform': Platform.isIOS ? 'ios' : 'android'});
  return (res.data['data'] as List).map((e) => AdUnit.fromJson(e)).toList();
}
```

## 4. New fields in APIs you already use

**Plans** (`GET /app/plans`, and `plan` wherever a plan is returned)

| Field | Meaning |
| --- | --- |
| `maxProfiles` | How many profiles the plan allows, 1 to 5 |
| `icon` | Card icon: `star`, `film`, `layers`, `member`, or empty for your default |
| `accentColor` | Card colour such as `#3b82f6`, or empty for your default |

**Profiles** (`GET /app/profiles`): `maxProfiles` now follows the active plan. Hide "Add profile" when the list has that many. Do not use a fixed 5. Adding one more answers `PROFILE_LIMIT_REACHED`: show its `message`.

**Preferences** (`GET /app/preferences`): the starting values now come from Studio Panel → Settings. Show what the API answers and keep no default values of your own. What the viewer chose always wins.

**Watch time**: the Studio Panel counts watch hours from `PUT /app/watch-history/{contentId}`. Send the position about every 15 seconds during playback, and once more on pause and when the player closes.

## Check it

1. In the Studio Panel open Legal Policies, add "Refund Policy" and switch it on. It appears in the app's list. Switch it off: it is gone.
2. Change the support email under Company Info. Help & Support in the app shows the new one.
3. Add an Android banner for Home under Google AdMob and switch it on. The ad shows on Home. Switch it off and restart the app: no ad and no empty space.
4. Set "Max profiles" of a plan to 2. A viewer on that plan cannot add a third profile.
