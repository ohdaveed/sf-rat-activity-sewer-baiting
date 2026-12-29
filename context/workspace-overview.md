# Workspace overview

What this Zite workspace holds, who uses it, and where to read more. Read this first.

## What it is for

San Francisco Department of Public Health (SFDPH) Healthy Housing and Vector Control uses it to:

1. Enter complaints about rodents.
2. Log pest activity in the field as map pins: rats, mosquitoes, cockroaches or another pest.
3. Send baiting requests to Pestec, the city's pest control contractor, and see what Pestec did.
4. Tell Pestec when its catch basin treatment failed (mosquito larvae or pupae found).
5. Record every pesticide staff apply, for the state Pesticide Use Report (PUR).

## What is in the workspace

Workspace name in Zite: "SF Vector Activity and Pesticide Tracker". One database, shared by everything below. It is the staging database: its records are demo and test data. A separate database for live data will be built before go-live.

| What | Folder | Who uses it | Sign-in |
| --- | --- | --- | --- |
| **SF Vector Activity and Treatment Tracker** (staff app) | `apps/rat-complaint-reports` | SFDPH technicians and supervisors, mostly on phones outdoors | Yes. Invited @sfdph.org staff only |
| **Pestec Treatment Report** (form and shared map) | `apps/pestec-treatment-report` | Pestec field crews, on phones | No. Signed links from email |
| **Monthly SF Pesticide Report** (scheduled email) | `automations/monthly-sf-pesticide-report` | SFDPH | Runs on the 8th, 9:00 AM San Francisco time |
| **Weekday waiting summary** (scheduled email) | `automations/weekday-waiting-summary` | Supervisors | Runs Monday to Friday, 7:30 AM San Francisco time |

Old names still in the files: the staff app's folder is `apps/rat-complaint-reports`, and the root `zite.config.json` calls the project "Rat Activity Survey". They were not renamed. `apps/sf-rat-activity-survey` is older code with no live app. Leave it alone.

## People and roles

- **Technician**: any signed-in staff member. Enters complaints, logs activity, adds notes, records pesticide.
- **Supervisor**: listed by email in the Supervisors table. Reviews activity, sends baiting requests and treatment failure notices to Pestec, archives complaints, and changes Settings.
- **Pestec**: never signs in. Sees one request per link, or the shared map. Never sees complaints or complainants.
- Every permission is checked on the server (`apps/rat-complaint-reports/src/lib/access.server.ts`).

## Where the code is

- Pages: `apps/<app>/src/routes/`. Screens: `apps/<app>/src/components/`.
- Rules and server code: `apps/<app>/src/lib/`. Files ending `.functions.ts` are what pages call; `.server.ts` are server-only helpers; `.test.ts` are unit tests.
- Every email goes through the staff app's `src/lib/outgoing-email.server.ts`. The Pestec app imports it, along with the email layout, link signing and status rules, so publish both apps after changing one of those files.
- The automations import code from the staff app's `src/lib`.
- Shared UI: `packages/components/`. Database tables and fields: `zite.schema.json`.

## Where to read more

- `context/app-specification.md`: every screen, role, email and database table, as built.
- `context/glossary.md`: what each word means. Use these words in the app, in code and in docs.
- `context/working-rules.md`: rules to follow before changing, merging, copying or publishing anything.
- `README.md`: a shorter tour, and how GitHub and Zite work together.
- `apps/rat-complaint-reports/OVERVIEW.md` and `apps/pestec-treatment-report/OVERVIEW.md`: each app's screens in detail.
- `DESIGN.md`: colors, type, spacing and components. `docs/emails-and-reports/DESIGN.md`: emails, PDFs and spreadsheets.
- `CHANGELOG.md`: what changed, by date.

## Integrations and secrets

- In use: Google Maps (address search and maps), Zite email (a no-reply sender), Gemini (reads complaint PDFs after they are redacted), and the city's open data, DataSF (cross streets, parcels, census tracts, neighborhoods).
- Secrets live in Zite under workspace Secrets, never in code or in these files: `ZITE_PESTEC_LINK_SECRET` signs Pestec's links; `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` turn on email test mode.
