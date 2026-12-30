---
name: "SF.gov for Field Work"
description: "High-contrast, sunlit-legible SF.gov design system tuned for mobile field technicians and Pestec staff."
---

# Design system: SF.gov for field work

Applies to both apps: **SF Vector Activity and Treatment Tracker** (technicians, mostly on phones outdoors) and
**Pestec Treatment Report** (Pestec staff on phones). The spec says "use the SF.gov brand kit", so
the brand is SF.gov as it looks live today, tuned for field use: big tap targets, strong contrast,
nothing decorative.

Tokens live in `apps/*/src/index.css` (CSS variables) and `apps/*/tailwind.config.ts` (Tailwind names).
Pages use the names below, never raw hex values or Tailwind palette colors like `amber-50`.

## Sources

| Source | What we took |
|---|---|
| [sf.gov](https://www.sf.gov/) live site, read 2026-12-19 | Primary `#2A60AF`, link `#1B519E`, header navy `#043578`, light-blue wash `#E9F1FE`, `#AFCCF7` highlight, Roboto Flex + Roboto Slab, 4px corners, flat surfaces, link rows with an arrow |
| [SF Design System](https://design-system.sf.gov/) (npm `sfgov-design-system` 2.5.1, MIT) | Status and data colors (green 4, red 4, yellow 2, data palette), 7:1 contrast goal, underline links, semibold not bold, no italics |
| [USWDS](https://designsystem.digital.gov/) and [CA.gov](https://www.ca.gov/) | Cross-check of the government pattern: one blue action color, 4–5px corners, visible focus rings, 16px+ body text |

The live site and the published SF Design System package disagree (the package still has Rubik and
action blue `#495ED4`). We follow the **live site**, because it is what residents and staff see now.

## Color

Light mode is the only mode in use. The `.dark` block in `index.css` keeps the brand if dark mode is
ever switched on.

| Token (Tailwind) | Value | Role |
|---|---|---|
| `background` | `#FCFCFC` | Page canvas |
| `foreground` | `#0B0C0C` | Body text and headings (19:1) |
| `card` / `popover` | `#FFFFFF` | Cards, sheets, menus, header and bottom nav |
| `muted` | `#EEF1F5` | Quiet fills: inactive pills, stripes, skeletons |
| `muted-foreground` | `#4A5261` | Secondary text and help (7.9:1 on white, 6.9:1 on muted) |
| `border` | `#D3DAE4` | Dividers and card outlines (decorative) |
| `input` | `#7A8494` | Form control borders (3.8:1, visible in sunlight) |
| `primary` | `#2A60AF` | Primary buttons, selected states, active nav (white text 6.2:1) |
| `secondary` | `#E9F1FE` on `#001D4E` text | Secondary buttons, info panels, selected rows |
| `link` | `#1B519E` | Text links, always underlined |
| `ring` | `#2A60AF` | Focus ring |
| `accent` = `warning` | `#F9E3A3` on `#5C4200` text | Needs attention: something staff must fix or finish, such as a missing pin, an unfinished Pestec job or test mode (7.4:1) |
| `success` / `success-soft` | `#1B674D` / `#E9F7EC` | Done, treated, reviewed |
| `destructive` / `destructive-soft` | `#9B3921` / `#F5E9E5` | Errors, delete, archive |
| `brand` / `brand-soft` | `#043578` / `#AFCCF7` | Header navy and the highlight used on it |
| `surface-container-*` | `#FFFFFF` → `#DFE5EE` | M3 tonal surface hierarchy (`lowest`, `low`, `default`, `high`, `highest`) for flat depth without heavy shadows |
| `inverse-surface` / `inverse-on-surface` | `#1E2430` / `#F7F8FA` | High-contrast inverse containers for M3 snackbars and plain tooltips |
| `chart-1`…`chart-5` | `#2A60AF` `#E0A81A` `#1B674D` `#C55236` `#7D61B3` | Map layers and charts. Always pair with a pin shape or label, never color alone |
| `pill-*` | See "Status badges" below | The exception pill: white fill, gray outline, red or yellow dot. Used only through `<Badge tone>` |

Rules: one action color (blue). `accent` yellow on buttons, banners and counts only means staff
need to act, never decoration. Status is always text plus color, not color alone. No gradients.

### Material 3 State Layers

Interactive elements communicate state changes using translucent **state layers** over their container rather than arbitrary color shifts:
- **Hover**: `8%` opacity (`hover:bg-primary/[0.08]` on neutral/outlined/text controls, `hover:bg-on-primary/[0.08]` on filled controls)
- **Focus & Pressed**: `12%` opacity (`focus-visible:bg-primary/[0.12]`, `active:bg-primary/[0.12]`) plus a `2px` `ring-ring` focus indicator (`ring-offset-2`)
- **Disabled**: `38%` content opacity and `12%` container opacity (`disabled:opacity-50` minimum for outdoor legibility)

```yaml
colors:
  background: "#FCFCFC"
  on-background: "#0B0C0C"
  foreground: "#0B0C0C"
  surface: "#FFFFFF"
  on-surface: "#0B0C0C"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F7F8FA"
  surface-container: "#F1F4F8"
  surface-container-high: "#E8ECF2"
  surface-container-highest: "#DFE5EE"
  on-surface-variant: "#4A5261"
  outline: "#7A8494"
  outline-variant: "#D3DAE4"
  inverse-surface: "#1E2430"
  inverse-on-surface: "#F7F8FA"
  inverse-primary: "#AFCCF7"
  card: "#FFFFFF"
  on-card: "#0B0C0C"
  popover: "#FFFFFF"
  muted: "#EEF1F5"
  muted-foreground: "#4A5261"
  border: "#D3DAE4"
  input: "#7A8494"
  primary: "#2A60AF"
  on-primary: "#FFFFFF"
  secondary: "#E9F1FE"
  on-secondary: "#001D4E"
  link: "#1B519E"
  ring: "#2A60AF"
  accent: "#F9E3A3"
  on-accent: "#5C4200"
  warning: "#F9E3A3"
  on-warning: "#5C4200"
  success: "#1B674D"
  on-success: "#FFFFFF"
  success-soft: "#E9F7EC"
  on-success-soft: "#1B674D"
  destructive: "#9B3921"
  on-destructive: "#FFFFFF"
  destructive-soft: "#F5E9E5"
  on-destructive-soft: "#9B3921"
  brand: "#043578"
  on-brand: "#FFFFFF"
  brand-soft: "#AFCCF7"
  on-brand-soft: "#043578"
  chart-1: "#2A60AF"
  chart-2: "#E0A81A"
  chart-3: "#1B674D"
  chart-4: "#C55236"
  chart-5: "#7D61B3"
  pill: "#FFFFFF"
  pill-foreground: "#0B0C0C"
  pill-border: "#8491A5"
  pill-danger: "#C55236"
  pill-caution: "#E0A81A"
  pill-caution-ring: "#8A6500"
```

### Status badges

A pill is for an exception only: something wrong, late, or off the normal path. Everything
else is words. This keeps a list calm, so the few pills on it are the rows to look at.

| What it is | How it shows | Tone | Examples |
|---|---|---|---|
| Urgent: act now | White pill, **red** dot | `danger` | Overdue, Needs resend (Edited: resend, No link: resend, May be sent: resend), Needs follow-up, Could not treat, Didn't sync |
| Warning: pending or not complete | White pill, **yellow** dot | `caution` | Not in PUR yet, PUR needs updating, Not confirmed, Not finished, Partly treated, Not baited, Mosquito larvae |
| A label that asks for nothing | White pill, **no dot** | `info` | Backdated |
| Not the real thing | White pill, **no dot** | `test` | Test send, Test mode, Demo |
| Normal, still moving | Plain text in the usual text color | `plain` | Not sent, Sent to Pestec, Awaiting Pestec, Open |
| A level or amount worth finding | Plain text, bold | `strong` | High, 51–75% eaten, All gone |
| Finished, over, or nothing to report | Gray text | `quiet` | Treated, Added to PUR, Closed, None eaten, Couldn't rate |

Rules:

- **Ask "is this an exception?" before drawing a pill.** A normal or finished status, a level,
  a count, a type and an ID are never pills. If most rows on a list would get the pill, it
  isn't an exception: make it text.
- **The pill** is white with a thin gray outline, a colored dot at the left and the label in
  the normal dark text color, on one line (`whitespace-nowrap`). The color is in the dot only.
- **The word carries the meaning, not the dot.** A pill always has words, and a screen reader
  never hears the dot (`aria-hidden`). The yellow dot has a dark ring, so the two dots
  differ without color.
- **Only a pill that asks for action has a dot.** Red and yellow pills do. A label such as
  Backdated and a test pill (Test send, Test mode, Demo) have none: they are tags, not alerts.
- **At most two pills on one card or row.** `arrangeBadges` in the staff app's
  `src/lib/status.ts` decides which, and every screen that can show more than one status
  for a record should call it:
  1. A test pill is always first and never hidden, so nobody acts on a test.
  2. Then the most pressing action, red before yellow: Needs resend (Edited / No link / May be sent),
     Could not treat, Overdue, Needs follow-up, Not finished, PUR needs updating, Not in PUR
     yet, Needs updating, Partly treated, Not confirmed, Mosquito larvae. Two fit when there is no test pill,
     one when there is.
  3. Whatever doesn't fit is plain text on the line below.
  4. Backdated is a pill only when no action pill is shown. Otherwise it is a word after the
     date: "Applied Dec 22, 2026 · Backdated".
- **Every pill has the same solid outline.** No dashed or dotted pill, for a test or anything else.
- **Red** means urgent: wrong, late or to send again. **Yellow** means pending or not complete.
  There is no green, blue or purple pill.
- **Levels** (Low, Moderate, High) are text. Only the word **High** is bold, so a supervisor
  can still scan a list for it. In a line of text write the noun: "**High** activity".
  `LevelText` in the staff app does this.
- **Counts** are text: "2 to review" in bold where staff have to act, plain otherwise.
- **Lists of things seen** (signs, pests, obstructions) are a comma list, not a row of chips.
- **Finished is gray text, not a gray pill.** The gray is `muted-foreground`.
- Text statuses in a row are separated by a middle dot, which `<Badge>` adds by itself.

Draw every one with `<Badge tone="...">` from `packages/components/ui/badge.tsx`. The tones
are in `packages/components/lib/badge-tones.ts`. `src/lib/status.ts` in the staff app is the
one place that says which status gets which words and tone. It never changes a stored value:
`Responded` shows as "Not finished", `76-100%` as "76–100% eaten".

Tokens (`--pill-*` in each app's `index.css`), with contrast measured in the browser:

| Token | Light | Dark | Contrast |
|---|---|---|---|
| `pill` | `#FFFFFF` | `#16233A` (the card color) | |
| `pill-foreground` | `#0B0C0C` | `#E6EBF2` | Words on the pill: 19.6:1 light, 13.1:1 dark |
| `pill-border` | `#8491A5` | `#8A9AB5` | Outline on a white card 3.2:1, on a dark card 5.5:1 |
| `pill-danger` | `#C55236` (SF red 3) | `#E88F75` | Red dot on the pill: 4.5:1 light, 6.5:1 dark |
| `pill-caution` | `#E0A81A` (SF yellow 3) | `#F9E3A3` | Yellow fill of the dot. Too pale alone on white, so it has a ring |
| `pill-caution-ring` | `#8A6500` | `#F9E3A3` | Ring round the yellow dot: 5.3:1 light, 12.4:1 dark |

Gray text for a finished status (`muted-foreground`) is 7.9:1 on white and 7.4:1 on a dark
card. WCAG asks for 4.5:1 for text and 3:1 for the dot and the outline.

Emails and PDFs keep their own pill style (`docs/emails-and-reports/DESIGN.md`).

Bait eaten chart: segments use `fillHex` with a 1px `strokeHex` outline from `ACTIVITY_BADGES`
in `status.ts`, bottom to top in `BAIT_EATEN_CHART_SERIES` order. These are the only hex
values outside `index.css`, because a chart needs literal colors. They are the map pin colors,
with a lighter green, so each step up the stack is darker than the last. The chart keeps its
colors: only the bait-eaten words beside it turned into text.

| Level | Fill | Outline |
|---|---|---|
| None eaten | `#E2E8F0` | `#94A3B8` |
| 1–25% | `#86C9A6` | `#1B674D` |
| 26–50% | `#E0A81A` | `#8A6500` |
| 51–75% | `#C55236` | `#8F3520` |
| 76–100% and All gone | `#7A2414` | `#4A1508` |
| Couldn't rate | white, dashed | `#64748B` |

Neighbors in the stack were checked for people who can't tell red from green or blue from
yellow. The closest pair, 1–25% beside 26–50%, still measures 13 (8 is the least we accept).

## Typography

- **Instrument Sans** (`font-sans` / `font-body` / `font-label`) for everything you read or tap, including `h3` card/subsection headings (`label-lg`), form/field labels (`label-md`), and metadata/table column headers (`label-sm`). **Wix Madefor Display** (`font-headline` / `font-display`) for `h1`–`h2` only (page titles and section headings). **Red Hat Mono** (`font-mono`) for IDs, EPA numbers, and record numbers.
- Weights: 400 body, 500 labels and buttons, 600 headings and emphasis. Avoid 700 and italics.

| Class / Token | Size / line | Use |
|---|---|---|
| `text-xs` / `label-sm` | 12 / 16 | Metadata labels, timestamps, and table column headers |
| `text-sm` / `label-md` | 14 / 20 | Form/field labels, help text, table cells, pills |
| `text-base` / `label-lg` | 16 / 24 | Card and subsection headings (`h3`), body copy, and **every form input** (16px stops iPhone zoom) |
| `text-lg` / `body-lg` | 18 / 26 | Lead text |
| `text-xl` / `headline-sm` | 20 / 28 | Section headings (`h2`) |
| `text-2xl` / `headline-md` | 24 / 30 | Page title on phones (`h1`) |
| `text-3xl` / `headline-lg` | 28 / 34 | Page title on desktop and tablet (`h1`) |
| `text-4xl` / `display-lg` | 32 / 38 | Rare: empty-state or sign-in headline |

Line length for reading text: 60–75 characters (`max-w-prose` or `max-w-2xl`).

Icons: lucide-react

```yaml
typography:
  display-lg:
    fontFamily: "Wix Madefor Display"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
  headline-lg:
    fontFamily: "Wix Madefor Display"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
  headline-md:
    fontFamily: "Wix Madefor Display"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
  headline-sm:
    fontFamily: "Wix Madefor Display"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 26px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 24px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
```

## Spacing and layout

- 4px base (Tailwind default scale). Common steps: 8, 12, 16, 24, 32.
- Phone: 16px page padding, 12–16px between cards, 16px inside cards.
- Desktop: 32px page padding, 24px inside cards, content up to 1440px; forms and detail text up to 768px.
- **Tap targets at least 44px** (`h-11`, or `min-h-tap` / `min-w-tap`), with 8px between neighbours.
- One column on phones. Primary action in a sticky bar at the bottom of long forms.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  tap: 44px
```

## Shape and depth

Material 3 uses a progressive **shape scale** paired with flat tonal surfaces and minimal, functional elevation:
- **Extra Small (`4px` / `rounded`, `rounded-sm`, `rounded-md`)**: Outlined text fields, snackbars, and plain tooltips.
- **Small (`8px` / `rounded-lg`)**: Filter chips, list icon containers, data tables, banners, and menus.
- **Medium (`12px` / `rounded-xl`)**: Cards, rich tooltips, and tablet navigation popovers.
- **Large (`16px` / `rounded-2xl`)**: Floating Action Buttons (FABs) and side sheets.
- **Extra Large (`28px` / `rounded-3xl`)**: Basic/confirmation dialogs (`rounded-3xl`) and modal bottom sheets (`rounded-t-3xl`).
- **Full (`9999px` / `rounded-full`)**: Common buttons, icon buttons, segmented buttons, search bars, navigation indicators, badges, and pills.

**Tonal Elevation (Levels 0–3):**
- **Level 0 (Flat)**: Page canvas (`background`) and inline content (`surface`).
- **Level 1 (Contained)**: Cards, tables, and lists (`surface` + `1px` `border`, or `surface-container-low`), hairline `shadow` only when needed. No cards inside cards.
- **Level 2 (Sticky / Overlay)**: App bars, navigation rail/drawer, menus, and snackbars (`surface` or `surface-container` + `shadow`).
- **Level 3 (Floating)**: Dialogs, FABs, rich tooltips, and search bars (`surface` or `surface-container-high` + `shadow-md`, `0 4px 12px`).

```yaml
rounded:
  DEFAULT: 4px
  sm: 4px
  md: 4px
  lg: 8px
  xl: 12px
  2xl: 16px
  3xl: 28px
  full: 9999px
```

## Motion & Micro-interaction

Motion is minimal, fast, and purely functional for outdoor field use. Interactive state changes land immediately; sheets and drawers enter with a crisp deceleration. Nothing loops or animates decoratively, and `prefers-reduced-motion` is respected.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Components

- **Buttons (Material Design 3 All Buttons)**: full-pill (`rounded-full`) common buttons across five emphasis levels—**Filled** (`bg-primary text-on-primary`, hover `bg-link`), **Filled tonal** (`bg-secondary text-on-secondary`, hover `bg-brand-soft`), **Elevated** (`bg-surface text-primary border border-border shadow-sm`, hover `bg-primary/[0.08]`), **Outlined** (`bg-surface text-primary border border-input`, hover `bg-primary/[0.08]`), and **Text** (`text-primary`, hover `bg-primary/[0.08]`)—plus **Destructive** (`bg-destructive text-on-destructive`). All buttons maintain `min-h-tap` (44px+ touch target), `label-lg`/`label-md` weight 500, 2px `ring` focus with 2px offset, and 50% disabled opacity. **Icon buttons** (`Standard`, `Filled`, `Filled tonal`, `Outlined`) use `min-h-tap min-w-tap rounded-full`. **Segmented buttons** use a connected `rounded-full border border-input divide-x divide-input` group with `bg-secondary text-on-secondary` + leading checkmark for the selected segment. **FABs** use `rounded-2xl` (16px) with `shadow-md`.
- **Links**: `link` color, underlined. SF.gov "link row" for lists of destinations: full-width row,
  blue text, arrow at the right, 44px+ tall.
- **Inputs & Dropdowns (Material Design 3 Outlined)**: white (`bg-surface`), `1px` `border-input` (`#7A8494`), `4px` corners (`rounded`), `44px+` tall (`min-h-tap`), `16px` text (`text-body-md`) to prevent iPhone auto-zoom, and a `2px` `primary` active indicator on focus (`focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary`). Dropdowns (`<select>`) use `appearance-none pr-10` with a trailing `chevron-down` icon. Static label above (`label-md`), help below (`body-sm text-muted-foreground`), and error text in `destructive` with `border-2 border-destructive` on invalid fields.
- **Cards**: white, 1px `border`, 4px corners, hairline shadow or none. No cards inside cards.
- **Status badges**: a white pill with a colored dot for an exception, plain or gray text for
  everything else. See "Status badges" under Color.
  `src/lib/status.ts` is the one place that maps a status to its words and tone. Don't style a
  badge with `bg-*` or `text-*` classes on the page.
- **Banners**: soft background + matching text (`warning`, `success-soft`, `destructive-soft`,
  `secondary`), icon at the left, one sentence on what to do, with M3 pill action/dismiss buttons.
- **Snackbars (Material Design 3)**: high-contrast inverse surface (`bg-foreground text-surface`, `rounded` 4px, `min-h-[48px]`, `shadow-md`) anchored at the bottom of the viewport (`bottom-24` above mobile nav, `bottom-xl right-xl` on desktop/tablet) for brief save, send, or undo confirmations (`role="status" aria-live="polite"`), with an optional `text-secondary` pill action (`Undo` / `View`) and dismiss button.
- **Lists & Data Tables (Material Design 3)**:
  - **Lists**: `divide-y divide-border rounded-lg border border-border bg-surface` containers with `min-h-[56px]` (one-line), `min-h-[72px]` (two-line), or `min-h-[88px]` (three-line) items, `px-md` horizontal padding, `w-10 h-10` leading icon/avatar containers (`rounded-lg bg-secondary text-on-secondary` or `rounded-full`), `label-lg` headline, `body-sm text-muted-foreground` supporting text, trailing `tabular-nums` metadata + chevron, and `hover:bg-primary/[0.08]` state layers.
  - **Data Tables**: `rounded-lg border border-border bg-surface overflow-x-auto` with a `56px` (`h-14`) `bg-muted/60 border-b border-border` header row (`label-sm text-muted-foreground`, sortable column buttons with `arrow-up-down` / `arrow-down`), `min-h-[52px]` data rows with `divide-y divide-border`, `hover:bg-primary/[0.04]` row hover state, `bg-secondary/40` selected-row state, and `tabular-nums` dates/counts.
- **Header**: SF.gov navy (`brand`) single-row app bar with the white City and County of San Francisco seal
  (`src/assets/sf-seal-white.webp`, 96px render of sf.gov's 2026 seal, shown at 36–40px), app name
  and section in white, and `Test mode` pill + `Settings` icon at the top right. Navigation sits in the
  breakpoint-appropriate Material Design 3 container below the header: bottom Navigation Bar on phones,
  left Navigation Rail on tablets, and left Standard Navigation Drawer on desktop.
- **Tabs (Material Design 3 Primary Tabs)**: full-width `bg-surface` tablist with a 1px `border-border` bottom divider. Each tab has `min-h-[48px]`, `font-label text-label-md tabular-nums whitespace-nowrap`, and a `focus-visible` inset `ring`. Active tabs use `text-primary` and a `3px` rounded-top `bg-primary` bottom indicator; inactive tabs use `text-muted-foreground` with `hover:text-foreground hover:bg-muted/60`. Use fixed equal-width (`grid-cols-*`) or left-aligned (`flex`) tabs when labels fit cleanly, and horizontally scrollable tabs (`overflow-x-auto`) on phones when 4+ tabs or long labels would wrap. Optional status dots (`bg-pill-danger` or `bg-pill-caution` with `ring-1 ring-pill-caution-ring`) pair with text, never replace it. Support `ArrowLeft`/`ArrowRight` keyboard navigation.
- **Navigation Bar (Material Design 3 Navigation Bar — Mobile)**: fixed bottom bar on phones (`80px` / `h-20` height, `bg-surface`, `1px` `border-border` top divider) for 5 top-level destinations (`Complaints`, `Map`, `Log`, `Requests`, `More`). Every destination wraps its `20px` icon in a `64px × 32px` (`w-16 h-8 rounded-full`) indicator container so icons never shift vertically. The active destination (`aria-current="page"`) uses `bg-secondary text-on-secondary` on the pill and `font-medium text-primary` on its `label-sm` label; inactive destinations use `text-muted-foreground` with `group-hover:bg-muted/60`. Small attention dots (`w-2 h-2 rounded-full bg-pill-danger`, e.g., on `More`) anchor inside the `w-16 h-8` pill container (`top-1 right-4`), and every item includes `focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`.
- **Navigation Rail (Material Design 3 Navigation Rail — Tablet)**: `96px` (`w-24`) sticky left rail (`bg-surface`, `1px` `border-border` right divider) with `56px × 32px` (`w-14 h-8 rounded-full`) indicator pills around each `20px` icon, `label-sm` text below, an anchored `bg-warning text-on-warning` count badge (`81`) on `Review`, and a `More` popover (`#tablet-more-menu`) opening beside the rail for secondary destinations (`Locations`, `PUR Log`, `Email samples`, `Settings`).
- **Navigation Drawer (Material Design 3 Standard Navigation Drawer — Desktop)**: `240px` (`w-60`) sticky left drawer (`bg-surface`, `1px` `border-border` right divider) with `48px` (`min-h-[48px]`) full-pill destinations (`rounded-full`, `bg-secondary text-on-secondary font-medium` when active) grouped into `Field work` (`Complaints`, `Map`, `Log activity`, `Review` with `81` trailing pill, `Requests`) and `Records & admin` (`Locations`, `Pestec results`, `PUR Log`, `Email samples`).
- **Radio Buttons (Material Design 3)**: native `<input type="radio" class="peer sr-only">` inside `<fieldset>` with a `<legend>`, rendering a `20px × 20px` (`w-5 h-5`) outer circle (`border-2`, `border-muted-foreground` unselected, `border-primary` selected), a centered `10px × 10px` (`w-2.5 h-2.5`) `bg-primary` inner dot, a `40px × 40px` (`w-10 h-10 rounded-full`) hover/focus state layer (`group-hover:bg-primary/[0.08]`, `peer-focus-visible:ring-2 peer-focus-visible:ring-ring`), and a `min-h-tap` (44px+) touch target. Use inline for 2–4 short mutually exclusive choices (such as map count metric, pest type, or treatment target) and stacked option cards when choices carry supporting metadata (such as location or merge target).
- **Checkboxes (Material Design 3)**: native `<input type="checkbox" class="peer sr-only">` rendering an `18px × 18px` (`w-[18px] h-[18px] rounded-[2px] border-2`) box (`border-muted-foreground` unchecked, `border-primary bg-primary` with white `on-primary` checkmark when checked), a `40px × 40px` (`w-10 h-10 rounded-full`) hover/focus state layer, and a `min-h-tap` (44px+) touch target. Use for multi-select groups (such as "What did you see?"), independent boolean toggles (such as "Compare with the period before"), and table/list row selection.
- **Filter Chips (Material Design 3)**: `rounded-lg` (`8px` corners) toggle chips (`min-h-[36px]` or `min-h-tap` on phones) with `border border-input bg-surface text-foreground` when unselected and borderless `bg-secondary text-on-secondary` with a leading checkmark (or colored layer dot) when selected (`aria-pressed="true"`).
- **Switches (Material Design 3)**: native `<input type="checkbox" role="switch" class="peer sr-only">` rendering a `52px × 32px` (`w-[52px] h-8 rounded-full`) track (`bg-muted border-2 border-input` when off; `bg-primary border-primary` when on) and a thumb that scales from `16px` (`bg-muted-foreground`) to `24px` (`bg-on-primary` with checkmark) when on, inside a `min-h-tap` touch target.
- **Dialogs & Bottom Sheets (Material Design 3)**: Basic and confirmation dialogs use `rounded-[28px]` (`28px`) containers (`bg-surface border border-border p-xl shadow-md`) over a `bg-foreground/30` scrim, with `headline-sm` title, `body-md` supporting text, and right-aligned pill Text + Filled (or Destructive) actions. Mobile modal bottom sheets (such as `#mobile-more-drawer`) use `rounded-t-[28px]` above the `h-20` bottom navigation bar (`bottom-20`), with a centered `32px × 4px` (`w-8 h-1 rounded-full bg-muted-foreground/40`) drag handle. Tablet navigation popovers (`#tablet-more-menu`) use `rounded-xl`.
- **Progress Indicators (Material Design 3)**: 4px (`h-1`) linear progress bars (`bg-secondary` track, `bg-primary` active indicator, trailing `w-1 h-1` stop indicator) for queue completion and sync progress, plus `w-10 h-10` / `w-5 h-5` circular SVG spinners (`text-secondary` track, `text-primary animate-spin` arc).
- **Search Bars (Material Design 3)**: full-pill (`rounded-full`) container (`min-h-[48px]` / `h-12`, `bg-surface-container-high` or `bg-surface border border-input`) with a leading `search` icon, a borderless `<input class="border-0 focus:ring-0 bg-transparent text-body-md">`, and a trailing clear icon button when non-empty.
- **Menus (Material Design 3)**: `bg-surface border border-border rounded-lg shadow-md py-xs min-w-[160px] max-w-[280px]` containers with `min-h-[48px]` items (`px-md label-md text-foreground`), `hover:bg-primary/[0.08]` state layers, selected checkmark state (`bg-secondary/60 text-on-secondary`), and `1px` `border-border` dividers.
- **Tooltips (Material Design 3)**:
  - **Plain tooltips**: `bg-inverse-surface text-inverse-on-surface` (or `bg-foreground text-surface`), `rounded` (`4px`), `px-sm py-xs`, `label-sm`, `whitespace-nowrap`, `pointer-events-none`, triggered on hover and `focus-within` via `aria-describedby`.
  - **Rich tooltips**: `bg-surface border border-border rounded-xl shadow-md p-lg max-w-[320px]` popovers with an optional `label-md` subhead, `body-sm text-muted-foreground` explanation, and optional `Text` action button.
- **Map**: layers use `chart-*` colors and distinct pin shapes, with a map key.

- **Emails and reports** have their own guide: [docs/emails-and-reports/DESIGN.md](docs/emails-and-reports/DESIGN.md).

### Component Kit files

Styled HTML sticker sheets in `components/`, with `<!-- COMPONENT: name -->`
comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-danger`, `badge-caution`, `badge-status`, `badge-numeric`, `badge-queue-count`, `badge-dot`
- **Banner** → `@components/banner.html` — `banner-info`, `banner-with-action`, `banner-dismissible`
- **Button** → `@components/button.html` — `button-filled`, `button-tonal`, `button-elevated`, `button-outlined`, `button-text`, `button-destructive`, `button-icon-standard`, `button-icon-filled`, `button-icon-tonal`, `button-icon-outlined`, `button-segmented`, `button-fab`, `button-fab-extended`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Checkbox** → `@components/checkbox.html` — `checkbox-group-inline`, `checkbox-standalone`
- **Chip** → `@components/chip.html` — `chip-filter-selected`, `chip-filter-unselected`
- **Dialog & Bottom Sheet** → `@components/dialog.html` — `dialog-basic`, `dialog-destructive`, `bottom-sheet-modal`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-text-error`, `input-field-text-disabled`, `input-field-icon`, `input-field-select`, `input-field-textarea`
- **List & Data Table** → `@components/list.html` — `list-two-line`, `list-three-line`, `data-table`
- **Menu** → `@components/menu.html` — `menu-standard`, `menu-with-selection`
- **Navigation Bar** → `@components/navigation-bar.html` — `navigation-bar-mobile`
- **Progress Indicators** → `@components/progress.html` — `progress-linear-determinate`, `progress-circular`, `progress-circular-sm`
- **Radio Button** → `@components/radio-button.html` — `radio-group-inline`, `radio-group-stacked`
- **Search Bar** → `@components/search-bar.html` — `searchbar-outlined`, `searchbar-tonal`
- **Snackbar** → `@components/snackbar.html` — `snackbar-basic`, `snackbar-with-action`
- **Switch** → `@components/switch.html` — `switch-on`, `switch-off`
- **Tabs** → `@components/tabs.html` — `tabs-primary-fixed`, `tabs-primary-scrollable`, `tabs-primary-with-dot`
- **Tooltip** → `@components/tooltip.html` — `tooltip-plain`, `tooltip-rich`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Icons and imagery

- Icons: lucide-react only, 20px on phones and 16px on desktop, inherit text color. No emoji.
- Photos: only real inspection and treatment photos, 4px corners, with a caption. No stock photos
  or illustrations.

## Accessibility & Field Constraints

- **Touch targets**: minimum `44px × 44px` (`min-h-tap min-w-tap`) with at least `8px` (`gap-sm`) between adjacent interactive controls.
- **Sunlight contrast**: `7:1+` for primary copy (`#0B0C0C` on `#FCFCFC`), `3.8:1+` for input borders (`#7A8494`), and no low-contrast placeholder-only fields.
- **Keyboard & motion**: visible `2px` `ring-ring` focus indicators on every interactive element; all transitions respect `prefers-reduced-motion`.