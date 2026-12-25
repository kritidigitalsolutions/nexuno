# Nexuno Studio

Run `npm start` in this folder and open **Content Library → Upload content**. **Load demo title** fills the editor with test assets.

When a backend address is known (`REACT_APP_STUDIO_API_URL`, `REACT_APP_API_BASE_URL`, or `http://localhost:8080/api` while running on localhost), the **Content Library** lists, saves and deletes the titles in the backend database (`/api/admin/titles`), asks once for the backend admin sign-in, and uploads local files through `POST /api/admin/uploads` when a title is saved. Only without a backend address does it show the HLS and MP4 demo titles stored in this browser.

**Push Notifications** sends from the backend: **Send push** publishes the notification in the app's Notifications screen and pushes it (FCM) to the chosen audience's devices; **Push Notification Records** shows the delivery result and can send a published notification again.

## Uploading media

- **CDN URL** attaches a direct file URL or HLS playlist. Choose **HLS stream** for playlist URLs without a `.m3u8` extension. HLS playlists, segments, encryption keys where applicable, and remote subtitles must be accessible to the browser. Cross-origin HLS requests and subtitle playback require appropriate CORS headers.
- **Local device** opens or accepts a dropped MP4, WebM, supported image, or WebVTT file according to the media slot. The preview opens immediately. Saving the title stores the original file in IndexedDB, subject to browser quota. Keep the same browser profile and origin to reopen it.
- **Cloud upload** sends a selected file directly to an HTTPS signed PUT endpoint. Create a short-lived URL for the intended object and paste a separate URL that can read the uploaded media. For Azure Blob, select **Azure Blob SAS (BlockBlob)**. Allow the admin origin to make PUT requests and use the required headers in the bucket CORS configuration. Match the signed Content-Type header. The catalog stores the read URL after a successful transfer. Upload URLs remain in memory during editing. Each cloud transfer uploads one file. For HLS, upload the packaged playlist and segments using your video pipeline and attach the playlist through **CDN URL**.

## Catalog behavior

A draft needs a title. A release also requires its genre, synopsis, release date, age rating, playable video source, poster, banner, and thumbnail. A series uses season and episode numbers, names, runtimes, and episode videos. A scheduled record requires a future date and time. Trailer, teaser, title logo, episode artwork, and subtitle tracks are optional.

The catalog is a browser-local demo. Scheduling, access tiers, and territories are saved as metadata. A production OTT service needs a shared catalog, admin authentication, and a publishing service that applies those settings.

Public samples come from [Mux's HLS test streams](https://test-streams.mux.dev/) and [MDN's video examples](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video). Big Buck Bunny is a Blender Foundation open movie.

## Admin sections

- **Categories** controls app browse labels, sort order, and visibility. Visible categories can be assigned in the title editor.
- **Users** and **Subscribed Users** work on the backend's real accounts (backend sign-in required). **Users** has View (profiles, watchlist, watch history, payments, devices and sign-ins, app settings), Edit (contact details, profile names and types, language, plan, status), Block and Delete. Delete is permanent.
- **Subscriptions** manages the plans and their features.
- **Company Info** edits the company profile and keeps About, Terms, Privacy, Refund & Cancellation, and Subscription Policy copy separately editable and previewable.
- **Notifications**, **Help & Support**, and **Settings** manage demo inbox announcements, support requests, FAQs, and the app's default preferences.

Demo changes persist in the same browser profile. Live payments, push delivery, support messaging, and viewer app synchronization require backend services.

## Frontend architecture

```text
src/
├── app/                       Application shell, navigation and workspace data
├── features/
│   ├── catalog/                Title editor, catalog repository, and media workflows
│   ├── management/             Admin pages, form components, and record repository
│   ├── preferences/            Profile repository and browser theme preferences
│   └── reporting/              Dashboard, audience, and analytics repositories
├── shared/
│   ├── api/                    HTTP client and normalized API errors
│   ├── lib/                    Shared formatting
│   ├── styles/                 Theme and shared UI styles
│   └── ui/                     Shared icon component
└── index.js                   React entry point
```

Route and shell code live under `app/`. Feature UI calls its repository through the workspace hook or a feature page. Repository modules own API URLs and request bodies. Demo fixtures and persistence code live separately from UI and use the existing browser keys. Imports between features use paths rooted at `src`, such as `shared/api/client`, while files inside a feature can use relative imports.

## Backend integration

