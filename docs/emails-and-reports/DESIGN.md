# Design: notification emails and reports

How every email the apps send, and every report they create, should look and read. The app screens follow the root
[DESIGN.md](../../DESIGN.md). Use the words in [CONTEXT.md](../../CONTEXT.md).

## What this covers

| Output | Reader | Built in |
|---|---|---|
| Baiting request, and its update | Pestec | `baiting-request-email.ts` |
| Treatment failure notice | Pestec | `failure-notice-email.ts` |
| Mosquito alert | Staff | `mosquito-alert-email.ts` |
| Pestec treatment report; mosquitoes seen by Pestec | Staff | `pestec-emails.ts` (Pestec app) |
| Monthly pesticide report | Staff | `pesticide-report-email.ts` |
| Weekday waiting summary (counts and links only) | Staff | `waiting-email.ts` |
| Complaint case file (PDF) | Staff | `complaint-print-pdf.ts`, with its text in `case-file-logic.ts` |
| Spreadsheet downloads (CSV) | Staff | `download-csv.ts` and `csv-file.ts` |

Files are in `apps/rat-complaint-reports/src/lib/` unless noted. The email look is in one file, `email-layout.ts`, kept
identical in both apps. `apps/sf-rat-activity-survey` is older code with no live app, so don't copy its email.

## Principles

