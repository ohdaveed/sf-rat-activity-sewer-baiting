# Live Database Setup Plan

**Status:** Task 1 is live in staging. What's left of it is to open the links in the two test emails. Nothing else has been done yet.

**Goal:** A second Zite workspace, with its own database and its own copy of both apps, ready to go live on Tuesday 2027-01-12 (fallback 2027-01-19). The current workspace stays as staging.

**Decision record:** `docs/adr/0002-live-data-gets-its-own-database.md`

**Approach:** Fix the one thing in the code that ties both apps to staging. Then use Zite's **Duplicate** on the workspace with **Copy database records** off, change what should not be shared, test, and go live.

## What Zite does

From Zite's help pages, read on 2026-12-29:

- Duplicating a workspace makes a separate workspace with its own database. Tables and fields always come across. Records come only if **Copy database records** is on. ([Duplicate, export and import](https://www.zite.com/help/platform/access/duplicate-export-and-import))
- It also copies the chosen apps and automations, context documents, connected accounts, and **secrets with their values**.
- Zite has no staging type of workspace. For a clean *test* workspace it suggests a new one instead of a duplicate. We are copying to make the live one, so we want the same tables, apps and accounts.
- Each plan has a workspace limit: Pro 3, Business 5, Team no limit. We have 2 today, so this makes 3. ([Plans and limits](https://www.zite.com/help/platform/workspaces/plans-and-limits))
- Publishing an internal app doesn't give people access. They have to be invited to it.
- Zite's own GitHub sync allows one workspace per repository, and only a new or empty one. We don't use it, and it can't serve both.

## Options considered

| Option | Result |
| --- | --- |
| **Duplicate the workspace (recommended)** | Same 33 tables, choices and links in one step. No fields to retype. |
| Export, then import | Also leaves records out, but connections and secrets have to be set up again. Only better for moving to another organization. |
| Create a workspace and rebuild the tables | Clean start, but 33 tables with links by hand. Easy to get wrong before January 12. |

## The main risk

The app addresses are written into the code. In a plain copy, the live apps would still use staging's:

- Emails to Pestec would link to the staging form, where a live request doesn't exist, so Pestec couldn't report.
- Staff emails would open the staging app.
- The live app would list staging's staff when assigning a complaint, because it looks people up by app ID.

They are in `app-id.ts`, `reports.server.ts` (`PESTEC_FORM_URL`), `email-layout.ts` (`EMAIL_SEAL_URL`) and `email-map-image.server.ts` (`EMAIL_MAP_URL`) in the staff app, and `pestec-emails.ts` (`INTERNAL_APP_ID`) and `email-map-route.server.ts` in Pestec's. **Task 1 has to be done before the copy is used.**

The second risk is the copied link secret. Pestec's map link is signed only with the secret and a version number, so while both workspaces share a secret, a staging map link can open the live map. **Task 3 changes it before anything is published.**

---

## Task 1: Let one codebase serve both workspaces

*Pull request. Claude writes it. David says yes to merge, to copy it to staging, and to publish.*

- [x] Put the two app IDs in one new file under `packages/` (`packages/components/lib/app-ids.ts`), and have both apps build every address from it. A plain file works better than a secret here: `/email-samples` builds the emails in the browser, which can't read secrets, and a change in `packages/` also rebuilds the automations.
- [x] Never overwrite that file when copying from GitHub to Zite (in `.github/scripts/copy-to-zite.mjs`, with a test), so a later copy can't put staging's IDs back in live. Say the same for copies made by hand, in `context/working-rules.md`.
- [x] Refuse to send email when an app's own address (`ZITE_APP_URL`) doesn't match the IDs in that file. Then a forgotten edit stops the email instead of sending Pestec to the wrong form. Zite's guide says it is always the app's public URL. The test email in the last step confirms that.
- [x] Add a test that fails if either app ID appears in app code anywhere else.
- [x] Copy to staging and publish. Done 2026-12-29.
- [ ] Open the links in the two test emails sent on 2026-12-29. The buttons to Pestec should open the staging form, and the staff button should open the staging staff app.

## Task 2: Make the copy

*David does this in Zite. The Zite connection has no duplicate action, so Claude can't.*

- [ ] In **Settings, Billing & usage**, check there is room for one more workspace.
- [ ] Check that everything meant for go-live is merged, copied to staging and published.
- [ ] Open the workspace, then **⋯, Duplicate**:
  - Name it so nobody mixes them up, such as "LIVE - SF Vector Activity and Pesticide Tracker".
  - Include both apps, **Monthly SF Pesticide Report** and **Weekday waiting summary**.
  - Leave out **GitHub Notices to Notion 2**. A second copy would post every notice twice.
  - Leave **Copy database records** off.
  - Leave **Copy version history** off.
- [ ] Rename the current workspace with "STAGING" at the front.

## Task 3: Separate live from staging

*Before publishing anything in live. Claude can do the parts marked C, each with David's yes. Only a person can set secrets.*

- [ ] C: Compare the two databases' tables, fields, choices and links. Check that every table in live has 0 records.
- [ ] C: Put both live app IDs in the live copy of the IDs file. Email stops if only one is changed, but not if the two are swapped, so check the links in a test email from each app.
- [ ] David: give live its own `ZITE_PESTEC_LINK_SECRET`, new and at least 32 characters.
- [ ] David: check that both Mailtrap secrets came across, so **live starts with email test mode on**.
- [ ] David: check under Integrations that Google Maps, Gemini and email are connected. Notion, GitHub and Anthropic aren't used by the apps. Disconnect them **in this workspace only**. Deleting the account under Connections would disconnect staging too.
- [ ] C: Check that the staff app is internal and Pestec's app is public with no sign-in.

## Task 4: Fill in Settings

Settings are records, so live starts with none. The first supervisor has to be added in the database, because only a supervisor can add another.

- [ ] C: Add David as the first supervisor.
- [ ] David, in the live app: Pestec replies, Mosquito alerts, Technician emails, Daily summary and Always copied. Set **Pestec replies** before any test, because test mode sends everything there.
- [ ] David: Pestec's bait products, and "Other", which the form always needs. Waits on Ned's email to Pestec.
- [ ] **Do not add Pestec's real addresses yet.** That is a go-live day step.

## Task 5: Test live

*Creating and deleting these records needs David's yes.*

- [ ] Publish both apps and both automations, still in test mode.
- [ ] Run one labelled record all the way through: complaint, activity with a photo, Review, request, email, Pestec's form, and the report back in the staff app.
- [ ] Check that every link and picture in those emails goes to a live address, none to staging.
- [ ] Check that a staging form link and a staging map link are both refused by live.
- [ ] Check that maps load in both live apps. If the Google Maps key only allows certain web addresses, add the live ones.
- [ ] Delete the test records and check every work table is empty again. Location IDs and request numbers may not restart at the first number.

The phone rehearsal and the technician walkthrough stay in **staging**.

## Task 6: Go-live day

- [ ] C: Check that the work tables are empty.
- [ ] Check that live and staging have the same code.
- [ ] David: add Pestec's two addresses, and Nader as a supervisor.
- [ ] David: delete `ZITE_MAILTRAP_API_KEY` **in live only**. Real email starts here.
- [ ] Invite the technicians to the live app and give them its address.
- [ ] Watch the first real request arrive at Pestec.
- [ ] Turn off the two scheduled emails in staging, so supervisors don't get two sets.

**If something goes wrong:** put `ZITE_MAILTRAP_API_KEY` back in live. Email stops reaching Pestec again and the records stay.

## Task 7: After go-live

- Code goes from GitHub to staging first, then to live once it has been checked there. Each copy and each publish is its own yes.
- A change to tables or fields is made in staging first, then in live, before the code that needs it is copied to live.
- The copy script already takes the workspace as a setting, so it can serve both. If the automatic copy is turned back on, it should go only to staging. Live should stay a step someone starts.
- `zite.schema.json` and `zite.config.json` in this repo describe staging. App code uses table and field names, not their IDs, so they don't need a second copy.

## Suggested dates

| By | What |
| --- | --- |
| Wed Dec 30 | David checks the workspace limit and agrees to this plan |
| Mon Jan 4 | Task 1 merged, in staging and checked |
| Tue Jan 5 | Tasks 2 and 3 |
| Thu Jan 7 | Tasks 4 and 5 |
| Fri Jan 8 | Decide: January 12 or January 19 |
| Tue Jan 12 | Task 6 |

These dates are a suggestion. If Task 5 isn't clean by January 8, use January 19.

## Not known yet

- Which Zite plan we are on, and so whether there is room for the copy.
- Whether a copied automation starts switched off. Check right after Task 2.
- Whether the copy keeps app access and sign-in settings. Task 3 checks this.
- Whether the Google Maps key is limited to certain web addresses.
