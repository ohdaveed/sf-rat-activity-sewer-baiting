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
| `chart-1`…`chart-5` | `#2A60AF` `#E0A81A` `#1B674D` `#C55236` `#7D61B3` | Map layers and charts. Always pair with a pin shape or label, never color alone |
| `tone-*` | See "Status badges" below | Badge fills, outlines and text. Used only through `<Badge tone>` |

Rules: one action color (blue). `accent` yellow on buttons, banners and counts only means staff
need to act, never decoration. Status is always text plus color, not color alone. No gradients.

### Status badges

Every badge is a bordered pill: a 1px outline, a light fill and dark text, on one line
(`whitespace-nowrap`), so it never wraps in a table and still reads outdoors on a tablet.
The shape is `BADGE_BASE` and the colors are the tones in
`packages/components/lib/badge-tones.ts`. Draw one with `<Badge tone="info">`, or put
`badgeClass('info')` on a plain element.

The tones are built from the SF.gov colors above, not from a stock palette: grey, action blue,
SF yellow, SF green, SF red and the data purple. A color means one thing everywhere, on a status
and on a scale alike:

- **Grey**: nothing yet, or over. **White with a grey outline**: waiting on someone else.
- **Blue**: sent or handed off.
- **Green**: fine. Done, or low on a scale.
- **Yellow**: worth a look. Unfinished, or the middle of a scale. The full yellow means staff have to act.
- **Red**: bad. Failed, late, or high on a scale. The stronger red is the top of a scale.
- **Purple**: waiting for a supervisor.
- **Dashed**: not the real thing (`test`) or no answer (`unknown`). Nothing else is dashed.

Each tone has a fill, an outline and a text token (`bg-tone-info`, `border-tone-info-border`,
`text-tone-info-foreground`). Light values are below; `.dark` in `index.css` has the dark set.
Text on its fill is 7.8:1 or better in both, measured in the browser. Every outline is 3:1 or
better against a white card, so the pill keeps its shape in glare.

| Tone | Fill / outline / text | Means | Examples |
|---|---|---|---|
| `neutral` | `#EEF1F5` / `#8491A5` / `#333F50` | Not started, over, or a plain tag | Not sent, None eaten, Pending entry, Closed |
| `outline` | white / `#8491A5` / `#333F50` | Waiting on someone else | Awaiting Pestec, Open |
| `unknown` | white / dashed `#667488` / `#4A5261` | Can't be rated or isn't known | Couldn't rate |
| `info` | `#E9F1FE` / `#5E8DD3` / `#123F85` | Sent or handed off | Sent to Pestec, Request Sent |
| `done` | `#E9F7EC` / `#3D9072` / `#14523D` | Finished and checked | Treated, Added to PUR |
| `low` | same as `done` | Low on a scale | Low, 1–25% eaten |
| `caution` | `#FDF3D3` / `#B08600` / `#5C4200` | Unfinished, or the middle of a scale | Not finished, Moderate, 26–50% eaten, Backdated |
| `urgent` | `#F9E3A3` / `#9A7200` / `#3F2E00` | Staff have to act | Needs updating |
| `test` | `#FDF3D3` / dashed `#9A7200` / `#5C4200` | Test or demo only, never the real thing | Test send, Test mode |
| `danger` | `#FAEAE4` / `#C55236` / `#7A2913` | Failed, late or blocked | Needs resend, Overdue, Could not treat |
| `elevated` | same as `danger` | High on a scale | High, 51–75% eaten |
| `critical` | `#F3C9BB` / `#9B3921` / `#4A1508` | The top of a scale | 76–100% eaten, All gone |
| `review` | `#F1ECF9` / `#8E74C2` / `#44297F` | Waiting for a supervisor | To review, Activity logged |

- Low, Moderate and High use the same green, yellow and red as the map pins.
- `low` and `elevated` keep their own names so a scale can get its own look later without
  touching the screens.
- Meaning comes from the words first, then the color. A badge always has words.
- `src/lib/status.ts` in the staff app is the one place that says which status gets which words
  and tone. It never changes a stored value: `Responded` shows as "Not finished", `76-100%` as
  "76–100% eaten".

Bait eaten chart: segments use `fillHex` with a 1px `strokeHex` outline from `ACTIVITY_BADGES`
in `status.ts`, bottom to top in `BAIT_EATEN_CHART_SERIES` order. These are the only hex
values outside `index.css`, because a chart needs literal colors. They are the map pin colors,
with a lighter green, so each step up the stack is darker than the last.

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

