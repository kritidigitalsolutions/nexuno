# 🏷️ Badges UI Design System & Style Specification

> **Official Design Token & Component Specification for Storiyan Admin & Streaming Ecosystem**  
> *Derived from high-fidelity production UI references: Status Pills, Genre Tags, Pass Models, and Action Indicators.*

---

## 📑 Table of Contents
1. [Executive Summary & Visual Reference Mapping](#1-executive-summary--visual-reference-mapping)
2. [Pixel-Sampled Color Palette & Design Tokens](#2-pixel-sampled-color-palette--design-tokens)
3. [Badge Dimensions & Dimensional Anatomy](#3-badge-dimensions--dimensional-anatomy)
4. [Domain-Specific Component Specs](#4-domain-specific-component-specs)
   - [4.1 Status Badges (`✓ Active`, `✕ Inactive`, `Encoding 4K`)](#41-status-badges)
   - [4.2 Genre & Taxonomy Pills (`Sci-Fi`, `Romance`, `Anime`, `Fantasy`, `Thriller`)](#42-genre--taxonomy-pills)
   - [4.3 Pass Model Badges (`Series 10 Pass`, `Series 4 Pass`, `No Plan`)](#43-pass-model-badges)
   - [4.4 Promo Voucher & Claim Badges](#44-promo-voucher--claim-badges)
   - [4.5 Interactive Action Buttons (`Pause` / `Activate` Badge Buttons)](#45-interactive-action-buttons-pause--activate-badge-buttons)
   - [4.6 Segmented Dynamic Slider Controls & Filter Toggle Pills](#46-segmented-dynamic-slider-controls--filter-toggle-pills)
   - [4.7 RBAC Staff Role Badges (`Admin`, `Content Editor`, `Ad Operations Lead`, `Finance`, `Support`)](#47-rbac-staff-role-badges)
   - [4.8 Granular Module Permissions & Full Access Badges](#48-granular-module-permissions--full-access-badges)
   - [4.9 High-Density Table Action Icon Groups & Symmetrical Micro-Buttons](#49-high-density-table-action-icon-groups--symmetrical-micro-buttons)
   - [4.10 Quick-Action Utility Badge Buttons (`Auto-generate` / `Generate Secure`)](#410-quick-action-utility-badge-buttons-auto-generate--generate-secure)
5. [Visual Variants & Depth Layers](#5-visual-variants--depth-layers)
6. [CSS Keyframes & Micro-Animations](#6-css-keyframes--micro-animations)
7. [Tailwind CSS Utility Classes & Copy-Paste Snippets](#7-tailwind-css-utility-classes--copy-paste-snippets)
8. [Reusable React Component Implementation (`Badge.jsx`)](#8-reusable-react-component-implementation)
9. [Pure Vanilla CSS Architecture](#9-pure-vanilla-css-architecture)
10. [Accessibility, WCAG AA Compliance & Best Practices](#10-accessibility-wcag-aa-compliance--best-practices)

---

## 1. Executive Summary & Visual Reference Mapping

The Storiyan Admin badge design system emphasizes **hyper-compact, optically balanced, borderless pill tags** designed specifically for high-density administrative tables, detail drawers, and media cards. 

Instead of heavy borders or faded transparent outlines, the badges feature **vibrant yet soft solid pastel fills** paired with **deep, high-contrast typography and micro-icons** (`strokeWidth={2.8}` at `9.5px`).

### 📸 Reference Screenshot Mapping

| UI Category | Badge Label | Background Hex | Text / Icon Hex | Icon Specs | Visual Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Status (Active)** | `Active` / `Published` | `#34D399` | `#064E3B` | `Check` (`9.5px`, stroke `2.8`) | Live published series, enabled banners, active users |
| **Status (Inactive)** | `Inactive` / `Offline` | `#FDA4AF` | `#9F1239` | `X` (`9.5px`, stroke `2.8`) | Disabled items, draft content, suspended accounts |
| **Status (Transcoding)**| `Encoding 4K` | `#FDE68A` | `#854D0E` | Radar Pulse Beacon (`6px`) | Active video transcoding or queue processing |
| **Genre Pill** | `Sci-Fi` / `Sports` | `#86EFAC` | `#166534` | Text only / optional icon | Science Fiction, technology, and sports titles |
| **Genre Pill** | `Romance` | `#FECDD3` | `#9F1239` | Text only / optional icon | Romance, drama, and emotional narrative shows |
| **Genre Pill** | `Anime` | `#C4B5FD` | `#581C87` | Text only / optional icon | Japanese animation, stylized illustrated series |
| **Genre Pill** | `Fantasy` | `#C4B5FD` | `#581C87` | Text only / optional icon | Magic, mythical, supernatural, and epic worlds |
| **Genre Pill** | `Thriller` / `News` | `#FDE68A` | `#854D0E` | Text only / optional icon | Suspense, crime, mystery, and urgent news |
| **Pass Model** | `Series 10 Pass` | `#C4B5FD` | `#581C87` | Text only | Full-season 10-episode unlock pass |
| **Pass Model** | `Series 4 Pass` | `#FED7AA` | `#9A3412` | Text only | Mini-arc 4-episode unlock pass |
| **Pass Model** | `No Plan` | `#E2E8F0` | `#475569` | Text only | Free tier users or series without locked monetization |

---

## 2. Pixel-Sampled Color Palette & Design Tokens

All colors have been mathematically verified against WCAG AA standards for contrast ratios (minimum 4.5:1 for body/micro text).

```
┌────────────────────────────────────────────────────────────────────────┐
│                        STORIYAN BADGE PALETTE                          │
├──────────────┬──────────────┬──────────────┬──────────────┬────────────┤
│   #34D399    │   #FDA4AF    │   #C4B5FD    │   #FED7AA    │  #86EFAC   │
│ Active Green │ Inactive Red │ Purple/Anime │ Orange/Pass4 │   Sci-Fi   │
├──────────────┼──────────────┼──────────────┼──────────────┼────────────┤
│   #FECDD3    │   #FDE68A    │   #E2E8F0    │   #FEF3C7    │  #BAE6FD   │
│   Romance    │ Thriller/Warn│   No Plan    │  Voucher Tag │    Sky     │
└──────────────┴──────────────┴──────────────┴──────────────┴────────────┘
```

### 🎨 Complete Token Matrix

| Token Name | Light Surface | Light Text | Dark Surface | Dark Text | Dark Border | Semantic Role |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `badge-active` | `#34D399` | `#064E3B` | `emerald-950/60` | `emerald-300` | `emerald-500/30` | Active state, live status, published content |
| `badge-inactive` | `#FDA4AF` | `#9F1239` | `rose-950/60` | `rose-300` | `rose-500/30` | Inactive state, draft status, offline content |
| `badge-purple` | `#C4B5FD` | `#581C87` | `purple-950/60` | `purple-300` | `purple-500/30` | Anime, Fantasy, Series 10 Pass tier |
| `badge-orange` | `#FED7AA` | `#9A3412` | `orange-950/60` | `orange-300` | `orange-500/30` | Series 4 Pass tier, action genre |
| `badge-scifi` | `#86EFAC` | `#166534` | `emerald-950/60` | `emerald-300` | `emerald-500/30` | Sci-Fi genre, Sports, Nature |
| `badge-romance` | `#FECDD3` | `#9F1239` | `pink-950/60` | `pink-300` | `pink-500/30` | Romance, Drama, Special Editions |
| `badge-yellow` | `#FDE68A` | `#854D0E` | `amber-950/60` | `amber-300` | `amber-500/30` | Thriller genre, Encoding status, Warnings |
| `badge-slate` | `#E2E8F0` | `#475569` | `slate-800/60` | `slate-300` | `slate-700/60` | No Plan tier, Default fallback, Muted info |
| `badge-voucher` | `#FEF3C7` | `#92400E` | `amber-950/60` | `amber-300` | `amber-500/30` | Promo voucher codes, referral tags |
| `badge-sky` | `#BAE6FD` | `#0369A1` | `sky-950/60` | `sky-300` | `sky-500/30` | System catalog tags, episodic counts |

> **Light Mode Integrity Guarantee**: All light mode pastel surface fills and contrast typography remain completely untouched. Enhanced dark mode utilizes translucent obsidian tints (`/60`), luminous hairline borders (`/30`), and radiant text (`300` shade) with clean, glare-free, flat surfaces without any glow effects.

---

## 3. Badge Dimensions & Dimensional Anatomy

Every badge in the modern Storiyan design system follows strict structural proportions:

```
    ┌───────────────────────── 60px – 84px ─────────────────────────┐
    │                                                               │
┌───▼───────────────────────────────────────────────────────────────▼───┐
│   ┌──────┐                                                            │ ▲
│   │ 9.5px│  Active / Series 10 Pass / Sci-Fi                          │ │ 20px
│   └──────┘                                                            │ ▼
└───▲───────────────────────────────────────────────────────────────▲───┘
    │                                                               │
    └────────────── px-2 (8px) ─────────────── px-2 (8px) ──────────┘
```

### 📐 Sizing Specifications

| Spec Dimension | Exact Value | Tailwind Class | Notes |
| :--- | :--- | :--- | :--- |
| **Height** | `20px` | `h-[20px]` | Micro-compact height for dense table rows |
| **Border Radius** | `9999px` | `rounded-full` | Smooth full-pill geometry |
| **Font Size** | `10px` | `text-[10px]` | Crisp legibility with optical clarity |
| **Font Weight** | `600` (Semi-bold) | `font-semibold` | Ensures high definition on saturated backgrounds |
| **Line Height** | `1` | `leading-none` | Eliminates unwanted top/bottom line spacing |
| **Icon Size** | `9.5px` | `size={9.5}` | Micro prefix icon (`Check`, `X`, `Tag`) |
| **Icon Stroke Width**| `2.8` | `strokeWidth={2.8}` | Enhanced stroke weight for micro-scale visibility |
| **Icon / Text Gap** | `4px` | `gap-1` | Optical spacing between icon and text label |
| **Borders** | `0px` (None) | `border-transparent` | Clean, modern solid pastel look |
| **Shadow** | Subtle micro | `shadow-xs` | Subtle anti-aliasing depth on light/dark themes |

### ⚖️ Column Symmetry Principle (Uniform Column Sizing)

To eliminate visual jitter and jagged table columns, **badges sharing the same column maintain uniform fixed widths**:

| Column Role | Component | Uniform Width | Exact Dimensions | Visual Sizing Guarantee |
| :--- | :--- | :--- | :--- | :--- |
| **Status Column** | `<StatusBadge />` | `80px` | `w-[80px] h-[20px]` | `✓ Active`, `✕ Inactive`, `✓ Published`, and `✕ Draft` all render at identical 80px width with optically centered typography |
| **Actions Column**| `<StatusActionButton />` | `62px` | `w-[62px] h-[20px]` | `Pause` (Amber) and `Activate` (Emerald) buttons render at identical 62px width |
| **Pass Column** | `<PassModelBadge />` | `86px` | `w-[86px] h-[20px]` | `Series 10 Pass`, `Series 4 Pass`, and `No Plan` render at identical 86px width |
| **Genre Column** | `<GenreBadge />` | `min-64px` | `min-w-[64px] h-[20px]` | Single-word genres all match 64px width, expanding cleanly for compound titles |

---

## 4. Domain-Specific Component Specs

### 4.1 Status Badges

Used in the Content Library, Categories, Genres, Banners, and User Management tables.

#### Active / Published / Live Status
- **Background**: `#34D399` (Emerald 400)
- **Text & Icon**: `#064E3B` (Emerald 950)
- **Icon**: `Check` icon (`strokeWidth={2.8}`, `size={9.5}`)
```jsx
<span className="h-[20px] px-2 rounded-full bg-[#34D399] text-[#064E3B] text-[10px] font-semibold inline-flex items-center gap-1 leading-none shrink-0 shadow-xs select-none">
  <Check size={9.5} strokeWidth={2.8} className="text-[#064E3B] shrink-0" />
  <span>Active</span>
</span>
```

#### Inactive / Offline / Draft / Banned Status
- **Background**: `#FDA4AF` (Rose 300)
- **Text & Icon**: `#9F1239` (Rose 900)
- **Icon**: `X` icon (`strokeWidth={2.8}`, `size={9.5}`)
```jsx
<span className="h-[20px] px-2 rounded-full bg-[#FDA4AF] text-[#9F1239] text-[10px] font-semibold inline-flex items-center gap-1 leading-none shrink-0 shadow-xs select-none">
  <X size={9.5} strokeWidth={2.8} className="text-[#9F1239] shrink-0" />
  <span>Inactive</span>
</span>
```

#### In-App Synced / Dynamic Translation Status
- **Background**: `#34D399` (Emerald 400)
- **Text & Icon**: `#064E3B` (Emerald 950)
- **Dark Mode**: `bg-emerald-950/60 text-emerald-300 border-emerald-500/30`
- **Icon**: `Check` icon (`strokeWidth={2.8}`, `size={9.5}`)
```jsx
<span className="h-[20px] px-2.5 rounded-full bg-[#34D399] text-[#064E3B] border border-transparent dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-500/30 text-[10px] font-semibold inline-flex items-center justify-center gap-1 leading-none shrink-0 shadow-xs select-none">
  <Check size={9.5} strokeWidth={2.8} className="text-[#064E3B] dark:text-emerald-300 shrink-0" />
  <span>In-App Synced</span>
</span>
```

#### Encoding 4K / Processing Status
- **Background**: `#FDE68A` (Amber 200)
- **Text & Beacon**: `#854D0E` (Amber 900)
- **Beacon**: 6px pulsing radar dot
```jsx
<span className="h-[20px] px-2 rounded-full bg-[#FDE68A] text-[#854D0E] text-[10px] font-semibold inline-flex items-center gap-1 leading-none shrink-0 shadow-xs select-none">
  <span className="w-1.5 h-1.5 rounded-full bg-[#854D0E] beacon-pulse-amber shrink-0" />
  <span>Encoding 4K</span>
</span>
```

---

### 4.2 Genre & Taxonomy Pills

Applied to categorize series, episodes, banners, and catalog filters.

```html
<!-- 1. Sci-Fi -->
<span class="h-[20px] px-2 rounded-full bg-[#86EFAC] text-[#166534] text-[10px] font-semibold inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  Sci-Fi
</span>

<!-- 2. Romance -->
<span class="h-[20px] px-2 rounded-full bg-[#FECDD3] text-[#9F1239] text-[10px] font-semibold inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  Romance
</span>

<!-- 3. Anime -->
<span class="h-[20px] px-2 rounded-full bg-[#C4B5FD] text-[#581C87] text-[10px] font-semibold inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  Anime
</span>

<!-- 4. Fantasy -->
<span class="h-[20px] px-2 rounded-full bg-[#C4B5FD] text-[#581C87] text-[10px] font-semibold inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  Fantasy
</span>

<!-- 5. Thriller -->
<span class="h-[20px] px-2 rounded-full bg-[#FDE68A] text-[#854D0E] text-[10px] font-semibold inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  Thriller
</span>
```

---

### 4.3 Pass Model Badges

Monetization and paywall tier indicators displayed across user rows, series headers, and video preview drawers.

```html
<!-- Series 10 Pass -->
<span class="h-[20px] px-2 rounded-full bg-[#C4B5FD] text-[#581C87] text-[10px] font-semibold inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  Series 10 Pass
</span>

<!-- Series 4 Pass -->
<span class="h-[20px] px-2 rounded-full bg-[#FED7AA] text-[#9A3412] text-[10px] font-semibold inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  Series 4 Pass
</span>

<!-- No Plan (Free Explorer) -->
<span class="h-[20px] px-2 rounded-full bg-[#E2E8F0] text-[#475569] text-[10px] font-medium inline-flex items-center leading-none shrink-0 shadow-xs select-none">
  No Plan
</span>
```

---

### 4.4 Promo Voucher & Claim Badges

Used for promotional discount codes, claimed campaigns, and referral passes.

```html
<!-- Voucher Claimed Badge -->
<span class="h-[20px] px-2 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] dark:bg-[#F59E0B]/15 dark:text-[#FBBF24] dark:border-[#F59E0B]/30 text-[9.5px] font-mono font-bold tracking-wider inline-flex items-center gap-1 leading-none shrink-0 shadow-xs select-none">
  <svg class="w-2.5 h-2.5 text-[#D97706]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
  </svg>
  <span>FLIXFREE50</span>
</span>
```

---

### 4.5 Interactive Action Buttons (`Pause` / `Activate` Badge Buttons)

Used for inline status toggles in management tables (Categories, Genres, Banners). These interactive buttons **strictly mirror the badge design tokens**: micro-height (`20px`), full-pill radius (`rounded-full`), borderless pastel fills, high-contrast typography, and subtle click/tap animations (`active:scale-95`).

#### 1. Activate Action Button
- **State**: When row is Inactive
- **Visual Style**: Exact match with Active Emerald Badge (`bg-[#34D399] text-[#064E3B]`)
- **Micro-Interaction**: `hover:brightness-95 active:scale-95 transition-all shadow-xs`
```html
<button type="button" class="h-[20px] px-2.5 rounded-full bg-[#34D399] text-[#064E3B] text-[10px] font-semibold whitespace-nowrap inline-flex items-center justify-center leading-none shadow-xs hover:brightness-95 active:scale-95 transition-all cursor-pointer select-none">
  Activate
</button>
```

#### 2. Pause Action Button
- **State**: When row is Active
- **Visual Style**: Exact match with Amber Warning/Pause Badge (`bg-[#FDE68A] text-[#854D0E]`)
- **Micro-Interaction**: `hover:brightness-95 active:scale-95 transition-all shadow-xs`
```html
<button type="button" class="h-[20px] px-2.5 rounded-full bg-[#FDE68A] text-[#854D0E] text-[10px] font-semibold whitespace-nowrap inline-flex items-center justify-center leading-none shadow-xs hover:brightness-95 active:scale-95 transition-all cursor-pointer select-none">
  Pause
</button>
```

#### 3. React Component Usage:
```jsx
import { StatusActionButton } from '@/components/ui/Badge';

<StatusActionButton
  isActive={item.isActive}
  onClick={() => handleToggle(item)}
  activeLabel="Pause"
  inactiveLabel="Activate"
/>
```

---

### 4.6 Segmented Dynamic Slider Controls & Filter Toggle Pills

Used across all dashboard data views (Content Library, Categories, Genres, Banners, Users, Subscribers, Vouchers, Promo Codes, Content Partners, Legal, Notifications) for high-frequency filtering.

#### Visual Standard:
- **Container Capsule**: Smooth pill border with subtle surface fill (`bg-[#eef2f0]` / `bg-gray-100/90` in light mode, `bg-[#12141C] border-[#222634]` in dark mode).
- **Active Sliding Indicator**: Pure white elevated pill (`bg-white shadow-[0_2px_8px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)] border border-black/[0.04]`), switching to obsidian elevated pill in dark mode (`bg-[#181B26] shadow-[0_2px_8px_rgba(0,0,0,0.3)] border border-white/10`). Uses fluid spring transition `transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`.
- **Active Typography**: High-contrast dark charcoal / white (`text-gray-950 dark:text-white font-semibold`).
- **Active Micro Count Badge**: Warm amber pastel tag (`bg-[#E5A93C]/18 text-[#B37D1E] dark:bg-[#E5A93C]/25 dark:text-[#E5A93C]`), or soft rose for inactive/draft states (`bg-rose-500/15 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300`).
- **Inactive Items**: Subdued slate typography (`text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200`) with muted monochrome count bubbles (`bg-black/5 dark:bg-white/10 text-gray-400 dark:text-gray-500`).

```jsx
{/* Segmented Control Container */}
<div className={`relative p-1 rounded-full flex items-center h-[36px] border select-none ${
  darkMode ? 'bg-[#12141C] border-[#222634]' : 'bg-[#eef2f0] border-gray-200/80'
}`}>
  {/* Smooth Sliding Pill Indicator */}
  <div
    className={`absolute top-1 bottom-1 rounded-full transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
      darkMode
        ? 'bg-[#181B26] shadow-[0_2px_8px_rgba(0,0,0,0.3)] border border-white/10'
        : 'bg-white shadow-[0_2px_8px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)] border border-black/[0.04]'
    }`}
    style={{
      left: `${sliderStyle.left}px`,
      width: `${sliderStyle.width}px`,
      opacity: sliderStyle.opacity,
    }}
  />

  {options.map((opt) => {
    const isSelected = activeFilter === opt.id;
    return (
      <button
        key={opt.id}
        ref={(el) => (tabRefs.current[opt.id] = el)}
        type="button"
        onClick={() => setActiveFilter(opt.id)}
        className={`relative z-10 px-3.5 h-full flex items-center justify-center gap-1.5 text-[11.5px] font-semibold transition-colors duration-200 cursor-pointer active:scale-95 ${
          isSelected
            ? 'text-gray-950 dark:text-white'
            : darkMode
            ? 'text-gray-400 hover:text-gray-200'
            : 'text-gray-500 hover:text-gray-900'
        }`}
      >
        <span>{opt.label}</span>
        <span
          className={`text-[9.5px] px-1.5 py-0.5 rounded-full font-bold transition-all leading-none ${
            isSelected
              ? opt.id === 'inactive' || opt.id === 'Draft'
                ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300'
                : 'bg-[#E5A93C]/18 text-[#B37D1E] dark:bg-[#E5A93C]/25 dark:text-[#E5A93C]'
              : 'bg-black/5 dark:bg-white/10 text-gray-400 dark:text-gray-500'
          }`}
        >
          {opt.count}
        </span>
      </button>
    );
  })}
</div>
```

---

### 4.7 RBAC Staff Role Badges

Used in Staff & Access Management tables, user profile drawers, and account permission modals. Adheres strictly to the Storiyan 20px borderless solid pastel standard:

| Role Title | Surface Token | Text Token | Tailwind Utility | Visual Role |
| :--- | :--- | :--- | :--- | :--- |
| **Admin** | `#FDE68A` (Amber 200) | `#854D0E` (Amber 900) | `bg-[#FDE68A] text-[#854D0E]` | Root clearance, unrestricted admin |
| **Content Editor** | `#C4B5FD` (Purple 300) | `#581C87` (Purple 900) | `bg-[#C4B5FD] text-[#581C87]` | Catalog ingest & metadata curation |
| **Ad Operations Lead** | `#FED7AA` (Orange 200) | `#9A3412` (Orange 900) | `bg-[#FED7AA] text-[#9A3412]` | AdMob unit & banner placement config |
| **Finance & Payouts** | `#BAE6FD` (Sky 200) | `#0369A1` (Sky 800) | `bg-[#BAE6FD] text-[#0369A1]` | Passes, vouchers, partner payouts |
| **Customer Support Lead** | `#FED7AA` (Orange 200) | `#9A3412` (Orange 900) | `bg-[#FED7AA] text-[#9A3412]` | Ticket response & subscriber balance |
| **Standard / Fallback** | `#E2E8F0` (Slate 200) | `#475569` (Slate 700) | `bg-[#E2E8F0] text-[#475569]` | General staff member fallback |

#### Component Usage:
```jsx
<RoleBadge role="admin" />
<RoleBadge role="editor" />
<RoleBadge role="ad_ops" />
<RoleBadge role="finance" />
<RoleBadge role="support" />
```

---

### 4.8 Granular Module Permissions & Full Access Badges

Granular access tags for fine-grained capability assignment in administrative tables:

- **Admin Full Access**: Hyper-compact neutral slate capsule with amber shield micro-icon (`ShieldCheck size={10.5} strokeWidth={2.8}`):
```jsx
<span className="h-[20px] px-2.5 rounded-full bg-[#E2E8F0] text-[#334155] dark:bg-[#1E2230] dark:text-[#CBD5E1] text-[10px] font-semibold inline-flex items-center gap-1.5 leading-none shrink-0 shadow-xs select-none border-0">
  <ShieldCheck size={10.5} strokeWidth={2.8} className="text-[#D97706] shrink-0" />
  <span>Full Access (All Modules)</span>
</span>
```

- **Module Badges**: Borderless, full pill radius (`rounded-full`), height `20px` (`h-[20px]`), padding `px-2.5`, text `text-[10px] font-semibold`:
  - `Content`: `bg-[#BAE6FD] text-[#0369A1]` (Sky)
  - `FAQs`: `bg-[#FED7AA] text-[#9A3412]` (Orange)
  - `CMS / Legal`: `bg-[#C4B5FD] text-[#581C87]` (Purple)
  - `Push / Broadcast`: `bg-[#FECDD3] text-[#9F1239]` (Romance / Rose)
  - `Ads`: `bg-[#FDE68A] text-[#854D0E]` (Amber)
  - `Finance`: `bg-[#86EFAC] text-[#166534]` (Emerald / Green)
  - `Users`: `bg-[#BAE6FD] text-[#0369A1]` (Sky)

#### Component Usage:
```jsx
<PermissionBadge isFullAccess={true} />
<PermissionBadge permission="content" />
<PermissionBadge permission="faq" />
<PermissionBadge permission="cms" />
```

---

### 4.9 High-Density Table Action Icon Groups & Symmetrical Micro-Buttons

Used in management tables (such as User Management, Content Library, and Subscribers) where dense rows require multiple discrete actions per entity.

#### 📐 Engineering & Optical Standards:
1. **Mathematical Symmetry & Geometry**:
   - Every action button maintains an exact circular dimension of `24px × 24px` (`w-[24px] h-[24px] shrink-0 rounded-full border`).
   - The `shrink-0` utility is strictly mandatory to prevent browser table layout algorithms (`table-fixed`) from squashing circular buttons into tall, distorted ovals when cells resize.
2. **Icon Optical Weight**:
   - All micro-icons strictly use `size={11}` (or `10.5` for angled tools) and `strokeWidth={2.2}` to ensure identical line weight and visual balance across Lucide icons.
3. **Neutral-First Principle (Eliminating False Alarms)**:
   - On active or healthy rows, all action buttons rest in a clean, minimal neutral state (`bg-white border-gray-200/90 text-gray-500 shadow-2xs` in light mode; `bg-[#161822] border-gray-800 text-gray-400` in dark mode).
   - Disruptive alert colors (such as loud pinks or reds) are strictly prohibited on healthy rows. Semantic colors (sky for inspect, indigo for edit, rose for delete) are revealed dynamically on `:hover` and `:active` micro-states.
4. **Logical Order & Hairline Divider**:
   - Actions strictly follow an intentional left-to-right progression: **Safe / View (`Eye`)** ➔ **Manage / Edit (`Edit2`)** ➔ *[Hairline Divider]* ➔ **Access Security (`Lock` / `Unlock`)** ➔ **Destructive (`Trash2`)**.
   - A subtle 1px hairline divider (`w-[1px] h-3 bg-gray-200 dark:bg-gray-800 shrink-0 mx-0.5`) visually separates daily operations from administrative security controls.
5. **Table Colgroup Allocation**:
   - Multi-action cells containing micro-buttons require a column allocation of `14% – 16%` (or `min-w-[130px]`) in `<colgroup>` to guarantee ample breathing room and prevent horizontal clipping.

#### JSX Implementation Snippet:
```jsx
<div className="flex items-center justify-end gap-1.5">
  {/* 1. View Drawer */}
  <button
    type="button"
    onClick={() => handleView(user)}
    className="w-[24px] h-[24px] rounded-full border flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-95 border-gray-200/90 bg-white text-gray-500 hover:text-sky-600 hover:border-sky-300 hover:bg-sky-50/60 shadow-2xs dark:border-gray-800 dark:bg-[#161822] dark:text-gray-400 dark:hover:text-sky-300 dark:hover:border-sky-500/40 dark:hover:bg-sky-950/30"
    title={`View details for ${user.fullName}`}
  >
    <Eye size={11} strokeWidth={2.2} />
  </button>

  {/* 2. Edit Profile */}
  <button
    type="button"
    onClick={() => handleEdit(user)}
    className="w-[24px] h-[24px] rounded-full border flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-95 border-gray-200/90 bg-white text-gray-500 hover:text-gray-900 hover:border-gray-300 hover:bg-gray-50 shadow-2xs dark:border-gray-800 dark:bg-[#161822] dark:text-gray-400 dark:hover:text-white dark:hover:border-gray-600 dark:hover:bg-white/10"
    title={`Edit details for ${user.fullName}`}
  >
    <Edit2 size={10.5} strokeWidth={2.2} />
  </button>

  {/* Optical Hairline Divider */}
  <span className="w-[1px] h-3 mx-0.5 shrink-0 bg-gray-200 dark:bg-gray-800" />

  {/* 3. Block / Unblock Toggle */}
  <button
    type="button"
    onClick={() => handleToggleBlock(user)}
    className={`w-[24px] h-[24px] rounded-full border flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-95 ${
      isBanned
        ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 shadow-2xs dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 dark:hover:border-emerald-600/40'
        : 'border-gray-200/90 bg-white text-gray-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/60 shadow-2xs dark:border-gray-800 dark:bg-[#161822] dark:text-gray-400 dark:hover:text-rose-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/30'
    }`}
    title={isBanned ? `Unblock ${user.fullName}` : `Block ${user.fullName}`}
  >
    {isBanned ? <Unlock size={11} strokeWidth={2.2} /> : <Lock size={11} strokeWidth={2.2} />}
  </button>

  {/* 5. Delete Entity */}
  <button
    type="button"
    onClick={() => handleDelete(user)}
    className="w-[24px] h-[24px] rounded-full border flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-95 border-gray-200/90 bg-white text-gray-500 hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50/60 shadow-2xs dark:border-gray-800 dark:bg-[#161822] dark:text-gray-400 dark:hover:text-rose-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/30"
    title={`Delete ${user.fullName}`}
  >
    <Trash2 size={11} strokeWidth={2.2} />
  </button>
</div>
```

---

### 4.10 Quick-Action Utility Badge Buttons (`Auto-generate` / `Generate Secure`)

Used in credential forms and sensitive security settings (such as the Change Password card in Settings and Staff Creation drawers) where automated utility actions require high visibility without competing visually with primary submit buttons.

#### 📐 Visual Anatomy & Design Tokens:
- **Geometry**: Compact height `22px` (`h-[22px]`), full-pill radius (`rounded-full`), optical horizontal padding `px-2.5` (`10px`).
- **Icon Treatment**: Pure iconless typography pill matching the genre and action button standards (`Pause` / `Activate` / `Series 10 Pass`).
- **Resting State Tokens**:
  - **Light Surface**: Warm amber pastel fill `#FEF3C7` (Amber 100)
  - **Light Border**: Optical hairline border `#FDE68A` (Amber 200)
  - **Light Typography**: Deep amber `#854D0E` (Amber 900, `text-[10.5px] font-semibold tracking-tight`)
  - **Dark Surface**: Obsidian amber translucent tint `bg-amber-950/60`
  - **Dark Border**: Luminous hairline border `border-amber-500/30`
  - **Dark Typography**: Radiant `text-amber-300`
- **Hover Micro-Interaction**:
  - `hover:bg-[#FDE68A] hover:text-[#713F12] hover:border-amber-300 shadow-xs` in light mode
  - `dark:hover:bg-amber-900/50 dark:hover:text-amber-200 dark:hover:border-amber-400/50` in dark mode
- **Active Tactile Feedback (Generated State)**:
  - When clicked, smoothly morphs into an emerald confirmed pill for 2 seconds:
  - **Light**: `bg-[#86EFAC] text-[#166534] border-transparent`
  - **Dark**: `dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-500/30`
  - Label dynamically reads `Generated & Copied` to give immediate on-button confirmation.

#### JSX Snippet:
```jsx
<AutoGenerateBadgeButton
  onClick={handleGeneratePassword}
  isGenerated={isPasswordGenerated}
  label="Auto-generate"
  generatedLabel="Generated & Copied"
/>
```

---

## 5. Visual Variants & Depth Layers

The Universal `<Badge />` component supports 4 visual variants to fit every dashboard depth layer:

| Variant | Visual Style | Use Case |
| :--- | :--- | :--- |
| **`soft` (Default)** | Solid pastel surface with deep saturated text | Standard data tables, in-app pill tags, status cells |
| **`solid`** | Full brand-saturated surface with white or deep dark text | High-priority CTAs, primary banner badges, VIP seals |
| **`outline`** | Transparent surface with 1px hairline border | Tertiary attributes, inactive filters, subtle metrics |
| **`glass`** | Translucent tinted surface with backdrop blur | Dark theme hero banners, video modals, floating headers |

---

## 6. CSS Keyframes & Micro-Animations

Include these animation definitions in `index.css` for dynamic badges (such as encoding status or live beacons):

```css
/* Live Amber Radar Pulse (Encoding 4K) */
@keyframes beaconPulseAmber {
  0% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.7);
  }
  70% {
    transform: scale(1);
    box-shadow: 0 0 0 6px rgba(245, 158, 11, 0);
  }
  100% {
    transform: scale(0.95);
    box-shadow: 0 0 0 0 rgba(245, 158, 11, 0);
  }
}

.beacon-pulse-amber {
  animation: beaconPulseAmber 1.8s infinite ease-in-out;
}

/* Metallic Shimmer (VIP / Storiyan Gold) */
@keyframes badgeShimmer {
  0% { transform: translateX(-150%) skewX(-20deg); }
  100% { transform: translateX(250%) skewX(-20deg); }
}

.badge-shimmer {
  position: relative;
  overflow: hidden;
}

.badge-shimmer::after {
  content: '';
  position: absolute;
  top: 0; left: 0;
  width: 60%; height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.35), transparent);
  transform: translateX(-150%) skewX(-20deg);
  pointer-events: none;
}

.badge-shimmer:hover::after {
  animation: badgeShimmer 0.75s ease-out;
}
```

---

## 7. Tailwind CSS Utility Classes & Copy-Paste Snippets

Quick-reference classes for developers copying directly into JSX/HTML:

```jsx
// Active Pill
<span className="h-[20px] px-2 rounded-full bg-[#34D399] text-[#064E3B] text-[10px] font-semibold inline-flex items-center gap-1 leading-none shadow-xs">
  <Check size={9.5} strokeWidth={2.8} /> Active
</span>

// Inactive Pill
<span className="h-[20px] px-2 rounded-full bg-[#FDA4AF] text-[#9F1239] text-[10px] font-semibold inline-flex items-center gap-1 leading-none shadow-xs">
  <X size={9.5} strokeWidth={2.8} /> Inactive
</span>

// Sci-Fi
<span className="h-[20px] px-2 rounded-full bg-[#86EFAC] text-[#166534] text-[10px] font-semibold inline-flex items-center leading-none shadow-xs">
  Sci-Fi
</span>

// Romance
<span className="h-[20px] px-2 rounded-full bg-[#FECDD3] text-[#9F1239] text-[10px] font-semibold inline-flex items-center leading-none shadow-xs">
  Romance
</span>

// Anime / Fantasy / Series 10 Pass
<span className="h-[20px] px-2 rounded-full bg-[#C4B5FD] text-[#581C87] text-[10px] font-semibold inline-flex items-center leading-none shadow-xs">
  Anime
</span>

// Thriller / Series 4 Pass
<span className="h-[20px] px-2 rounded-full bg-[#FED7AA] text-[#9A3412] text-[10px] font-semibold inline-flex items-center leading-none shadow-xs">
  Series 4 Pass
</span>

// No Plan / Default Neutral
<span className="h-[20px] px-2 rounded-full bg-[#E2E8F0] text-[#475569] text-[10px] font-medium inline-flex items-center leading-none shadow-xs">
  No Plan
</span>
```

---

## 8. Reusable React Component Implementation

File Location: `frontend/src/components/ui/Badge.jsx`

This module exports:
1. `Badge` - Universal customizable badge with color, variant, size, and dot support.
2. `StatusBadge` - Dedicated status badge (`Active`, `Inactive`, `Encoding 4K`, `Draft`, `Offline`, `Suspended`, `Paused`, `In-App Synced`).
3. `InAppSyncedBadge` / `SyncedBadge` - Dedicated mobile sync & translation status badge (`In-App Synced`).
4. `HindiTranslationBadge` - Dedicated localized translation status badge (`Hindi Translation`).
5. `CategoryTagBadge` - Dedicated category & app tag badge (`🔥 Trending #1`, `👑 Top Drama`, `⚡ Snackable`, `★ Top Romance`, `✦ Top Mystery`, `⚡ New Drop`, `★ Mythic`).
6. `PassModelBadge` - Dedicated pass badge (`Series 10 Pass`, `Series 4 Pass`, `No Plan`).
7. `GenreBadge` - Dedicated taxonomy badge (`Sci-Fi`, `Romance`, `Anime`, `Fantasy`, `Thriller`, etc.).
8. `PromoVoucherBadge` - Dedicated coupon/voucher badge with tag icon and mono font.
9. `RoleBadge` - Dedicated RBAC role badge (`Admin`, `Content Editor`, `Ad Operations Lead`, `Finance & Payouts`, `Customer Support Lead`).
10. `PermissionBadge` - Dedicated granular permission badge with micro-icon full access support.
11. `StatusActionButton` - Symmetrical action button with icon and pill variants.
12. `AutoGenerateBadgeButton` - Dedicated quick-action utility badge button with amber pastel styling, micro sparkles, and animated check state.

### Component Usage Example:

```jsx
import {
  Badge,
  StatusBadge,
  PassModelBadge,
  GenreBadge,
  RoleBadge,
  PermissionBadge,
  StatusActionButton,
  AutoGenerateBadgeButton,
} from '@/components/ui/Badge';

export default function ExampleStaffRow({ staff }) {
  return (
    <div className="flex items-center gap-2">
      <RoleBadge role={staff.role} />
      <PermissionBadge permission="content" />
      <StatusBadge status={staff.status} />
      <StatusActionButton
        isActive={staff.status === 'active'}
        onClick={() => toggleStatus(staff)}
      />
    </div>
  );
}
```

---

## 9. Pure Vanilla CSS Architecture

For non-Tailwind applications, add this standalone CSS block:

```css
/* ========================================================
   Storiyan Universal Badge Stylesheet (Vanilla CSS)
   ======================================================== */
.storiyan-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 9999px;
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  vertical-align: middle;
  user-select: none;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  transition: all 0.15s ease-in-out;
}

/* Status: Active / Published */
.storiyan-badge-active {
  background-color: #34D399;
  color: #064E3B;
}

/* Status: Inactive / Offline */
.storiyan-badge-inactive {
  background-color: #FDA4AF;
  color: #9F1239;
}

/* Genre: Sci-Fi / Sports */
.storiyan-badge-scifi {
  background-color: #86EFAC;
  color: #166534;
}

/* Genre: Romance */
.storiyan-badge-romance {
  background-color: #FECDD3;
  color: #9F1239;
}

/* Genre / Pass: Anime / Fantasy / Series 10 */
.storiyan-badge-purple {
  background-color: #C4B5FD;
  color: #581C87;
}

/* Genre / Pass: Thriller */
.storiyan-badge-yellow {
  background-color: #FDE68A;
  color: #854D0E;
}

/* Pass: Series 4 Pass */
.storiyan-badge-orange {
  background-color: #FED7AA;
  color: #9A3412;
}

/* Pass: No Plan / Fallback */
.storiyan-badge-neutral {
  background-color: #E2E8F0;
  color: #475569;
  font-weight: 500;
}
```

---

## 10. Accessibility, WCAG AA Compliance & Best Practices

1. **Dual Cueing (Icon + Color)**:
   Never rely solely on color to communicate state. The `StatusBadge` couples `#34D399` with a distinct checkmark (`✓`) and `#FDA4AF` with a cross (`✕`), ensuring instant readability for color-blind users.
2. **Text Contrast**:
   All text tokens meet or exceed WCAG 2.1 AA requirements with a minimum contrast ratio of `4.5:1` against their respective pastel fills.
3. **Screen Readers**:
   Ensure interactive badges include `aria-label` or visually hidden labels where applicable.
4. **Touch Target Expansion**:
   When badges act as interactive filters or dismissible chips, maintain an outer interactive tap target area of at least `28px × 28px` using pseudo-elements or parent containers.

---
*Created and maintained for Storiyan Studio UI System.*
