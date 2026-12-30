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
| [sf.gov](https://www.sf.gov/) live site, read 2026-12-19 | Primary `#2A60AF`, link `#1B519E`, header navy `#043578`, light-blue wash `#E9F1FE`, `#AFCCF7` highlight, 4px corners, flat surfaces, link rows with an arrow |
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
| `muted` | `#EEF1F5` | Quiet fills: inactive pills, stripes |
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
| `chart-1`…`chart-5` | `#2A60AF` `#E0A81A` `#1B674D` `#C55236` `#7D61B3` | Map layers and charts. Always pair with a pin shape or label, never color alone |
| `pill-*` | See "Status badges" below | The exception pill: white fill, gray outline, red or yellow dot. Used only through `<Badge tone>` |

Rules: one action color (blue). `accent` yellow on buttons, banners and counts only means staff
need to act, never decoration. Status is always text plus color, not color alone. No gradients.

```yaml
colors:
  background: "#FCFCFC"
  on-background: "#0B0C0C"
  foreground: "#0B0C0C"
  surface: "#FFFFFF"
  on-surface: "#0B0C0C"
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
| Urgent: act now | White pill, **red** dot | `danger` | Overdue, Needs resend (Edited: resend, No link: resend, May be sent: resend), Needs follow-up, Could not treat, Didn't sync, Missing EPA Reg. No. |
| Warning: pending or not complete | White pill, **yellow** dot | `caution` | Not in PUR yet, Not confirmed, Not finished, Partly treated, Not baited, Mosquito larvae |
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
     Could not treat, Overdue, Needs follow-up, Not finished, Not in PUR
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

- **Instrument Sans** (`font-sans`) for everything you read or tap, including `h3` card/subsection headings (`label-lg`), form/field labels (`label-md`), and metadata/table column headers (`label-sm`). **Wix Madefor Display** (`font-heading`) for `h1`–`h2` only (page titles and section headings). **Red Hat Mono** (`font-mono`) for IDs and record numbers.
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

A new named size (`text-label-lg` and so on) also goes in `TEXT_SIZES` in `packages/components/lib/utils.ts`.
Without it, `cn` takes the size for a text color and can drop the real one. A test checks the list.

**Headings** look the same on every page, and each level sits inside the one above it with no level skipped:

| Level | Names | Classes |
|---|---|---|
| `h1` | The page. One per page | `font-headline text-headline-md tracking-tight sm:text-headline-lg` |
| `h2` | A section or a big card | `font-headline text-headline-sm` |
| `h3` | A record in a list, or a part of a section | `font-label text-label-lg font-semibold` |
| `h4` | A part of a record, such as one visit | `font-label text-label-md font-semibold` |

**Labels** sit above what they name, never beside it:

- Over a value to read (`dt`): `font-label text-label-sm font-medium text-muted-foreground`.
- Over a filter or Sort by: the same size, through `FilterSelect`. The first choice says what it leaves in, such as "All dates".
- Over a question in a form: `font-label text-label-md`.
- Column headers: `tableHeadClass`.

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
- From 640px: 24px page padding and 24px inside cards. Content fills the width beside the navigation rail. Card lists add
  columns on wide screens (`card-grid`, `row-grid`) instead of stretching each card.
- **Two columns from 840px** (`min-[840px]:`) where a page has a main part and a supporting part: a complaint, a request, a
  location, Log activity, the map beside the address on Edit and New complaint, and the section links on Settings. The
  Pestec form gets its second column from 1024px. On a phone the same parts stack in reading order.
- Lines of text up to 768px and search boxes up to 720px, however wide the screen is.
- **Tap targets at least 44px** (`h-11`, or `min-h-tap` / `min-w-tap`), with 8px between neighbours. Tick boxes, switches, info
  buttons and edit pencils have 48px, because the thing you see is small.
- One column on phones. Primary action in a sticky bar at the bottom of long forms.
- Switch layouts with CSS, not in code: pages are drawn on the server, which doesn't know the screen.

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

- `--radius` 4px: inputs, menus, messages, the shared `Card` (`rounded`, `rounded-sm`, `rounded-md`).
- `--radius-lg` 8px: page sections, filter chips, the map frame (`rounded-lg`, `rounded-xl`,
  `rounded-2xl`, `rounded-3xl`).
- `rounded-full`: buttons, connected choice buttons, switches, badges and avatars. The shared `Button` sets it, so don't
  add a `rounded-*` class to a button on a page.
- 16px (`rounded-[16px]`): the floating button (`ExtendedFab`) only.
- 28px (`rounded-[28px]`): dialogs, and the top corners of a sheet from the bottom. The shared parts set it.
- Flat surfaces, separated by a 1px `border`. Two shadows: hairline `shadow` for cards,
  `shadow-md` (0 4px 12px) for menus, popovers and sticky bars.
- **Review activity uses shades, not lines**: the page and the rail are `surface-container` (light gray), cards and tables are
  white with no border, and what was seen at a visit sits in a `surface-container-low` block inside the card.

```yaml
rounded:
  DEFAULT: 4px
  sm: 4px
  md: 4px
  lg: 8px
  xl: 8px
  2xl: 8px
  full: 9999px
```

## Motion & Micro-interaction

Motion is minimal, fast, and purely functional for outdoor field use. Interactive state changes land immediately; what opens slows down as it arrives, and what closes leaves a little faster. The values are Material 3's standard set. Dialogs use `surfaceMotion` and menus, pop-ups and pick lists use `menuMotion` (150ms), both in `packages/components/lib/motion-styles.ts`. A section that folds out slides when it is tapped, not when the page opens it. Nothing loops or animates decoratively, and `prefers-reduced-motion` is respected.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0, 0, 0, 1)
  surface-exit:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Components

New components follow [Material 3](https://m3.material.io) for size, shape, spacing and states. SF.gov colors and fonts,
and the choices written on this page, win where the two differ.

- **Buttons**: pill-shaped. Primary (blue fill, white text), secondary (light-blue fill, navy text), outline
  (white, gray border, blue text), quiet (blue text only), destructive (red fill). The shared `Button` is at least 44px tall with
  16px text, weight 500; `size="sm"` is 36px. Hover darkens a primary button to `#1B519E` and gives
  an outline or quiet button a light-blue wash; focus shows a 2px `ring` with 2px offset (white in the navy
  header, where blue can't be seen); pressing shows a slightly stronger wash than hover, so a tap is seen on a phone; disabled is 50% opacity and not clickable. A button stays disabled while its own request runs.
  The gap in `Button` sets the space beside an icon, so don't add a margin to the icon. A button with only an icon is
  `size="icon"`: 48px with a 20px icon and an `aria-label`.
- **Working** (spinner): the shared `Spinner`, always beside words that say what is happening ("Sending…"). It takes the place of the
  button's icon. With reduced motion on, it turns slowly instead of stopping.
- **Links**: `link` color, underlined. SF.gov "link row" for lists of destinations: full-width row,
  blue text, arrow at the right, 44px+ tall.
- **Address links**: the address is the title of a card or row, and it is the link that opens the record (`AddressLink`,
  staff app). IDs and numbers near it are plain text, so a record has one link. A second record in the row, such as the
  complaint a request came from, keeps its own link. On a record's own page the address is the `h1`, so lists there link by number or date.
  Where two records can share an address, `also` adds the number for screen readers.
  A pin with no location opens its complaint, or Area history at that spot. In a table of places, `wholeRow` makes the whole row tappable.
- **What a card or row says**: only what helps someone act. Leave out an empty field, a zero count and anything the page or card
  already says. Where a table cell has to say something, use words ("No request", "Nothing missing"), never a dash.
  A cross street is always "Near 14th Street", and a record with no address says "No address".
- **Inputs**: white, 1px `input` border, 44px tall, 16px text, label above, help
  below (`.field-help`), error text in `destructive` under the field with what to do next.
  The shared `TextField` (`packages/components/ui/text-field.tsx`) puts the label, help, error and character count around
  a control and ties them to it for screen readers.
- **Errors in a form**: shown after a failed Save or Send, under the question they belong to, with an icon so color isn't the only
  sign (`FieldError`). The error takes the place of the help text until it is fixed. Focus moves to the first one
  (`focusProblem`). Say each problem once: a sign with no level says so itself, with no second message for the list.
- **Drop-downs**: the shared `NativeSelect` opens the phone's own list and matches `Input`. Give it only a width.
- **Photos and files**: the shared `FileButton`, an outline button. It shows a spinner while it uploads.
- **Lists where one row is picked**: `RadioRow` inside `choiceRowsClass` (staff app, `ChoiceRows.tsx`): rows at least 56px tall, the whole
  row can be tapped, and the picked row is light blue. Tick boxes in the same kind of list use `choiceRowClass`.
- **Sections that fold out**: the shared `Disclosure`, a native `<details>` with a 48px row and an arrow. `outlined` is the default,
  `filled` is for a gray page and `plain` is a line inside a card. Don't put a button or link in its row.
- **Search boxes**: the shared `SearchBar` (`packages/components/ui/search-bar.tsx`), 48px tall with round ends, a search icon and a 44px
  clear button once there is text. Escape clears it too. Up to 720px wide.
- **Cards**: white, 1px `border`, 4px corners, hairline shadow or none. No cards inside cards. The shared `Card` is
  `outlined` by default; `filled` is gray with no border, and `elevated` is for a card that floats over the map.
- **Status badges**: a white pill with a colored dot for an exception, plain or gray text for
  everything else. See "Status badges" under Color.
  `src/lib/status.ts` is the one place that maps a status to its words and tone. Don't style a
  badge with `bg-*` or `text-*` classes on the page.
- **Banners**: the shared `Banner`: soft background, matching text and the tone's own icon at the left. Say what happened and what to do.
  `warning` means someone has to act or check something, `error` that something failed, `success` that it worked, and `info` that there is
  nothing to do. Buttons go in `action`, outlined unless the banner holds the page's main action. An error is read out at once; use
  `announce="off"` for a message that is just part of the page. One problem under one field is a `FieldError`, not a banner.
- **Empty lists**: the shared `EmptyState`: why the list is empty, then a button for the way on. `dashed` is the default, `solid` with
  `role="alert"` is for a list that didn't load, and `plain` goes inside a card that already has an outline.
- **Tabs**: a full-width white bar with a 1px line under it, each tab at least 48px tall. The chosen tab has `primary` text
  and a 3px `primary` bar under it. Don't put a button inside a tab: a tab is already a button.
- **Connected choice buttons** (one of two to five, such as Table or Cards): the shared `SegmentedButtons`. The picked one has a
  light-blue fill and a check. Where a check doesn't fit, use `mark="bar"`, which adds a solid bar. The fill alone is too pale to show
  the choice. `look="filled"` is for a gray page. Where equal columns are too narrow for the words, let each column fit its own words.
- **Dialogs**: the shared `AlertDialog` and `Dialog`. Title and text start at the left, 24px inside the edge. The buttons sit at the
  right: the way out is a quiet button and the main action a filled one at the far right. When both don't fit on a line, the
  main action goes on top. Don't add sizes, corners or gaps to them on a page. A dialog with several questions is
  `<DialogContent form>`: it fills the screen on a phone, and its buttons stay in view at the bottom on every screen.
- **Menus**: 4px corners, 48px rows, and a light-blue wash on the row in use. A long menu scrolls inside the screen. Yellow is only for "needs attention".
- **Calendar**: 40px round days, 44px tap height. The picked day is solid blue and today has a blue outline. The shared `DatePicker` box looks like
  an input and is 44px tall.
- **Lists to pick from** (such as logged activity): rows at least 72px tall, 16px first line, 14px second line, and a light-blue
  fill on the picked row.
- **Filter chips** (on or off): the shared `FilterChip`, 44px tall. A thin light outline when off, a light-blue fill and a check when on.
  An `icon` gives way to the check. A map layer's own pin is a `mark`, and stays. Put chips that belong together in a `role="group"` with a name.
  Answers on a form keep the solid blue `ChoiceChips`, which are easier to see in sunlight.
- **Loading**: the shared `Loading` around `Skeleton` blocks about the size of what will come. Its `label` says what is loading to a screen
  reader, and is added a moment after the blocks so that it is read out. A button that is working shows a `Spinner`.
- **Checkboxes and switches**: the shared `Checkbox` is an 18px box and `Switch` is 52 by 32px. Both have a 48px tap area. Don't resize the box on a page.
- **Messages** (toasts): dark, with white text and the action in light blue. Don't style the action on the page.
- **Progress**: the shared 4px `Progress` bar, always with the numbers in words above it. A dot marks the end of the track. Use it only for something moving toward done, such as an upload or a form. A count of records is words alone.
- **Data tables**: a gray heading row (`tableHeadClass`), a line between rows, and a light-blue fill on picked rows. Below
  the width a table needs, show cards or blocks.
- **Lists you can tick**: `SelectionBar` on top of the list ("Select all 2", "2 selected", "Clear"). It turns light blue once
  something is ticked and names the filter that is on. The action is an `ExtendedFab` in a `FabDock`: 56px tall, bottom right,
  with an icon and the count ("Check and send (2 locations)"). It shows only while something is ticked, and it is the one
  filled button: buttons in the rows are outlined. Messages appear above it. On the Complaints list, which has several actions and its
  own tick box in the table heading, the bar is an X, the count and quiet buttons.
- **Explanations**: `RichTooltip` for a term that needs a sentence or two (an info button that opens on tap; its action is a quiet button),
  `PlainTooltip` for the name of an icon-only button. Both are in the staff app's `src/components/`.
- **Header**: SF.gov navy (`brand`) bar with the white City and County of San Francisco seal
  (`src/assets/sf-seal-white.webp`, 96px render of sf.gov's 2026 seal, shown at 36–40px), app name
  and section in white, with Settings as an icon at the top right. It is 64px tall from 1024px.
- **Main navigation**: one at a time, the bottom bar white and the rail light gray with no line beside it, active item in `primary` on a `primary/10` pill.
  Below 1024px it is a bottom bar with four pages and More. From 1024px it is a 96px rail on the left with
  up to seven pages and More, each an icon above its label. Labels wrap and are never cut off.
  The Review count is on its icon in the rail, and a dot on More in the bottom bar.
- **Map**: layers use `chart-*` colors and distinct pin shapes, with a map key. A searched address is an open navy ring with four ticks (`foundSpotUrl`), never a filled shape, so it can't be taken for a record.

- **Emails and reports** have their own guide: [docs/emails-and-reports/DESIGN.md](docs/emails-and-reports/DESIGN.md).

## Icons and imagery

- Icons: lucide-react only, 20px on phones and 16px on desktop, inherit text color. Main navigation icons are 20px at every size. No emoji.
- Photos: only real inspection and treatment photos, 4px corners, with a caption. No stock photos
  or illustrations.