- **Roboto Flex** (`font-sans`) for everything you read or tap. **Roboto Slab** (`font-heading`) for
  `h1`–`h3` only, as on SF.gov. **Roboto Mono** (`font-mono`) for IDs and record numbers.
- Weights: 400 body, 500 labels and buttons, 600 headings and emphasis. Avoid 700 and italics.

| Class | Size / line | Use |
|---|---|---|
| `text-xs` | 12 / 16 | Metadata and timestamps only |
| `text-sm` | 14 / 20 | Help text, table cells, pills |
| `text-base` | 16 / 24 | Body and **every form input** (16px stops iPhone zoom) |
| `text-lg` | 18 / 26 | Lead text |
| `text-xl` | 20 / 28 | Card and section titles |
| `text-2xl` | 24 / 30 | Page title on phones |
| `text-3xl` | 28 / 34 | Page title on desktop |
| `text-4xl` | 32 / 38 | Rare: empty-state or sign-in headline |

Line length for reading text: 60–75 characters (`max-w-prose` or `max-w-2xl`).

## Spacing and layout

- 4px base (Tailwind default scale). Common steps: 8, 12, 16, 24, 32.
- Phone: 16px page padding, 12–16px between cards, 16px inside cards.
- Desktop: 32px page padding, 24px inside cards, content up to 1440px; forms and detail text up to 768px.
- **Tap targets at least 44px** (`h-11`, or `min-h-tap` / `min-w-tap`), with 8px between neighbours.
- One column on phones. Primary action in a sticky bar at the bottom of long forms.

## Shape and depth

- `--radius` 4px: buttons, inputs, cards (`rounded`, `rounded-md`, `rounded-lg`, `rounded-xl`).
- `--radius-lg` 8px: sheets, dialogs, the map frame (`rounded-2xl`, `rounded-3xl`).
- `rounded-full` only for badges, pills and avatars.
- Flat surfaces, separated by a 1px `border`. Two shadows: hairline `shadow` for cards,
  `shadow-md` (0 4px 12px) for menus, popovers and sticky bars.

## Components

- **Buttons**: primary (blue fill, white text), secondary (light-blue wash, navy text), quiet
  (text only, underlined on hover), destructive (red fill). 44px tall on phones, 16px text,
  weight 500. Hover darkens to `#1B519E`; focus shows a 2px `ring` with 2px offset (white in the
  navy header, where blue can't be seen); disabled is
  50% opacity and not clickable. A button stays disabled while its own request runs.
- **Links**: `link` color, underlined. SF.gov "link row" for lists of destinations: full-width row,
  blue text, arrow at the right, 44px+ tall.
- **Inputs**: white, 1px `input` border, 44px tall, 16px text, label above (`.field-label`), help
  below (`.field-help`), error text in `destructive` under the field with what to do next.
- **Cards**: white, 1px `border`, 4px corners, hairline shadow or none. No cards inside cards.
- **Status badges**: bordered pills in the tones listed under Color. See "Status badges" under Color.
  `src/lib/status.ts` is the one place that maps a status to its words and tone. Don't style a
  badge with `bg-*` or `text-*` classes on the page.
- **Banners**: soft background + matching text (`warning`, `success-soft`, `destructive-soft`,
  `secondary`), icon at the left, one sentence on what to do.
- **Header**: SF.gov navy (`brand`) bar with the white City and County of San Francisco seal
  (`src/assets/sf-seal-white.webp`, 96px render of sf.gov's 2026 seal, shown at 36–40px), app name
  and section in white. Desktop nav: its own row under the title, active item `brand-soft`,
  Settings as an icon at the top right. Phones keep the bottom nav, with More for the pages that don't fit (white,
  active item in `primary`).
- **Map**: layers use `chart-*` colors and distinct pin shapes, with a map key.

- **Emails and reports** have their own guide: [docs/emails-and-reports/DESIGN.md](docs/emails-and-reports/DESIGN.md).

## Icons and imagery

- Icons: lucide-react only, 20px on phones and 16px on desktop, inherit text color. No emoji.
- Photos: only real inspection and treatment photos, 4px corners, with a caption. No stock photos
  or illustrations.

## Not built yet (the tokens alone don't change these)

1. shadcn `Button` and `Input` still default to 36px (`h-9`), so pages set `h-11`. Shared outline and
   ghost buttons also turn yellow on hover.
