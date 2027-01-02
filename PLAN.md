# Go-live plan

**Goal:** HHVC technicians use the staff app for real work, on a live database that starts empty.

**Date:** Tuesday 2027-01-12. The only fallback is Tuesday 2027-01-19 (David, 2026-12-24). Decide which by Friday 2027-01-08.

The app is for HHVC staff only. Pestec no longer uses it (David, 2027-01-01). Staff can open two pages: **Log activity** and **Pesticide and PUR**.

Each merge, copy to Zite, publish, database change, test record and deletion needs its own yes from David. See `context/working-rules.md`.

## 1. Finish removing Pestec from staging

- [x] Remove Pestec from the code and docs (#293).
- [x] Copy it to Zite. Done 2027-01-01. Not published at the time of writing.
- [ ] Decide whether the preview files from #282, which is not merged, stay in Zite. Publishing would include them.
- [ ] Check the preview on a phone: log rodent activity with a photo, log a pesticide application, and open Pesticide and PUR.
- [ ] Publish the staff app.
- [ ] After that, delete Pestec Portal in Zite. The staff app published before #293 loads its alert email pictures from it. Stop if Zite says deleting it would also delete database records.
- [ ] Remove the unused `ZITE_PESTEC_LINK_SECRET`, and take Pestec out of the staff app's description in Zite.

## 2. Build the live database

Follow [the live database plan](docs/superpowers/plans/2026-12-29-live-database.md), with these changes now that Pestec is out:

| In that plan | Do this instead |
| --- | --- |
| Copy and publish both apps | Only the staff app. Delete Pestec Portal from staging first, so it isn't copied |
| Put both live app IDs in `app-ids.ts` | Only `STAFF_APP_ID`. Leave `PESTEC_APP_ID` as it is |
| Give live its own `ZITE_PESTEC_LINK_SECRET` | Skip |
| Add Pestec's bait products and email addresses | Skip |
| Fill in Settings in the live app | Staff can't open Settings. Add these records in the database: supervisors, Mosquito alerts, Technician emails, and the test address (type "Pestec replies") |
| Test a complaint, Review, a request and Pestec's form | Test the two pages staff can open, as in part 1, and offline saving |
| Check that staging form and map links are refused | Skip |
| Watch the first real request arrive at Pestec | Watch the first real activity and pesticide record save |

- [ ] Tasks 2 and 3: make the copy and separate it from staging (suggested by 2027-01-05).
- [ ] Tasks 4 and 5: add the records above and test (suggested by 2027-01-07).
- [ ] Task 6: go-live day.

## 3. Questions for David

- **Should technicians be able to log mosquitoes?** Log activity has offered only Rodent activity and Pesticide application since 2026-12-31. The mosquito alert is the only email the app still sends, and a new entry from that form can't start one. Only an entry saved by an older version, or a resend from Pesticide and PUR, can. To test the alert email, use a resend.
- **Does the go-live date still hold?** It was set when Pestec was part of the plan.

## After go-live

- Nader's monthly pesticide report for the state is due by the 10th of each month, first on 2027-02-10.

## Still true

- Pesticide records are never deleted. A wrong one is corrected or marked as entered by mistake.
- FourStar Briquet is the 45 day briquet. For the state report, one briquet is 0.48 oz.
- Email test mode stays on in staging for good. In live, it is turned off on go-live day.

The finished plans that used to be in this file, including the Pestec work, are in git history before 2027-01-01.
