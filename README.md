# SF Rodent Activity and Sewer Baiting

Apps that help the San Francisco Department of Public Health (SFDPH) Healthy Housing and Vector Control team track rat complaints, record what they see in the field, and send baiting requests to Pestec, the city's pest control contractor. Pestec reports back what it did through its own form, and staff see the results in one place.

The apps are built in [Zite](https://zite.com). This repo is a copy of the Zite workspace "SF Vector Activity and Pesticide Tracker". **Zite is the source of truth.** Changes are made in Zite first and then copied here as a pull request.

## The two apps

| App | Who uses it | Sign-in | Folder |
| --- | --- | --- | --- |
| **SF Vector Activity and Treatment Tracker** | SFDPH technicians and supervisors | Yes, invited staff only | [`apps/rat-complaint-reports`](apps/rat-complaint-reports/OVERVIEW.md) |
| **Pestec Treatment Report** | Pestec field crews | No. Each request has its own signed email link | [`apps/pestec-treatment-report`](apps/pestec-treatment-report/OVERVIEW.md) |

Both apps share one database. The one in this workspace is **staging**, with demo and test records only. A separate database for live data will be built before go-live ([ADR 0002](docs/adr/0002-live-data-gets-its-own-database.md)).

## How it works

1. **Log the complaint.** Staff enter a complaint by hand or upload the EH Complaint Form PDF. On the phone or computer, the app puts black boxes over the complainant's name, phone, email and address, on every page where it finds them. Staff look at each page, fix any boxes, and only then does the file upload. For photos, staff place the boxes themselves. The app then reads the rest of the form and fills in the fields for review.
2. **Log activity.** A technician drops a map pin (the app fills the nearest cross street), or starts from a complaint with its location already filled in. They add the signs and their levels, and pick the location the pin belongs to if the app hasn't. Each location has one Location ID that ties together its complaints, inspections, activity and requests. A draft stays on the phone until it is sent. New complaints also get the parcel (block/lot) and census tract from the pin.
3. **Refer to Pestec.** A supervisor picks one or more locations and sends them at once, with one email for each location. Each location gets its own baiting request with a number like `SBR-2026-00012`. From the map, a supervisor can instead ask for one sewer manhole or tree well burrow, or a small area, backed by activity nearby. For each location, the email has a 30-day treat-by date, a Google Maps link, and two buttons: **Confirm receipt** and **Report treatment results**.
4. **Pestec reports back.** The button opens the Pestec Treatment Report form for that one request. Pestec fills in one card per sewer manhole or tree well burrow: bait placed and eaten, rodent signs, blockages, missing hardware, mosquito check and photos.
5. **Staff follow up.** The report shows on the complaint page, adds a note to the complaint, and emails the "Pestec replies" address. Mosquito findings email the "Mosquito alerts" list. The supervisor and the "Technician emails" list are told about both, and when a request is sent or confirmed. The complaint flags a request that has no receipt after 2 business days or no report after 30 days.

## Features

**SF Vector Activity and Treatment Tracker (staff)**
- Complaints list with **Mine** and **All**, search, filters for status, inspector, date and **Needs attention**, 25 per page. Tick rows to export them or close several at once.
- New complaint with a required Complaint ID (typed by staff, or "Generate ID"). Duplicate IDs are refused, and so is a 311 Case # another complaint already has. The assigned inspector defaults to the person entering it.
- Complaint page with notes, Directions, the Pestec response card and a **Needs attention** strip.
- **Log activity** (`/log`): drop a pin or use your location. From a complaint, the location is filled in. A place for Pestec to treat needs a sign or pest, a photo, and where exactly it is. Until activity is on a request, **Edit** corrects it and keeps the old answers. Formal inspections are kept in a separate system.
- **Review** (`/review`, supervisors): pick locations with new activity and send them to Pestec, one email for each location.
- **Map** (`/map`) of complaints, activity and baiting requests, shown as a grid, by neighborhood or as pins, with an area history for supervisors. On a phone it opens on the pins around you.
- **Request baiting here** (`/map/request`, supervisors): ask Pestec to treat one source or search a small area, and tick the nearby activity that backs it. That activity stays in Review until a supervisor marks it as covered.
- **Locations** (`/locations`) and **Baiting requests** (`/baiting-requests`): lists with a page for each location and request.
- **Import and export**: import complaints from a CSV or Excel file, export the filtered list to CSV, or read several complaint PDFs at once. Supervisors can also import Pestec's visits from its invoice PDF or a spreadsheet on Pestec results.
- **Offline**: activity and complaint notes saved with no signal wait on the phone and sync later.
- **PUR Log** (`/mosquito-reports`): a searchable list of the mosquitoes staff logged, with each pesticide record, its corrections and whether it is entered in PUR. **Monthly summary** totals each product for a month, to copy or download.
- **Pestec results** (`/pestec`): response times, bait eaten, sewer problems, mosquito reports and a list of reports to review.
- **Treatment sites** (`/treatment-sites`, supervisors): each physical spot, such as one manhole, with everything recorded there and what may need attention.
- **Follow-ups** (`/follow-ups`): supervisors assign a site visit with a due date, and the technician records what they found. Nothing goes to Pestec.
- **Surveillance dashboard** (`/surveillance`): mosquito reports, treatment failures, staff pesticide and follow-ups for the past 30, 90 or 365 days, with a CSV to download.
- **Email samples** (`/email-samples`): every email the two apps send, with made-up details. Nothing is sent from it. **Download all (WebP)** saves every sample as a picture, in one ZIP.
- **Settings**: Pestec email recipients, Pestec replies address, Mosquito alerts list, Technician emails list, bait products, supervisors and the Pestec map link.
- **Supervisor role**: only supervisors archive or restore complaints, send baiting requests and change Settings. Technicians change status and assignment only on complaints assigned to them.

**Pestec Treatment Report (contractor)**
- No account needed. Each link works for one request, expires 120 days after the first send, and stops working if staff press **Revoke link**.
- Drafts stay on the phone until sent.
- **Shared map** (`/map`): one link for all of Pestec, no sign-in. It shows catch basins with larvae or pupae in the last 12 months, once a supervisor has sent the notice, and the baiting requests sent to Pestec. Supervisors create, replace or turn off the link in Settings.
- Pestec only ever sees the request number, sewer location, ZIP, GPS and the activity seen. Complaint and complainant details are never shown.

## Privacy

- Complainant names and contact details are not saved with complaints and are never sent to Pestec.
- Pestec sees how much activity supports a request and its highest level. It never sees those addresses, their photos, complaint notes or staff notes.
- Complaint PDFs and photos upload only after staff have looked at every page and confirmed the complainant's details are covered. The uploaded file is flat images with the boxes painted in, under a plain file name.
- The photo field reminds staff to attach field evidence only and avoid personal information.

## Email test mode

While the workspace secrets `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` are both set, every email from both apps goes only to the **Pestec replies** address in Settings, marked "[Test]", with a note saying who would have received it. If no address is saved, a Mailtrap test inbox catches it. The staff app shows a **Test mode** pill in the header and a banner in Settings. Test sends are marked "Test send" and do not start the 30-day clock. Test mode stays on in this staging workspace for good. On go-live day the `ZITE_MAILTRAP_API_KEY` secret is deleted in the live workspace only ([plan](docs/superpowers/plans/2026-12-29-live-database.md)).

## Repo layout

```
apps/
  rat-complaint-reports/     Staff app (React, TanStack Router, Tailwind)
  pestec-treatment-report/   Pestec's no-sign-in form
automations/                 GitHub notices to Notion
packages/components/         Shared UI components (shadcn/ui)
context/                     What Zite's agent reads: overview, working rules, glossary, specification, treatment sites
zite.schema.json             Database tables and fields
zite.config.json             Workspace settings, integrations and secret names
DESIGN.md                    Look and feel (SF.gov colors, type, tap targets)
.stitch/                     Stitch design files and screen mockups, for reference only
CHANGELOG.md                 What changed, day by day
```

Each app folder has an `OVERVIEW.md` with its screens and how it works.

## Working with Zite

- **Merges do not reach Zite on their own.** The automatic copy (`.github/workflows/copy-to-zite.yml`) has been off since 2026-12-28 because the repository has no Zite API key. Ask an agent with the Zite connection to copy what was merged. Copying does not publish.
- **Changes made in Zite do not come back on their own.** Bring them here as a pull request. A copy must keep any edit made in Zite that GitHub doesn't have yet.
- **To turn the automatic copy back on:** add the repository secret `ZITE_API_KEY`, with a key from Zite's [Developer settings](https://app.zite.com/home/settings/developer), then run `gh workflow enable "Copy to Zite"`. The key can do anything in Zite that the person who made it can, so keep it only there. The copy stops if Zite has edits that GitHub doesn't, and its run in the Actions tab says why.
- **Never copied over:** `packages/components/lib/app-ids.ts`. It holds the ids of the workspace's own apps, so staging and live each keep their own version. The one here is staging's. If it is wrong, the apps refuse to send email.
- **Not copied:** database tables and fields, integrations, secrets, and the `zite.*` and `.zite/` files. Add new tables or fields in Zite before merging code that uses them.
- **Publishing is a separate step.** Apps go live only when someone presses Publish in Zite.
- **Tests:** GitHub runs the unit tests, the tests of the copy script, the type check and a `vite build` of each app on every pull request and every merge to `main` (`.github/workflows/test.yml`). The build only checks that each app bundles. Nothing is uploaded or published.
- **Integrations:** Google Maps (address search and maps), Zite email (no-reply sender), and Gemini (reads redacted complaint PDFs). GitHub and Notion are used by the `github-notices-to-notion-2` automation, which lists pull request and issue activity on the Notion "GitHub Notices" page. Anthropic and OpenAI are also connected in Zite, but no app code uses them.
- **Secrets** are set in Zite under workspace Secrets, never in code or in this repo:
  - `ZITE_PESTEC_LINK_SECRET` signs the Pestec form links (needed for the email buttons to work).
  - `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` turn on email test mode.
- **Type check:** `npm run typecheck` runs `zitejs check`. The apps build and run inside Zite.
- **Run an app on your computer:** the command only works from inside the app's folder. Starting from the repo's top folder:

  ```
  cd apps/pestec-treatment-report
  npx vite dev --config ../../vite.local.config.ts
  ```

  For the staff app, use `cd apps/rat-complaint-reports` instead. Then open the `Local:` address it prints. Plain `npx vite dev` shows pages, but nothing on them responds; `vite.local.config.ts` says why. The Pestec form's start page works this way. The staff app stops at sign-in, which Zite handles, so it shows "Page not found".

## Build plan and status

The specification is in [`context/app-specification.md`](context/app-specification.md). It was updated on 2026-12-24 to say what is built, and marks what was planned and is not built. The stand-alone baiting request form was replaced by the Review page, so every request starts from logged activity.

Zite's agent reads the files in [`context/`](context/) and lists them from `context/index.json`. `context/glossary.md` is a copy of `CONTEXT.md`: change both together, or the GitHub check fails.

Being in this repo doesn't mean a feature is live. Check Zite for what has been published.

## More docs

- [DESIGN.md](DESIGN.md): colors, type, spacing and components
- [Emails and reports design](docs/emails-and-reports/DESIGN.md): layout, wording and privacy rules for emails, PDFs and spreadsheets
- [CHANGELOG.md](CHANGELOG.md): changes by date with PR numbers
- [User stories and gaps](docs/user-stories.md): what each user needs, what works and what is missing
- [SF Vector Activity and Treatment Tracker overview](apps/rat-complaint-reports/OVERVIEW.md)
- [Pestec Treatment Report overview](apps/pestec-treatment-report/OVERVIEW.md)
