# Design: notification emails and reports

How every email the apps send, and every report they create, should look and read. The app screens follow the root
[DESIGN.md](../../DESIGN.md). Use the words in [CONTEXT.md](../../CONTEXT.md).

Sections marked **Rule** apply to new work and to anything you change. [Known gaps](#known-gaps) lists where today's
output doesn't follow them yet.

## What this covers

| Output | Reader | Built in |
|---|---|---|
| Baiting request, and its update | Pestec | `baiting-request-email.ts` |
| Treatment failure notice | Pestec | `failure-notice-email.ts` |
| Mosquito alert | Staff | `mosquito-alert-email.ts` |
| Pestec treatment report; mosquitoes seen by Pestec | Staff | `pestec-emails.ts` (Pestec app) |
| Monthly pesticide report | Staff | `pesticide-report-email.ts` |
| Complaint case file (PDF) | Staff | `complaint-print-pdf.ts`, with its text in `case-file-logic.ts` |
| Spreadsheet downloads (CSV) | Staff | `download-csv.ts`, and `baiting-logic.ts` for baiting requests |

Files are in `apps/rat-complaint-reports/src/lib/` unless noted. The email look is in one file, `email-layout.ts`, kept
identical in both apps. `apps/sf-rat-activity-survey` is older code with no live app, so don't copy its email.

## Principles

1. **Say what to do first.** The title and the line under it answer "what is this?" and "do I need to act?" before any detail.
2. **Text carries every fact.** Pestec pulls data from the emails, and mail apps hide pictures. A map, color or symbol only repeats what the words say.
3. **Say each fact once,** with the same label every time for the same reader. The place in the title, and a due date or warning in the strip, may repeat.
4. **Professional and friendly.** Short sentences, everyday words, "please" when we ask for something.
5. **Private by default.** Send only what the reader needs. See [Privacy](#privacy).

## Color

Emails use these names from `COLORS` in `email-layout.ts`. Never type a hex value into an email.

| Name | Value | Role | Contrast |
|---|---|---|---|
| `navy` | `#1d3c5a` | Header, card edge, table header rule | White on it 11.4:1 |
| `navyText` | `#e2ecf5` | Department and subtitle in the header | 9.5:1 on navy |
| `blue` | `#005a9c` | Links, main button, blue strip edge | 7.1:1 on white |
| `blueSoft` / `blueText` | `#eff6ff` / `#1e3a5f` | Blue strip; `blueSoft` is also the quiet button | 10.6:1 |
| `amberBg` / `amberText` | `#fff7e6` / `#5a3400` | Amber strip | 10.2:1 |
| `amberBorder` | `#d97706` | Amber strip edge only, never text | |
| `text` | `#111827` | Values and body text | 17.7:1 on white |
| `label` | `#52606d` | Labels and section headings | 6.5:1 on white, 6.0:1 on cards |
| `muted` | `#5c6b7a` | Small print and footer | 5.5:1 on white |
| `cardBg` | `#f4f6f8` | Place cards | |
| `border` | `#e5e7eb` | Rules between sections and rows | |

Pills have their own colors in `PILLS`: `high` red, `moderate` amber, `neutral` grey, `info` blue. All are at least 6.5:1.

**Rules**
- Text contrast is at least 4.5:1.
- Each colored block sets both its background and its text color, so dark mode can't leave unreadable text.
- Amber means a warning or a change the reader must notice. Blue means the main facts. Use one strip per email at most.
- Red is only for the High pill.
- Links are always underlined.

## Type

Emails use the mail app's or Zite's sans-serif font. Don't load web fonts. The PDF uses Helvetica, which is built into PDF readers.

| Use | Email (px, size/line) | PDF (pt) |
|---|---|---|
| Title | 22/29 bold | 14 bold |
| Section heading | 13/18 bold capitals | 11 bold |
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
| 2 | Navy header: department, title, subtitle | `emailPage({ title, subtitle })` | Always |
| 3 | Strip | `banner()` | Only for a warning, a change, a due date or a headline count |
| 4 | Buttons, when the reader must respond | `emailButtons()` + `fineNote()` | Baiting requests only |
| 5 | Facts, two to a row | `infoGrid()`, starting with `placeCells()` | Every email about one place |
| 6 | Section heading and place cards | `sectionHeading()`, `placeCard()` | When there are several places or findings |
| 7 | Link into the staff app | `emailButton()` | Staff emails about one record. Never in an email to Pestec |
| 8 | Footer, ending with the privacy line | `emailPage({ footer })` | Always |

**Spacing:** 24px side padding, 16px on a phone. 12px under each fact. 14px by 16px inside a card, and 12px between cards.

**Phones:** at 600px or less the two columns stack, left then right. Zite's frame is 640px wide at most.

**Mail app limits**
- Tables and inline styles only. No flexbox, grid, background images or scripts.
- Layout tables have `role="presentation"`. A table of data doesn't: it has `<th scope="col">` headers.
- Buttons are `<a class="button">`, which Zite turns into a version Outlook can show.
- Outlook on Windows ignores the phone rule, so two columns must also read well side by side.
- Long web addresses must wrap.

### Parts in detail

- **Place:** address, corner spelled out and ZIP in bold, then "Near" the cross street, "Open in Google Maps", and the
  coordinates as text. The map picture comes last. It is optional, has alt text that says where the pin is, and needs the
  OpenStreetMap credit.
- **Fact:** a label over a bold value. Leave out a fact with no value. Write "None" only when none is itself the news,
  such as "Pesticide Applied: None" or "Photos: None".
- **Place card:** a title that names the thing and the corner, then up to about 8 short facts. Don't put a card in a card.
- **Pill:** 1 to 3 words, next to the fact it describes: a level (red for high, amber for moderate, grey for the rest) or a status such as "Backdated Entry". The words must make sense without the color.
- **Button:** one main button, plus one quiet button at most. The label says what it does, such as "Report treatment results", never "Click here".
- **Symbol:** `⚠` may start a warning, followed by words. No other symbols or emoji.

## Email wording

| Part | Rule | Example |
|---|---|---|
| Subject | What it is, then the address. The monthly report names the month | `Sewer baiting request - 100 Sample St, 94110` |
| Title | Same words as the subject, plus the corner if there is one | `Sewer baiting request` |
| Subtitle | 1 to 3 sentences: what happened, then what to do or that no reply is needed | `This is for your records, and no reply is needed.` |
| Dates | Month, day and year. Add the time only when it matters | `Dec 22, 2026, 10:45 AM` |
| Corners | Spelled out | `Southwest corner`, not `SW corner` |
| Amounts | Number, then the unit in lowercase, singular for one | `1 briquet`, `8 oz` |
| Labels over a value | Capitalize Each Main Word | `Date Observed` |
| Labels in a card | Sentence case with a colon | `Standing water:` |

**Rules**
- New subjects and titles use sentence case and " - " between parts.
- Never put notice codes in an email. A baiting request number goes in the body, not the subject.
- Send one baiting request email per location, listing every catch basin there.
- A treatment failure notice only informs. It never asks for treatment or a reply and has no due date.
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
- Use `downloadCsv()`. It protects against spreadsheet formulas and adds the mark Excel needs to read accents.
- File name: `what-it-is-YYYY-MM-DD.csv`, with the San Francisco date.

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
4. Turn pictures off. Every fact and action must still be there.
5. Read it in black and white. Every warning and level must still be clear.
6. Try the longest address, no pin, no photos, and 1 and 10 places.
7. Run `bun test apps automations packages`.
8. For a layout change, send a test email and open it in Outlook on Windows, Gmail and iPhone Mail.
9. For a PDF, print a case file that runs over one page.

## Known gaps

Found on 2026-12-24 by rendering the samples and a made-up case file. Nothing here has been changed yet.

| # | Today | Should be |
|---|---|---|
| 1 | Case file text is 8 to 9.5pt | 9pt or larger, values 10pt |
| 2 | Case file shows "-" for every empty fact, and dates like 2026-12-01 | Leave out or "Not recorded"; Dec 1, 2026 |
| 3 | Case file subtitle says "Privacy-Safe Case File (Complainant PII Omitted)" | Plain words: "Complainant's name and contact details are not included" |
| 4 | Case file sets no document language | Set to English |
| 5 | `downloadCsv()` and the baiting requests download date the file in UTC, so from late afternoon it has tomorrow's date | San Francisco date |
| 6 | The baiting requests download has its own CSV code, without the mark Excel needs for accents | Same output as `downloadCsv()` |
| 7 | Subjects and titles mix sentence case with Capitals On Each Word, and use " - ", ":" and "—" between parts | Sentence case and " - " |
| 8 | Date label is "When (Date Observed)" in one Pestec email and "Date Observed" in the other | "Date Observed" |
| 9 | The treatment report title has the request number; its subject has the address | Address in both |
| 10 | Pills and strips in the emails and the greys in the PDF don't match the app's colors | See the first open question |

## Open questions

1. **Two navies.** Emails use `#1d3c5a`; the app and PDF use `#043578`. Suggestion: move emails to `#043578` (white on it
   is 11.8:1), so all three match SF.gov.
2. **Mosquito notice wording.** "Mosquito Activity Detected in Catch Basin at" is the wording in use. Gap 7 would change only its capitals.
