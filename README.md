# SF Rodent Activity and Sewer Baiting

Apps that help the San Francisco Department of Public Health (SFDPH) Healthy Housing and Vector Control team track rat complaints, record what they see in the field, and send sewer baiting requests to Pestec, the city's pest control contractor. Pestec reports back what it did through its own form, and staff see the results in one place.

The apps are built in [Zite](https://zite.com). This repo is a copy of the Zite workspace "Rat Activity Survey". **Zite is the source of truth.** Changes are made in Zite first and then copied here as a pull request.

## The two apps

| App | Who uses it | Sign-in | Folder |
| --- | --- | --- | --- |
| **Rat Complaint Reports** | SFDPH technicians and supervisors | Yes, invited staff only | [`apps/rat-complaint-reports`](apps/rat-complaint-reports/OVERVIEW.md) |
| **Pestec Treatment Report** | Pestec field crews | No. Each request has its own signed email link | [`apps/pestec-treatment-report`](apps/pestec-treatment-report/OVERVIEW.md) |

Both apps share one database. `apps/sf-rat-activity-survey` is older source code with no live app. It is kept for reference only.

## How it works

1. **Log the complaint.** Staff enter a complaint by hand or upload the EH Complaint Form PDF. The PDF is redacted on the phone or computer first, so the complainant's name, phone, email and address are blacked out before anything is saved. The app then reads the rest of the form and fills in the fields for review.
2. **Log activity.** A technician drops a map pin (the app fills the nearest cross street), adds the signs and their levels, and picks the location the pin belongs to. Each location has one Location ID that ties together its complaints, inspections, activity and requests. A draft stays on the phone until it is sent. New complaints also get the parcel (block/lot) and census tract from the pin.
3. **Refer to Pestec.** A supervisor picks one or more locations and sends them as one batch. Each location gets its own Sewer Baiting Request with a number like `SBR-2026-00012`. For each location, the email has a 14-day treat-by date, a Google Maps link, and two buttons: **Confirm receipt** and **Report treatment results**.
4. **Pestec reports back.** The button opens the Pestec Treatment Report form for that one request. Pestec fills in one card per burrow, catch basin or manhole: bait placed and eaten, rodent signs, blockages, missing hardware, mosquito check and photos.
5. **Staff follow up.** The report shows on the complaint page, adds a note to the complaint, and emails the "Pestec replies" address. Mosquito findings email the "Mosquito alerts" list. The complaint flags a request that has no receipt after 2 business days or no report after 14 days.

## Features

**Rat Complaint Reports (staff)**
- Complaint queue with **Mine** and **All**, search, status filter and a **Needs attention** filter, 25 per page.
- New complaint with a required Complaint ID (typed by staff, or "Generate ID"). Duplicate IDs are refused. The assigned inspector defaults to the person entering it.
- Complaint page with notes, Directions, the Pestec response card and a **Needs attention** strip.
- Inspection form built for phones: large tap targets, Use my location, required activity level and a sticky Save bar.
- **Pestec dashboard** (`/pestec`): response times, bait eaten, sewer problems, mosquito reports and a review queue.
- **Settings**: Pestec email recipients, Pestec replies address, Mosquito alerts list, bait products and supervisors.
- **Supervisor role**: only supervisors archive or restore complaints and change Settings. Technicians change status and assignment only on complaints assigned to them.

**Pestec Treatment Report (contractor)**
- No account needed. Each link works for one request, expires 120 days after the first send, and stops working if staff press **Revoke link**.
- Drafts stay on the phone until sent.
- Pestec only ever sees the request number, sewer location, ZIP, GPS and the activity seen. Complaint and complainant details are never shown.

## Privacy

- Complainant names and contact details are not saved with complaints and are never sent to Pestec.
- Uploaded complaint PDFs are redacted before upload.
- The photo field reminds staff to attach field evidence only and avoid personal information.

## Email test mode

While the workspace secrets `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` are both set, every Pestec email goes to a Mailtrap test inbox and reaches no one. The staff app shows a **Test mode** pill in the header and a banner in Settings. Test sends are marked "Test send" and do not start the 14-day clock. To go live, delete the `ZITE_MAILTRAP_API_KEY` secret in Zite.

## Repo layout

```
apps/
  rat-complaint-reports/     Staff app (React, TanStack Router, Tailwind)
  pestec-treatment-report/   Pestec's no-sign-in form
  sf-rat-activity-survey/    Older code, no live app
packages/components/         Shared UI components (shadcn/ui)
context/app-specification.md Full build plan
zite.schema.json             Database tables and fields
zite.config.json             Workspace settings, integrations and secret names
DESIGN.md                    Look and feel (SF.gov colors, type, tap targets)
CHANGELOG.md                 What changed, day by day
```

Each app folder has an `OVERVIEW.md` with its screens and how it works.

## Working with Zite

- **Merging to `main` goes live.** GitHub runs the tests, copies the changed files to Zite, waits for the builds, and publishes the apps that changed (`.github/workflows/publish.yml`). If any step fails, it stops and the Actions tab says why.
- **Edits made in Zite come back here first.** The copy stops if Zite has edits this repo lacks, and names the files. Copy them into a pull request and merge it; the next run carries on.
- **Not copied:** database tables and fields, integrations, secrets, and the `zite.*` and `.zite/` files. Change those in Zite, and add new tables or fields before merging code that uses them.
- **To undo a release,** revert the pull request on GitHub and merge the revert. Restoring an old version in Zite is faster, but the next merge will stop until this repo matches.
- **Setup:** the repository secret `ZITE_API_KEY` holds a key from Zite's Developer settings. It acts as the person who made it.
- **Integrations:** Google Maps (address search and maps), Zite email (no-reply sender), and Gemini (reads redacted complaint PDFs).
- **Secrets** are set in Zite under workspace Secrets, never in code or in this repo:
  - `ZITE_PESTEC_LINK_SECRET` signs the Pestec form links (needed for the email buttons to work).
  - `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` turn on email test mode.
- **Type check:** `npm run typecheck` runs `zitejs check`. The apps build and run inside Zite.

## Build plan and status

The full plan is in [`context/app-specification.md`](context/app-specification.md). Not all of it is built yet. Still to come:

- Map of complaints, activity areas and baiting requests
- Baiting requests list and a stand-alone baiting request form
- CSV import and export of complaints
- Working offline with a sync queue

## More docs

- [DESIGN.md](DESIGN.md): colors, type, spacing and components
- [CHANGELOG.md](CHANGELOG.md): changes by date with PR numbers
- [Rat Complaint Reports overview](apps/rat-complaint-reports/OVERVIEW.md)
- [Pestec Treatment Report overview](apps/pestec-treatment-report/OVERVIEW.md)
