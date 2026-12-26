# Nexuno Studio Panel design system

## Palette and hierarchy

The source of truth is [theme.css](../frontend/src/shared/styles/theme.css). Keep a neutral canvas, legible charcoal or light text, and warm Nexuno orange for branding, selection, and emphasis. Use shared roles rather than choosing new hex values per page.

| Role | Tokens and usage |
| --- | --- |
| Canvas and content | `--background` is the canvas, `--surface` is a card, and `--surface-deep` is an inset surface. |
| Text and icons | `--text` is primary, `--subtle` is secondary, and `--muted` is supporting text. Icons inherit `currentColor`. |
| Actions | `--brand-solid`, `--brand-solid-hover`, and `--brand-button-text` for the primary action. Use a neutral secondary treatment for the rest. |
| Selection | `--nav-selected` with `--accent-text`; keyboard focus uses `--focus-ring`. Never rely on color alone. |
| Status | Use the shared `StatusBadge`: green for success, amber for pending, red for failure, neutral for draft. Use text labels for every status. |
| Boundaries | `--border` for normal separators, `--control-border` for inputs, `--dashboard-card-edge` and `--dashboard-card-shadow` for dashboard cards, `--toolbar-card-edge` and `--toolbar-card-shadow` for floating controls. |
| Charts | Reuse `--chart-*` colors, `--gridline`, and text tokens. Give series or categories a readable label or legend. |

The login surface is intentionally dark regardless of workspace preference. Keep that exception in the shared `--login-*` palette. Artwork, thumbnails, and video are content; do not recolor them to match the admin UI.

The badge palette follows the [Badge Design System reference](./BADGE_DESIGN_SYSTEM.md): emerald for positive states, rose for inactive states, amber for attention, slate for drafts and free accounts, and violet, apricot, sky, mint, and rose for known plans and genres. Summary cards reuse these tones for icon tiles only. Keep card backgrounds flat and use the shared text, sizing, and layout. Primary buttons use charcoal on light surfaces and pale slate in dark mode. Keep Nexuno orange for brand and selection accents, and row action icons monochrome. Badge text/fill contrast is checked in both themes.

## Logo

The Nexuno mark (`/nexuno-icon.png`, `/logo192.png`) sits beside the Nexuno Studio Panel wordmark in the header and on the sign-in page. Do not recolor it. The public website and its logo files are in [website/](../website/README.md).

## Reporting colors

Use the same slate bars and Nexuno orange highlight for Viewing activity on Overview and Analytics. Keep publishing colors fixed: emerald for Published, amber for Scheduled, and slate for Draft. Borrowed from the [Badge Design System reference](./BADGE_DESIGN_SYSTEM.md), the violet and warm orange access-tier tones are assigned by label, not by sort order. These accents distinguish data without changing the workspace theme.

## Shared patterns

- Reuse `.page-heading`, `.section-header`, `.panel`, `.button`, and `.search` from [ui.css](../frontend/src/shared/styles/ui.css). Use the shared form and list components in [AdminUi.jsx](../frontend/src/features/management/components/AdminUi.jsx) where they fit.
- Use 4, 8, 12, 16, 24, and 32 px as the normal spacing scale. Align headings, filters, and action bars with their content. Use `--radius-control`, `--radius-panel`, or `--radius-pill` for shared controls and surfaces.
- Use Mona Sans and the shell's typography. Avoid all-caps except small category labels. Keep compact cards readable and group actions with the item they affect.
- Keep buttons, selects, and links keyboard-operable with visible focus. Test label wrapping, narrow screens, disabled states, and reduced motion. Don't introduce hover-only navigation.
- Define any new semantic color for both themes in `theme.css` first. If a token can be shared, use it in feature CSS rather than copying the literal. The dark-only login page is not a reason to create another workspace palette.

- Use `SummaryGrid` and `SummaryCard` from [SummaryCard.jsx](../frontend/src/shared/ui/SummaryCard.jsx) for page-level counts and KPIs. Keep the same padding, corner radius, icon size, and value alignment on every page. Use the button variant only for a real filter or action. Chart labels and list rows are not summary cards.
- Keep symmetric workspace side padding. The expanded desktop sidebar reserves 200 px, the compact rail 56 px. Keep the navigation scroll area at the panel edge, without an extra right gutter.
- Start desktop navigation expanded so page names are discoverable; keep the manual collapse toggle. Use a labelled round search button in the toolbar; show the search field only on activation. On narrow screens use two header rows so the full wordmark and search remain visible.
- Use 44 px primary controls and touch targets, readable form labels, and 20 px desktop summary-card padding. Preserve the keyboard skip link to the main content.

- Open short add/edit record forms in the shared popup. Use its right-side drawer variant for viewer account forms, alongside the viewer details drawer. Keep full-page editors and persistent settings at their existing destinations.
- Media inputs provide exactly two source options: Upload file, or Use link.

## Dropdowns

Use [Select](../frontend/src/shared/ui/Select.jsx) for every single-choice dropdown. Forms and filters share a 44 px trigger, the control radius, one right-aligned chevron, and one keyboard focus ring. Use a visible field label or give a standalone filter an accessible name. Keep sizing and layout on the surrounding form or toolbar, not on the select itself. The underlying native select keeps keyboard and mobile behavior; browsers that support customizable select also get the shared option styling.

## Buttons and links

Use the shared styles in [actions.css](../frontend/src/shared/styles/actions.css). Use `.button.primary` for the main action, `.button.secondary` for alternatives, `.button.action-danger` for destructive confirmations, and `.action-compact` only for dense row actions. Use `.choice-button` with `aria-pressed` for options, `.text-button` for lightweight actions, and underlined `.inline-link` for inline destinations. Preserve actual links for navigation. Do not override these colors or corner styles in features.

Use the shared record table and filter toolbar for admin directories. On phones `RecordTable` turns each row into a card with the column names as labels.

Give every record the same controls, from [RowActions.jsx](../frontend/src/shared/ui/RowActions.jsx): `RowActions` for View, Edit, page-specific actions and Delete, in that order, and `StateSwitch` beside the status badge to show, hide, enable or disable it. They are monochrome icon buttons with a label and 44 px touch targets. Ask before anything that deletes, signs out, or sends with [ConfirmDialog](../frontend/src/features/management/components/ConfirmDialog.jsx), and name the record in it. When an action is not possible, keep the dialog open and show the backend's reason.

View opens [DetailsDrawer](../frontend/src/shared/ui/DetailsDrawer.jsx) on the right: artwork first, then the status, then every stored field in named groups, with tabs when there is a lot. Show all pages with backend data only. Tell loading, "could not load" (with the reason and Try again) and an empty list apart; never fill gaps with sample records.

## Verification

From `frontend/`:

1. `npm run check:design` checks for raw CSS colors outside the palette and verifies key text/background pairs meet 4.5:1 in both themes.
2. `npm test -- --watchAll=false` checks existing behavior.
3. On localhost, review the affected screens at a desktop size and at 390 px. Check light and dark themes, keyboard focus, forms, empty states, and floating menus. Verify the sidebar still uses the manual toggle and route links.

Put rules here when changing a shared pattern. Do not restate design rules in each feature folder.

For long dialogs, verify actual wheel and keyboard scrolling at a short desktop height and a phone width. Reach and interact with the last field. The action footer must remain visible without covering any inputs.
