# SF Rodent Activity and Sewer Baiting

An app that San Francisco Department of Public Health (SFDPH) Healthy Housing and Vector Control (HHVC) technicians use to log rat activity and pesticide applications in the field. Pestec, the city's pest control contractor, no longer uses it (decided 2027-01-01).

The app is built in [Zite](https://zite.com). This repo is a copy of the Zite workspace "SF Vector Activity and Pesticide Tracker". **Zite is the source of truth.** Changes are made in Zite first and then copied here as a pull request.

## The app

| App | Who uses it | Sign-in | Folder |
| --- | --- | --- | --- |
| **SF Vector Activity and Treatment Tracker** | HHVC technicians and supervisors | Yes, invited staff only | [`apps/rat-complaint-reports`](apps/rat-complaint-reports/OVERVIEW.md) |

Its database is **staging**, with demo and test records only. A separate database for live data will be built before go-live ([ADR 0002](docs/adr/0002-live-data-gets-its-own-database.md)).

## What staff can do

- **Log activity** (`/log`): record rat activity or a pesticide application with a map pin, date, notes and photos. A photo with a San Francisco location and a time fills in the pin, date and time for staff to check.
- **Pesticide and PUR** (`/mosquito-reports`): review and correct pesticide records, see the monthly summary, and copy application details into the state Pesticide Use Report (PUR) portal.
- **Offline**: activity and photos saved with no signal wait on the phone and sync later.

The older staff screens (complaints, map, locations, follow-ups, treatment sites, surveillance, settings) open Log activity instead. Their code is still here. Links to the removed Pestec screens say the page wasn't found.

Past baiting requests and Pestec reports stay in the database. Nothing in the app can send a new one.

## Privacy

- Complainant names and contact details are never saved.
- The photo field reminds staff to attach field evidence only and avoid personal information.

## Email test mode

While the workspace secrets `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` are both set, every email goes only to the test address (the "Pestec replies" row in the Email Recipients table), marked "[Test]", with a note saying who would have received it. If no address is saved, a Mailtrap test inbox catches it. Nothing in the app shows that test mode is on: the **Test mode** pill and the Settings page were closed on 2026-12-31. Test mode stays on in this staging workspace for good. On go-live day the `ZITE_MAILTRAP_API_KEY` secret is deleted in the live workspace only ([plan](docs/superpowers/plans/2026-12-29-live-database.md)).

## Repo layout

```
apps/
  rat-complaint-reports/     Staff app (React, TanStack Router, Tailwind)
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
  - `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` turn on email test mode.
- **Type check:** `npm run typecheck` runs `zitejs check`. The apps build and run inside Zite.
- **Run the app on your computer:** the command only works from inside the app's folder. Starting from the repo's top folder:

  ```
  cd apps/rat-complaint-reports
  npx vite dev --config ../../vite.local.config.ts
  ```

  Then open the `Local:` address it prints. Plain `npx vite dev` shows pages, but nothing on them responds; `vite.local.config.ts` says why. The app stops at sign-in, which Zite handles, so it shows "Page not found".

## Build plan and status

The specification is in [`context/app-specification.md`](context/app-specification.md). It describes the app as it was on 2026-12-24, with Pestec. The note at its top says what has changed.

Zite's agent reads the files in [`context/`](context/) and lists them from `context/index.json`. `context/glossary.md` is a copy of `CONTEXT.md`: change both together, or the GitHub check fails.

Being in this repo doesn't mean a feature is live. Check Zite for what has been published.

## More docs

- [DESIGN.md](DESIGN.md): colors, type, spacing and components
- [Emails and reports design](docs/emails-and-reports/DESIGN.md): layout, wording and privacy rules for emails, PDFs and spreadsheets
- [CHANGELOG.md](CHANGELOG.md): changes by date with PR numbers
- [User stories and gaps](docs/user-stories.md): what each user needs, what works and what is missing
- [SF Vector Activity and Treatment Tracker overview](apps/rat-complaint-reports/OVERVIEW.md)
