# Nexuno Studio Panel

The admin panel of Nexuno (React, Create React App). Every page reads and saves the data of the Nexuno backend; the panel keeps no sample or browser-only records.

## Run it

1. Start the backend ([backend/README.md](../backend/README.md)) on port 8080.
2. In this folder run `npm install` once, then `npm start`, and open http://localhost:3000.
3. Sign in with the backend's admin account. The backend creates the first one on start (`ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env`). Change the password under **Profile** afterwards.

The backend address is `REACT_APP_STUDIO_API_URL`, else `REACT_APP_API_BASE_URL`, else port 8080 of the same host during development ([.env.example](.env.example)). CRA puts these variables into the browser bundle, so never put a secret in them. A production build without an address shows a disabled sign-in page. For the server, see the [deployment guide](../doc/DEPLOYMENT.md).

## Sign-in

There is one sign-in for the whole panel. The backend sets the session as an HttpOnly cookie (8 hours), so the panel never sees a token. When any call answers `401 ADMIN_AUTH_REQUIRED`, the app opens the sign-in page with the reason and returns to the same page afterwards. The code is in [App.jsx](src/app/App.jsx) and [adminSession.js](src/features/auth/adminSession.js); pages do not handle sign-in themselves.

The cookie is `SameSite=Lax`: open the panel and the backend on the same host name (`localhost` with `localhost`, not with `127.0.0.1`), or on subdomains of one domain.

## Pages

Every record has View (all stored details, with images), Edit, Delete and a switch that shows or hides it in the app.

| Page | What it controls | What reads it in the app |
| --- | --- | --- |
| Overview, Analytics | Subscribers, watch hours, sign-ups and Razorpay revenue; work that is waiting | |
| Content Library, Upload content | Titles, episodes, videos, artwork, subtitles, publishing, app priority | Home, search, title pages |
| Categories | Home tabs and rows: order, visibility, pinned titles ([details](../doc/APP_CATEGORY_LAYOUT.md)) | Home |
| Banners | Home carousel per profile type (Kids, Teen, Adult) | Home |
| Avatars | Profile pictures | Profile setup |
| Users | View, edit, block and delete accounts; give a plan | |
| Subscribed Users | Give, change, extend, cancel and restart plans | Subscription |
| Subscriptions | Plans, prices and limits | Plans |
| Push Notifications | Messages to devices and the app's Notifications screen | Notifications |
| Notifications | What happened in the last 90 days (accounts, payments, requests) | |
| Company Info, Legal Policies | Company profile and text pages | [Company and pages APIs](../doc/APP_COMPANY_PAGES_AND_ADS.md) |
| Help & Support | Support requests with replies by email, FAQs | Help & Support |
| Google AdMob | Ad units | [Ads API](../doc/APP_COMPANY_PAGES_AND_ADS.md) |
| Settings | What new viewers start with | My Space settings |

**Use the website's details**, **Add website pages** and **Add website FAQs** copy the text of the public website from `src/features/management/data/siteContent.json` (written by `website/scripts/sync-admin.mjs`). Pages and FAQs arrive as drafts.

## Titles and media

A draft needs only a title. Publishing needs genre, synopsis, release date, age rating, a video (or complete episodes), a poster and a thumbnail; the backend checks the same rules. A scheduled title also needs a future date.

Each media field takes a file or a direct HTTPS link. Files are sent to the backend (`POST /api/admin/uploads`) when the title is saved. For HLS, link the playlist and choose **HLS stream** when the address does not end in `.m3u8`; its server must allow cross-origin requests.

Titles carry an `etag`. The panel sends it in `If-Match`, and the backend refuses a save when somebody else changed the title meanwhile.

## Code

```text
src/
├── app/                       Sign-in state, shell, navigation, routes, shared workspace data
├── features/
│   ├── auth/                  Sign-in page and admin session calls
│   ├── catalog/               Content Library, title editor, media rules
│   ├── management/            All other admin pages, their forms and repositories
│   ├── preferences/           Profile and theme
│   └── reporting/             Overview and Analytics
├── shared/                    HTTP client, formatting, styles, shared UI
└── testing/                   In-memory backend for the tests
```

- `*Repository.js` files hold the API paths and request bodies. Pages load with `useBackendRecords` and save through `run` from [Management.jsx](src/features/management/Management.jsx), which shows the result or the backend's reason.
- The API itself is documented by the backend at `http://localhost:8080/api/docs`.
- Page addresses are real (`/banners`, `/users`, …). A web host must serve `index.html` for them, but not for API or asset paths.
- Read the [design system](../doc/DESIGN_SYSTEM.md) before changing UI.

## Checks

```bash
npm run check:design
npm test -- --watchAll=false
npm run build
```

Page tests open the whole panel against [studioBackend.js](src/testing/studioBackend.js), an in-memory stand-in for the backend.