1. **Say what to do first.** The title and the line under it answer "what is this?" and "do I need to act?" before any detail.
2. **Text carries every fact.** Pestec pulls data from the emails, and mail apps hide pictures. A map, color or symbol only repeats what the words say.
3. **Say each fact once,** with the same label every time for the same reader. The place in the title, and a due date or warning in the strip, may repeat.
4. **Professional and friendly.** Short sentences, everyday words, "please" when we ask for something.
5. **Private by default.** Send only what the reader needs. See [Privacy](#privacy).

## Color

Emails use the app's colors. Mail apps can't read the app's CSS variables, so `COLORS` in `email-layout.ts` holds the
values. If an app color changes, change it there too. Use the names, and never type a hex value into an email.

| Name | Value | Role | Contrast |
|---|---|---|---|
| `navy` | `#043578` | Header, card edge, table header rule | White on it 11.8:1 |
| `navyText` | `#e9f1fe` | Department and subtitle in the header | 10.3:1 on navy |
| `blue` | `#2a60af` | Main button, blue strip edge | White on it 6.2:1 |
| `link` | `#1b519e` | Links | 7.7:1 on white, 6.8:1 on cards |
| `blueSoft` / `blueText` | `#e9f1fe` / `#001d4e` | Blue strip, quiet button, status pill | 14.4:1 |
| `amberBg` / `amberText` | `#f9e3a3` / `#5c4200` | Amber strip | 7.4:1 |
| `amberBorder` | `#e0a81a` | Amber strip edge only, never text | |
| `text` | `#0b0c0c` | Values and body text | 19.6:1 on white |
| `label` and `muted` | `#4a5261` | Labels, section headings, small print, footer | 7.9:1 on white, 6.9:1 on cards |
| `cardBg` | `#eef1f5` | Place cards | |
| `border` | `#d3dae4` | Rules between sections and rows | |

Pills are in `PILLS`: `high` red (`#9b3921` on `#f5e9e5`, 5.9:1), `info` blue and `neutral` grey. The PDF uses the same
navy, text, label and border colors.

**Rules**
- Text contrast is at least 4.5:1.
- Each colored block sets both its background and its text color, so dark mode can't leave unreadable text. The white body and the footer do too, with `bgcolor` and `background-color`.
- Amber means a warning or a change the reader must notice. It is never a level, so Moderate is grey, as in the app. Blue means the main facts. Use one strip per email at most. An updated baiting request has the amber strip above its blue action block.
- Red is only for the High pill.
- Links are always underlined.

### Dark mode

`DARK` in `email-layout.ts` holds the dark colors. A `@media (prefers-color-scheme: dark)` rule swaps them in by class.
The navy header and the blue buttons stay as they are.

| Class | Put it on | Dark value | Contrast |
|---|---|---|---|
| `hhvc-bg` | The white body and a white footer | `#0f1722` | |
| `hhvc-card` | Grey cards, table headers, a grey footer | `#1b2533` | |
| `hhvc-text` | Values and body text | `#eef2f7` | 16.0:1 on the page, 13.7:1 on cards |
| `hhvc-muted` | Labels, small print, footer | `#b6c0cf` | 9.8:1 and 8.4:1 |
| `hhvc-link` | Links outside a button | `#9ec5ff` | 10.2:1 and 8.7:1 |
| `hhvc-line` | Anything with a grey border | `#37445a` | |
| `hhvc-edge`, `hhvc-rule` | The navy card edge and table header rule | `#7fb0f5` | 8.1:1 on the page |
| `hhvc-blue` | Blue strip, action block, status pill | `#e9f1fe` on `#12305c` | 11.5:1 |
| `hhvc-amber` | Amber strip, test strip | `#f9e3a3` on `#3d2f06` | 10.3:1 |
| `hhvc-high` | The High pill | `#ffb9a6` on `#40190f` | 9.3:1 |

**Rules**
- Every tag that sets a text color inline has one of these classes, apart from white text on the navy and blue. A test checks this.
- Dark mode is an extra. Apple Mail supports the rule. Gmail and Outlook on Windows ignore it and show the light email, or change the colors themselves. The light email must be right first.
- As of Dec 25, 2026 the dark colors were checked in a browser only, not on a real iPhone or Mac.
- Zite's page says "light only" and has no background of its own, so the dark rule also colors `body`.

## Type

Every table cell names the font: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`,
from `FONT` in `email-layout.ts`. That is the system font on each device. Outlook does not always pass the page's font
down into a table, so a cell without it can fall back to Times New Roman. Don't load web fonts. The PDF uses Helvetica,
which is built into PDF readers.

| Use | Email (px, size/line) | PDF (pt) |
|---|---|---|
| Title | 22/29 bold; 26/32 on a baiting request | 14 bold |
| Section heading | 13/18 bold capitals; 18/24 bold on a baiting request | 11 bold |
| Place under the title, action headline | 18/25 and 20/27 bold, baiting requests only | not used |
| Card or item title | 15/22 bold | 10 bold |
| Value and body | 15/22 | 10 |
| Subtitle and strip | 14/21 | 9 |
| Card facts and table cells | 14/22 and 14/20 | 9 |
| Label, small print, footer | 13/18 or 13/19 | 9 |
| Pill and card eyebrow | 12, the smallest size allowed | not used |

**Rules**
- In the PDF, nothing is smaller than 9pt.
- Bold marks values and titles. No italics.
- Email headings go in order: title `h1`, section `h2`, card `h3`.

## Email layout

Parts always come in this order. Build each with its helper instead of new HTML.

| # | Part | Helper | When |
|---|---|---|---|
| 1 | Inbox preview line | `emailPage({ preview })` | Always. Adds the date or count the subject leaves out |
| 2 | Navy header: department, title, subtitle | `emailPage({ title, subtitle })` | Always. `seal: true` adds the city seal, in the two emails Pestec gets |
| 3 | Strip | `banner()` | Only for a warning, a change, a due date or a headline count |
| 4 | Action block: what to do and by when, then the buttons in the middle | `actionBlock({ centered: true })` | Baiting requests only |
| 4a | Locations to treat, a numbered card for each | `ruledHeading()`, `placeCards()` | Baiting requests only |
| 5 | Facts, two to a row | `infoGrid()`, starting with `placeCells()` | Staff emails about one location |
| 5a | Wide map, then facts under ruled headings. Two short facts share a row, and a long one gets the whole row | `wideMap()` or `placeBlock(place, true)`, `factList()`, `ruledHeading()` | The two emails Pestec gets |
| 5b | Small pictures of the photos | `photoGallery()`, fed by `emailPhotos()` | The two emails Pestec gets, when a photo can be shown |
| 5c | Grey note box | `noteBox()` | Baiting requests: what to do after each visit |
| 6 | Section heading and place cards | `sectionHeading()`, `placeCard()` | When there are several places or findings |
| 7 | Link into the staff app | `emailButton()` | Staff emails about one record, and each line of the weekday summary. Never in an email to Pestec |
| 8 | Footer, ending with the privacy line | `emailPage({ footer })` | Always |

**Spacing:** 24px side padding, 16px on a phone. 12px under each fact. 14px by 16px inside a card, and 12px between cards.

**Phones:** at 600px or less the two columns stack, left then right, the four parts of a location card stack, the photos go one under the other, and the seal moves above the header text at 48px. Zite's frame is 640px wide at most, so the widest picture is 592px.

**What Zite does to an email** (read from a test email on Dec 25, 2026)
- Zite adds the page around the email: the doctype, `<head>`, `<body>` and a 640px column. The app sends only what goes inside. A `<meta>` tag, a `<title>` or an Outlook comment (`<!--[if mso]>`) in the email is thrown away.
- Zite keeps classes, inline styles, `bgcolor`, and every `@media` rule in the `<style>` block. Rules outside `@media` are written onto the tags.
- Zite writes the light text color onto `<strong>` and onto a cell with no color of its own. The dark rule resets `<strong>`.
- Zite rebuilds each `<a class="button">` as a full-width row on the left with a version Outlook can draw, and drops the button's border. So the baiting request builds its two buttons by hand (`centeredButtons()`): a table in the middle for each, the first filled, the second outlined.

**Mail app limits**
- Tables and inline styles only. No flexbox, grid, background images or scripts. No CSS variables.
- The `<style>` block holds only the phone rule and the dark colors. An email must still read well without it: the Gmail phone app drops it for a mailbox that is not Google's, and Outlook on Windows ignores `@media`. There, the two columns and the place table stay side by side on a phone.
- Don't use `overflow-x: auto` to scroll a wide table. Outlook on Windows ignores it and the Gmail Android app can't scroll to the hidden part. Stack the cells instead.
- Layout tables have `role="presentation"`. A table of data doesn't: it has `<th scope="col">` headers.
- Buttons in staff emails are `<a class="button">`, which Zite turns into a version Outlook can show. The hand-built buttons put `mso-padding-alt` on the cell, because Outlook on Windows ignores padding on a link.
- Pictures (the seal, the map, the photos) are often hidden until the reader asks. Nothing the reader needs is only in a picture: the map has alt text and the coordinates, the photos are attached as files too, and the seal has empty alt text because it only decorates the department's name.
- Outlook on Windows ignores the phone rule, so two columns must also read well side by side.
- Long web addresses must wrap.

### Parts in detail

- **Place:** address, corner spelled out and ZIP in bold, then "Near" the cross street, "Open in Google Maps", and the
  coordinates as text. The map picture comes last. It is optional, has alt text that says where the pin is, and needs the
  OpenStreetMap credit.
- **Fact:** a label over a bold value. Leave out a fact with no value. Write "None" only when none is itself the news,
  such as "Pesticide Applied: None" or "Photos: None".
- **Place card:** a title that names the thing and the corner, then up to about 8 short facts. Don't put a card in a card.
- **Location cards:** one outlined card for each location, with four parts side by side: the location, what we found, observed and map. Each part has its small label inside the card, so the card reads the same when the parts stack on a phone. The title is the number, what to treat and the corner, such as "1. Catch basin, Southwest corner" or "1. Tree well burrow". The time ends in "PT". Keep locations to treat apart from the rest.
- **Seal:** the City and County seal, light grey on clear, 76px beside the header text and 48px above it on a phone. The Pestec app serves it at `/email-seal.png` from its `public` folder (152px, for sharp screens).
- **Wide map:** the same signed map address with `&size=wide`, drawn 592 by 296. It sits above the address and links to Google Maps.
- **Photos:** up to six small pictures, three across (two across for two photos), each linked to the full photo, named "Photo 1", "Photo 2" because nobody writes captions. Only files kept on Zite's upload hosts, in a format mail apps draw (JPEG, PNG, GIF, WebP). A line under them says how many files there are and that they are attached. With none to show, the fact reads "Photos: 2 attached" or "Photos: None".
- **Pill:** 1 to 4 words, next to the fact it describes: a level (red for high, grey for the rest) or a status such as "Backdated Entry" (staff) or "Logged after the visit" (Pestec). The words must make sense without the color.
- **"Open map"** in a location card stays on one line.
- **Button:** one main button, plus one quiet button at most. In a baiting request the main button is **Confirm receipt**, because the request asks for that first, and **Report treatment results** is outlined under it. The label says what it does, such as "Report treatment results", never "Click here". The weekday waiting summary is the exception: it has one quiet button per line, because each line opens a different list.
- **Symbol:** `⚠` may start a warning, followed by words. No other symbols or emoji.

## Email wording

| Part | Rule | Example |
|---|---|---|
| Subject | What it is, then the address. The monthly report names the month, and the weekday summary gives the count and the app | `Baiting request - 100 Sample St, 94110` |
| Title | What it is, in the subject's words where they fit. Add the corner if there is one | `Baiting request` |
| Subtitle | 1 to 3 sentences: what happened, then what to do or that no reply is needed | `This is for your records. You don’t need to reply.` |
| Dates | Month, day and year. Add the time only when it matters | `Dec 22, 2026, 10:45 AM` |
| Corners | Spelled out | `Southwest corner`, not `SW corner` |
| Amounts | Number, then the unit in lowercase, singular for one | `1 briquet`, `8 oz` |
| Labels over a value | Capitalize Each Main Word. Baiting requests use sentence case | `Date Observed`; `Date observed` |
| Labels in a card | Sentence case with a colon | `Standing water:` |

**Rules**
- Subjects and titles use sentence case, with " - " between parts.
- Every email uses plain words, the two Pestec gets included (David, Dec 26, 2026; this replaces the formal wording of Dec 25). Say who did what: "We found rodent activity", "You don’t need to sign in". Keep "Action required: Treat … by [date]" and the button names as they are.
- The failure notice's subject is "Mosquito activity notice: " and the place. It is the one subject with a colon.
- Fact labels and section headings stay as they are in every email, because Pestec copies data from them.
- Give a due date once, as a date. Don't add "within 14 days" beside it.
- Say a fact once. A level is the bold value. Add the pill only when the level is High.
- In staff emails, bait is "eaten", not "consumed".
- Never put notice codes in an email. A baiting request number goes in the body, not the subject.
- Send one baiting request email per location, listing every catch basin there.
- A treatment failure notice only informs. It never asks for treatment or a reply and has no due date.
- A second request for the same location is a "Repeat baiting request" in the subject and title. An edited one is an "Updated repeat baiting request".
- A staff mosquito alert ends its subject with "action needed" when a supervisor has to act and no pesticide was applied. When it waits in Review, **Open Review** is the main button and **View this report** is the quiet one, because technicians get the email too and can't open Review.
- An updated request says so in the subject, title and strip, and says it replaces the earlier email.
- Test mode adds "[Test]" and its own note above the email. Don't build that into a template.

## Reports

### Report sent by email

The monthly pesticide report uses the email header and footer with a data table in between.

- Title: what it lists and the period. Subtitle: the count and the order.
- **3 columns at most**, so it fits a phone at 390px. Group related facts in one cell: main fact in bold, detail under it, reference number in small grey text.
- Column headers are bold over a 2px navy rule. Rows have a 1px `border` rule and no stripes. Text is aligned left and to the top.
- Say when a required fact is missing: "Amount not recorded". Never leave the cell empty or drop the row.
- Still send the report when nothing was recorded. Say so, and say where to check.
- The footer says what is left out and when the data was read.

### PDF

US Letter, upright, 44pt margins. Must read clearly when printed in black and white.

- **Header:** SF.gov navy `#043578` bar on page 1, with the report title and program in white.
- **Sections:** numbered, in a fixed order, navy heading over a thin rule. Show the count when a section is a list. Keep a heading with its first item.
- **Facts:** two columns, a grey label over a dark value.
- **Empty values:** leave the fact out, unless a blank is useful to the reader. Then write "Not recorded", not "-". An empty section says so in a sentence.
- **Dates:** written as in the emails.
- **Footer on every page:** program, date created in San Francisco time, and "Page 1 of 2".
- **Accessibility:** set the document title and language. Today's PDF has no tags for screen readers, so treat it as a printout. The same facts must be on the app page. Don't send it to the public or post it online.

### Spreadsheet (CSV)

A spreadsheet is for sorting and counting, so it follows data rules, not email wording.

- One header row, one record to a row, one fact to a column. No title rows or totals.
- Headers are short, use the glossary's words and don't change between versions.
- Dates are `YYYY-MM-DD`. Numbers have no units; the unit gets its own column. Separate lists with `; `.
- Leave unknown values empty.
- Use `downloadCsv()`, or `saveCsv()` for text the server built with `serializeCsv()`. They protect against spreadsheet formulas, keep coordinates as numbers and add the mark Excel needs to read accents.
- File name: `what-it-is-YYYY-MM-DD.csv`, with the San Francisco date. Both functions add the date.

### Charts

No report has a chart today. If one is added, use the `chart-*` colors in the root DESIGN.md, label the values
directly, and give the same numbers in a table. Emails get the table only.

## Privacy

| Output | Never include |
|---|---|
| Every output | A complainant's name, phone, email or address as a complainant |
| Every email | Complaint details. Each one ends with "This email does not include complaint details." |
| Treatment failure notice | Technician names, staff notes, links to the staff app |
| Mosquito alert | The technician's notes. They stay in the app |
| PDF | It does hold the complaint narrative, so it is for staff only |

Escape everything a person typed. Samples, tests and screenshots use made-up details only.

## Before you ship a change

1. Copy a change to `email-layout.ts`, `email-map.ts` or `outgoing-email.server.ts` into the other app too.
2. Add or update the sample in `email-samples.ts` for each new email or version.
3. Look at it in the **Email samples** tab at phone and computer width. The page must not scroll sideways.
   **Download all (WebP)** there saves every sample as a picture, at the width you picked.
4. Turn pictures off. Every fact and action must still be there.
5. Read it in black and white. Every warning and level must still be clear.
6. Try the longest address, no pin, no photos, and 1 and 10 places.
7. Run `bun test apps automations packages`.
8. For a layout change, send a test email and open it in Outlook on Windows, Gmail and iPhone Mail, in light and dark.
9. For a PDF, print a case file that runs over one page.
