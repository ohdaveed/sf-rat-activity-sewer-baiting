# Working rules

Rules from David, the workspace owner, for anyone or any agent changing these apps. If a request seems to break one, ask first.

## Approvals

- **Each of these needs its own yes from David, asked for at the time:** merging a pull request, copying code into Zite before it is merged (even for a preview), publishing an app or automation, adding or changing database fields, creating test records, and deleting any record.
- A yes for one step is not a yes for the next. Merging does not publish. Publishing one app does not publish the others: each app and each automation is published on its own.
- **The database in this workspace is staging.** Its records are demo and test data. A separate database for live data will be built before go-live, and it does not exist yet. Never put real complaints or field work in staging. Creating or deleting any record still needs David's yes, in either database.
- **Nothing moves between GitHub and Zite on its own.** Merged code is copied into Zite by hand when David asks, and copying does not publish. Every change made in Zite must also reach GitHub (`ohdaveed/sf-rat-activity-sewer-baiting`) as a pull request. Before copying, check for edits made in Zite that GitHub does not have, and keep them. If you change something in Zite and cannot open the pull request, say so.
- **Never overwrite `packages/components/lib/app-ids.ts` in Zite.** It holds the ids of that workspace's own apps, so staging and live each have their own version. GitHub has staging's. Copied into live, it would send Pestec to the staging form.
- To see what is live, check Zite. Being in the code, or merged on GitHub, does not mean it is published.

## Privacy

- Never collect or store a complainant's name, phone, email or address. Complaint PDFs are redacted on the device before upload.
- Pestec never sees complaints, complainants, Complaint IDs, staff notes or technician names. It gets the location, what to treat and the activity on the request. Supporting activity is sent only as a count and the highest level.
- CSV exports and map popups never have complainant details.
- Never put secrets, passwords or keys in code, in these context files or in a pull request.

## Before go-live (the Demo)

- **Email test mode is on** until David turns it off: every email goes only to the test address in Settings, marked "[Test]". Do not remove, bypass or weaken it. In staging it stays on for good, even after go-live. Only the live setup sends real email. A test send never counts as sent to Pestec.
- Go-live is one day, planned for mid-January 2027. `PLAN.md` on GitHub has the date and the steps.
- Records named DEMO or TEST are practice data.

## Design and wording

- Follow `DESIGN.md`, and `docs/emails-and-reports/DESIGN.md` for emails, PDFs and spreadsheets. Use the named color tokens, never raw hex values.
- **Check every screen on a phone** (390 px wide). Most users are outdoors on a phone.
- Badges: a pill is only for an exception (wrong, late, needs updating, or a test). A normal status is plain text and a finished one is gray text. Before adding a pill, check the rule in DESIGN.md under "Status badges". Draw every status with `<Badge tone="...">`, using a tone from `packages/components/lib/badge-tones.ts`: `danger`, `caution` and `test` are pills, `plain`, `strong` and `quiet` are text. A status gets its words and tone from `src/lib/status.ts` in the staff app. Do not color a badge by hand.
- Meet WCAG 2.2 AA: tap targets at least 44 px, visible focus, status shown with words and not color alone.
- Write in plain language, at about a grade 5 to 8 reading level: short sentences, common words, sentence case.
- Use the words in `context/glossary.md`. For example: "activity", not "activity area"; "visit", never "inspection" for a trip to a location; "baiting request", not "referral".
- Some stored values differ from what people see. Change the label, never the stored value: "Sewer manhole" is shown as "PG&E vault", "Burrow" as "Tree well burrow", complaint status "Inspected" as "Activity logged", Pestec status "Responded" as "Not finished" or "Partly treated".
- **A form must not start with an answer nobody gave.** Ask before adding a preset answer.

## Decided: do not undo without asking

- Only supervisors send baiting requests, and every request starts from logged activity. There is no stand-alone request form.
- A complaint is finished when the technician finishes the inspection. Sending a baiting request does not change its status.
- A treatment failure notice only informs Pestec. It has no due date and does not ask for treatment.
- Pesticide records are never deleted. A wrong one is corrected or marked "Entered by mistake", and the earlier value is kept.
- The Health Code Article 11 feature was built and then removed on purpose. NOV tracking is out of scope.
- Formal inspections stay in a separate system.

## Code

- Check every permission on the server. Hiding a button is not a control.
- The server never trusts signs, levels or addresses sent from the browser for a request to Pestec: it reads them from the database.
- A send that is repeated after a lost connection must never create a second record or a second email (Submission Key).
- Every server call from a published page is a billed Zite run. Fetch on open and after a write, not on a timer.
- GitHub runs the unit tests, the type check and a build of each app on every pull request. The tests do not run inside the Zite sandbox.
- Before calling a pull request ready, read the automated review comments on it and fix the real problems.
