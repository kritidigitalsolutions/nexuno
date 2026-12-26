# Nexuno-ADM contributor instructions

- For frontend UI changes, read [doc/DESIGN_SYSTEM.md](doc/DESIGN_SYSTEM.md) first. Use the existing Nexuno layout and tokens instead of creating page-specific palettes.
- Keep the full **Nexuno Studio Panel** wordmark, the manual left-side sidebar toggle, and real page URLs. Keep the sidebar, workspace search, and browser Back/Forward working together.
- Add shared UI primitives where they will be reused; keep page-specific layout in the feature stylesheet. Do not change data, authentication, or unrelated page behavior for a visual task.
- The panel has one sign-in, checked by the backend (HttpOnly session cookie). Every page reads and saves backend data. Do not add a demo sign-in, prefilled credentials, sample records or a second sign-in on a page, and never commit secrets.
- Before finishing UI work, run `npm run check:design` and the relevant frontend tests from `frontend/`. Check the actual page on desktop and mobile, in light and dark mode. Report anything you could not verify.
- Check the working tree before edits. Preserve unrelated work; do not reset, stage, commit or push unless asked.
