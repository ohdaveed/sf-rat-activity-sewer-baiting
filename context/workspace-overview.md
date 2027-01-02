# Workspace overview

What this Zite workspace holds, who uses it, and where to read more. Read this first.

## What it is for

San Francisco Department of Public Health (SFDPH) Healthy Housing and Vector Control uses it to:

1. Log rat activity in the field as map pins.
2. Record every pesticide staff apply, for the state Pesticide Use Report (PUR).

Only HHVC staff use it. Pestec, the city's pest control contractor, no longer does (decided 2027-01-01). Past baiting requests and Pestec reports stay in the database.

## What is in the workspace

Workspace name in Zite: "SF Vector Activity and Pesticide Tracker". One database, shared by everything below. It is the staging database: its records are demo and test data. A separate database for live data will be built before go-live.

| What | Folder | Who uses it | Sign-in |
| --- | --- | --- | --- |
| **SF Vector Activity and Treatment Tracker** (staff app) | `apps/rat-complaint-reports` | SFDPH technicians and supervisors, mostly on phones outdoors | Yes. Invited @sfdph.org staff only |

Old names still in the files: the staff app's folder is `apps/rat-complaint-reports`, and the root `zite.config.json` calls the project "Rat Activity Survey". They were not renamed.

## People and roles

- **Technician**: any signed-in staff member. Logs activity and records pesticide.
- **Supervisor**: listed by email in the Supervisors table. Can also correct other people's records.
- Every permission is checked on the server (`apps/rat-complaint-reports/src/lib/access.server.ts`).

## Where the code is

- Pages: `apps/<app>/src/routes/`. Screens: `apps/<app>/src/components/`.
- Rules and server code: `apps/<app>/src/lib/`. Files ending `.functions.ts` are what pages call; `.server.ts` are server-only helpers; `.test.ts` are unit tests.
- Every email goes through the staff app's `src/lib/outgoing-email.server.ts`.
- Shared UI: `packages/components/`. Database tables and fields: `zite.schema.json`.

## Where to read more

- `context/app-specification.md`: the app as it was on 2026-12-24, with every database table. Read the note at its top first.
- `context/glossary.md`: what each word means. Use these words in the app, in code and in docs.
- `context/working-rules.md`: rules to follow before changing, merging, copying or publishing anything.
- `README.md`: a shorter tour, and how GitHub and Zite work together.
- `apps/rat-complaint-reports/OVERVIEW.md`: the screens staff can open.
- `DESIGN.md`: colors, type, spacing and components. `docs/emails-and-reports/DESIGN.md`: emails, PDFs and spreadsheets.
- `CHANGELOG.md`: what changed, by date.

## Integrations and secrets

- In use: Google Maps (address search and maps), Zite email (a no-reply sender), Gemini (reads complaint PDFs after they are redacted), and the city's open data, DataSF (cross streets, parcels, census tracts, neighborhoods).
- Secrets live in Zite under workspace Secrets, never in code or in these files: `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` turn on email test mode.