Copy [`.env.example`](.env.example) to `.env.local`, set `REACT_APP_API_BASE_URL`, and restart the dev server. For a same-origin deployment, use a prefix such as `/api`. A separate API origin needs credentialed CORS for the admin origin. The shared [HTTP client](src/shared/api/client.js) sends the browser session cookie. Implement session authentication, authorization, and CSRF protection on the server. CRA environment variables are embedded in the client bundle, so keep secrets on the server.

A blank base URL enables the localhost development demo. The admin panel requires sign-in before any page loads. On localhost that is the demo sign-in; in a production build with a backend address it is the backend's admin session (`src/features/auth/adminSession.js`). Direct links return to the requested page after sign-in, and logout clears the session across tabs on the same origin. The browser-only demo session lasts eight hours and is not a production security boundary.

A production build without a backend address stays locked. The production build of nexuno.io sets `REACT_APP_STUDIO_API_URL` ([deployment guide](../doc/DEPLOYMENT.md)): Content Library, Categories in the title editor, Banners, Avatars, Users, Subscribed Users and Push Notifications use the backend, and the other pages still show sample data kept in the browser. Do not use the local demo account or session to protect real data. The endpoint paths below are the current frontend contract. If the backend uses different paths or envelopes, map them in the indicated repository.

| Feature | Requests | Successful JSON responses |
| --- | --- | --- |
| [Catalog](src/features/catalog/catalogRepository.js) | `GET /admin/titles`, `POST /admin/titles`, `PATCH /admin/titles/:id` | List returns an array of title records. Writes return the saved title. |
| [Media](src/features/catalog/catalogRepository.js) | `POST /admin/media` | Multipart upload with `file` and `clientAssetId`. Returns `{ "id": "asset-id", "url": "https://cdn.example.com/asset.mp4" }`. |
| [Admin workspace](src/features/management/managementRepository.js) | `GET /admin/console` | Returns a snapshot with `company`, `pages`, `plans`, `users`, `subscriptions`, `categories`, `notifications`, `gateway`, `transactions`, `faqs`, `tickets`, and `settings`. |
| [Admin collections](src/features/management/managementRepository.js) | `POST /admin/:resource`, `PATCH /admin/:resource/:id` | Returns the saved record with its `id`. Resources are `company-pages`, `plans`, `users`, `subscriptions`, `categories`, `notifications`, `faqs`, and `support-tickets`. |
| [Admin settings](src/features/management/managementRepository.js) | `PUT /admin/company`, `PUT /admin/settings` | Returns the saved settings object. |
| [Profile](src/features/preferences/profileRepository.js) | `GET /admin/profile`, `PUT /admin/profile` | Returns a profile with `name`, `email`, and `title`. Admin theme remains a browser preference. |
| [Reporting](src/features/reporting/reportingRepository.js) | `GET /admin/analytics?days=7|30|90`, `GET /admin/audience` | Analytics returns `labels`, `values` in thousands of hours, `hours`, `subscribers`, and `revenue`. Audience returns pairs such as `[["Hindi", 51]]`. |

Use the [title model](src/features/catalog/catalogModel.js), [title fixtures](src/features/catalog/data/catalogFixtures.js), [full upload fixtures](src/features/catalog/data/contentFixtures.js), and [admin fixtures](src/features/management/data/managementFixtures.js) for field examples. IDs are strings and catalog dates use ISO format. A title may include an `etag` string. The client sends it in `If-Match` when editing. Return `409` or `412` for a stale write. Non-success responses can return `{ "message": "A readable error", "code": "OPTIONAL_CODE" }`.

In API mode, local-device selections preview immediately and upload through the media endpoint during title save. The catalog stores the returned CDN URL in the title record. A save can be retried after a media upload, so use `clientAssetId` to make repeat uploads idempotent and handle unreferenced uploads on the server. The existing signed PUT option still uploads directly to storage. Demo IndexedDB media and local catalog records stay in demo mode.

Run `npm test -- --watchAll=false` and `npm run build` to verify changes.

## Admin page URLs

The sidebar and workspace search link to individual routes, including
`/analytics`, `/content-library`, `/upload-content`, and `/notifications`.
Browser Back and Forward stay within the workspace; direct links and refreshes
open the requested page after sign-in. The catalog stores its search and filters in the URL.

The development server already supports direct links. When deploying the
static build, configure the web host to serve `index.html` for frontend page
routes that do not match a real file. Do not rewrite API or static asset routes.

## Design system

Read the [Nexuno design system](../doc/DESIGN_SYSTEM.md) before changing UI. Run `npm run check:design` to catch palette drift.
