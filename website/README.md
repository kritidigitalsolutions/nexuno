# Nexuno website

The public website, built with React, Vite and React Router.

```
npm install
npm run dev       # http://localhost:5180
npm run build     # writes dist/
npm run preview   # serves dist/ at http://localhost:5181
```

`npm run build` also writes the finished HTML of every page (`dist/privacy/index.html` and so on). nexuno.io is deployed with Docker: see the [deployment guide](../doc/DEPLOYMENT.md). The contents of `dist/` also work on any static web host. No server rules are needed, and each page can be read without JavaScript.

## Change the text

- `content/site.json`: company details, department emails, plans, FAQs, store and social links. FAQ answers can use `[link](/path)` and `{{companyDetail}}`.
- `content/titles.json`: the banners and card rows on the home page (see below).
- `content/*.md`: About us, NEXUNO Originals, Legal details, Privacy Policy, Terms & Conditions, Refund & Cancellation Policy, Copyright and Content Complaints Policy, Intellectual Property Declaration and Accessibility Statement. The Cookie Policy link opens section 4 of the Privacy Policy. Supported markup: `## heading`, `### smaller heading`, `- list`, `1. step`, `| label | value |`, `**bold**`, `[link](/path)` and `{{companyDetail}}`.

The build also copies the company profile, pages and FAQs to the Studio Panel (`frontend/src/features/management/data/siteContent.json`). `npm run sync:admin` does only that step. Edits made inside the Studio Panel do not change this website.

## Banners and movie cards

`content/titles.json` holds the titles, the `featured` list (the banners) and the `rows`. In a row, `card` is `poster`, `wide` or `ranked`. `scroll` (`left` or `right`) makes the row move by itself in an endless loop; leave it out for a row that moves only by hand.

The 12 titles and their pictures are invented samples, drawn for this site. To use a real title, change its entry and put its pictures in `src/assets/titles/`, named after its `id`:

| File | Size | Needed for |
| --- | --- | --- |
| `id-poster.webp` | 480 x 720 | poster and ranked cards |
| `id-thumb.webp` | 640 x 360 | wide cards, banner thumbnails, details window |
| `id-banner.webp` | 1920 x 860, no text, subject on the right | featured titles |
| `id-tall.webp` | 800 x 1100, no text | featured titles, on phones |
| `id-logo.webp` | the title's lettering, transparent | featured titles |

Set `samples` to `false` when no sample is left. This removes the note under the rows.

### Posters in the X

`heroPosters` in `content/titles.json` lists the posters that fill the X and pass behind it. Their pictures are in `src/assets/hero/`: `id-card.webp` (400 x 600) and `id-art.webp` (the top of the poster, 1000 x 1050). `windows` in `src/components/HeroArt.jsx` sets which poster is in which stroke and where the face sits.

The current posters (Pathaan, Kabir Singh, Uri, Joker) belong to their studios and designers. Get written permission or replace them before the site goes live, then set `rightsConfirmed` to `true`.

## Code

- `src/pages/`: one component per page. `src/components/`: shared parts. `src/styles.css`: all styles.
- `src/lib/site.js`: navigation, page titles and descriptions. `src/lib/content.js`: the list of content pages and the text parser.
- To add a text page, add `content/name.md` and an entry in `documents` in `src/lib/content.js`.

## Before going live

- Fill the empty company fields in `content/site.json`. Empty fields show as "To be added" on the site. The department emails (`partnershipsEmail`, `copyrightEmail`, `privacyEmail`, `legalEmail`, `refundsEmail`) show the support address until they are filled.
- Confirm that NEXUNO is a registered trademark of the company. The footer and the Intellectual Property Declaration say so.
- Set `policiesApproved` to `true` after the company and its lawyer approve the policies. This removes the draft notices.
- The contact form saves messages in the backend's database in the production build, which sets the API address (`VITE_API_BASE_URL` in `../compose.yaml`). In other builds, `apiBaseUrl` in `content/site.json` is used; when it is empty the form opens the visitor's email app.
- Confirm the rights to the posters in the X, or replace them.
- Replace the sample titles in `content/titles.json`.
- Run `npm run check:content`. It fails while details, approval or real titles are missing.

## Animations

`src/lib/useDrift.js` moves the endless card rows (`SPEED` is in pixels per second). The banner timer is the 7-second `fill` animation in `src/styles.css`. With reduced motion, banners and rows move only by hand.

`src/lib/useScrollEffects.js` drives the home page's parallax and reveal-on-scroll; the "Motion" part of `src/styles.css` sets how far each layer moves. The cards behind the X move with the `pass` animation in the same file. Everything stays still and visible when the visitor's device asks for reduced motion or JavaScript is off.
