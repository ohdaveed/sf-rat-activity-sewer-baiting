# User stories and gaps

> **Out of date since 2027-01-01.** Pestec no longer uses these apps, and staff can open only Log activity and Pesticide and PUR. Kept as a record of what was planned.

Written 2026-12-24 from the code at `be1093a`, the app specification and the go-live plan. Updated the same day for what was built afterwards: G1 and G4 (PR #134) and G5 (PR #149).

**How sure this is.** What the app does today was checked in the code. Nothing was tested in the live apps. What people need is inferred: no technician, supervisor or Pestec crew member was interviewed. Use the go-live rehearsal to check it (see [Check with real people](#check-with-real-people)).

**Status:** ✅ works · 🟡 partly works · ❌ missing. A gap number, such as G1, points to [Gaps](#gaps-most-useful-first).

## Who uses the apps

| User | Main job | App |
| --- | --- | --- |
| **Technician** | Visit complaints, record what they see | Staff app, mostly on a phone |
| **Supervisor** | Decide what goes to Pestec, follow up, assign work | Staff app, mostly on a computer |
| **Pesticide record keeper** | Enter mosquito pesticide in the state's Pesticide Use Report (PUR) | Staff app |
| **Program manager** | See trends, hold Pestec to its targets, get alerts | Emails, staff app |
| **Pestec crew** | Find the site, treat it, report back | Email link, no sign-in |
| **Pestec office** | Plan work and make sure nothing is missed | Email, shared map |

One person can have several of these jobs.

## Technician

| # | As a technician, I want to… | So that… | Status |
| --- | --- | --- | --- |
| T1 | see my open complaints, nearest first, with directions | I can plan my route | ✅ |
| T2 | turn a complaint PDF into a record without saving the complainant's details | I type less and protect privacy | ✅ |
| T3 | drop a pin and answer only the questions that fit what I saw | logging is quick on the street | ✅ |
| T4 | record "no activity found" | the complaint shows I checked | ✅ |
| T5 | log activity with no signal | I don't lose work | ✅ |
| T6 | open my complaints with no signal | I know the address and what was reported | ❌ G6 |
| T7 | tie activity to its complaint, even afterwards | the case file is complete | 🟡 G6 |
| T8 | fix a mistake in what I logged | the record is right | ✅ **Edit** on the location page and in Review, until the activity is on a request (G5, built) |
| T9 | know when a complaint is assigned to me | I don't have to keep checking | ❌ G7 |
| T10 | know what happened to activity I logged | I can answer questions and decide on a return visit | 🟡 G3 |
| T11 | see past activity at an address before I go | I know what to look for | 🟡 The location page has it. Area history is for supervisors only |

## Supervisor

| # | As a supervisor, I want to… | So that… | Status |
| --- | --- | --- | --- |
| S1 | review new activity by location and send up to 10 at once | Pestec gets clear requests | ✅ |
| S2 | ask for one source or a small area, backed by nearby activity | we treat the cause | ✅ |
| S3 | be told when something is waiting for me | nothing sits unseen | ✅ A count beside **Review** (a dot on **More** on a phone) (G1, built). The weekday morning email was removed on 2026-12-30 |
| S4 | see which requests are late or not confirmed | I can call Pestec | ✅ On Pestec results. **Needs attention** on Complaints also counts late requests with no complaint (G4, built) |
| S5 | try again when Pestec could not treat a place | the problem still gets fixed | 🟡 G2. Only by a workaround |
| S6 | tell Pestec about larvae in a catch basin, and see repeat basins | they know where treatment failed | ✅ |
| S7 | reassign many complaints at once | work continues when someone is out | ✅ |
| S8 | see how much work each technician has, and how old it is | I can balance it | ❌ G11 |
| S9 | flag a Pestec report that needs more work | it isn't lost after I read it | ✅ **Needs follow-up** with a note (G4, built) |
| S10 | track a blocked or damaged sewer until it's fixed | Pestec can bait it next time | 🟡 G9. A supervisor can assign a follow-up visit to the site, but nothing marks the sewer fixed |
| S11 | know if baiting worked | I can stop, repeat or change it | 🟡 G8. Treatment sites flags repeated rodent activity, but doesn't compare it with when the site was baited |

## Pesticide record keeper

| # | As the record keeper, I want to… | So that… | Status |
| --- | --- | --- | --- |
| P1 | see only what is still to enter in PUR | I don't miss or repeat an entry | 🟡 Each report says if it is in PUR, and the menu counts what is left. The list can't be narrowed to those since "To do in PUR" was removed (PR #264) |
| P2 | see what changed after I entered it | PUR stays right | ✅ A pesticide in PUR can't be changed unless someone undoes the PUR mark first (PR #264) |
| P3 | get one month of applications as a spreadsheet | I can check totals and keep a file | 🟡 G10. PUR Log's **Monthly summary** downloads each product's totals for a month. Single applications can be copied, not downloaded |

## Program manager

| # | As a program manager, I want to… | So that… | Status |
| --- | --- | --- | --- |
| M1 | get an email when mosquitoes are found | I can act the same day | ✅ |
| M2 | see how fast Pestec responds against the 30-day target | I can manage the contractor | ✅ |
| M3 | see where activity is going up or down | I can focus the team | ✅ |
| M4 | see how many complaints came in, were finished, and how long they took | I can report on the program | ❌ G11 |
| M5 | choose who gets the monthly pesticide report | it still arrives when staff change | Not needed: that email was removed on 2026-12-30. The PUR Log's **Monthly summary** has the totals |

## Pestec crew and office

| # | As Pestec, I want to… | So that… | Status |
| --- | --- | --- | --- |
| C1 | see exactly where to go and what to treat | I don't waste a trip | ✅ |
| C2 | confirm receipt in one tap | DPH knows I have it | ✅ |
| C3 | report results on my phone without an account | it takes a few minutes | ✅ |
| C4 | correct a report I sent | the record is right | ✅ |
| C5 | see every open request and its due date in one place | nothing is missed | 🟡 G12. The map lists them, but can't open the report form |
| C6 | tell DPH when I plan to go, or that I'll be late | they don't have to chase me | ❌ G13. Replying to the email is the only way |
| C7 | report from a place with no signal | I can finish on site | 🟡 G14. Answers are kept, but photos and Send need a signal |

## Gaps, most useful first

Size is a rough guess: S is one small change, M is a few connected changes, L needs its own design.

### Before go-live

**G1. Nobody is told when work is waiting (S3) · M**
**Built 2026-12-24 (PR #134).** David removed the weekday morning email on 2026-12-30. The count beside **Review** stays.
Staff get an email when Pestec sends a report or when mosquitoes are found. New rat activity and late or unconfirmed requests wait silently until someone opens the right page. The Review tab shows no count. The go-live plan depends on one person checking every working day, with a backup.
- *Build:* a count on the Review tab, and one weekday morning email to supervisors.
- *Done when:*
  - The email counts activity to review, treatment failures to send, requests not confirmed or late, and requests Pestec could not treat, each with a link.
  - No email goes out when every count is zero.
  - It follows email test mode.

**G2. There is no way to ask again after a failed request (S5) · M**
When Pestec can't treat a place, or a supervisor closes the request with nothing baited, *supporting* activity goes back to Review. The *main* activity does not: once sent, it counts as sent for good (`activityState` in `activity-groups.ts`). It can't start a new request either. The complaint says "Decide what's next" but offers no next step. Today a supervisor has to get the activity logged again, place the source by hand on the map, or ask Pestec by email to go back on the same link.
- *Build:* a **Request again** button that starts a new request from the same pins.
- *Done when:*
  - The button shows on "Could not treat" requests, and on closed requests where nothing was baited.
  - The new request links to the old one, and Pestec sees why it failed last time.
  - The old request keeps its own record.

**G3. Technicians don't hear back (T10) · S**
**Mine** on Baiting requests means "sent by me" (`baiting-logic.ts`). Only supervisors send, so a technician who never filed a request in the older form sees an empty list. The copy of Pestec's report also goes to the supervisor who sent the request, not to the person who logged the activity.
- *Build:* count activity I logged as mine, and copy that technician on the report.
- *Done when:* a technician opens **Mine** and sees each request that includes their activity, with its result.

**G4. Three warnings don't work as people expect (S4, S9) · S each**
**Built 2026-12-24 (PR #134).**
- **Needs attention** on the complaint queue starts from complaints. A late request made from the map with no complaint never shows there. *Done when* the filter says how many others are late and links to Pestec results.
- **Needs follow-up** exists on the server and shows on the list, but no button sets it. *Done when* staff can choose it with a short note, or it is removed.
- **Mosquitoes reported** on a complaint never clears, even after the report is reviewed (`complaint-attention.tsx`). *Done when* it goes away after review.

**G5. Activity without a complaint can't be corrected (T8) · S**
**Built 2026-12-24 (PR #149).**
Editing needs a complaint (`saveActivityArea`). For a rat pin logged from the Log tab, only what to treat and the location can be changed. Wrong signs, spot or photos stay. Mosquito answers can already be corrected.
- *Done when:* the technician who logged it, or a supervisor, can edit it until it is on a request.

### Next

**G6. Complaints need a signal (T6, T7) · L**
With no signal, a fresh start opens only the Log page. That page can't choose a complaint, and activity can't be linked to one later. So the complaint stays Open and its case file misses the visit.
- *Build first (S to M):* let staff link activity to a complaint afterwards. Suggest open complaints near the pin.
- *Build later (L):* keep my open complaints on the phone: ID, address, pin and what was reported. Complaint text on a phone needs a privacy decision first.

**G7. No notice when a complaint is assigned (T9) · S**
Assigning or bulk reassigning sends nothing.
- *Done when:* the new inspector gets one email per action, not one per complaint. Assigning to yourself sends none.

**G8. Nobody is asked if baiting worked (S11) · M**
**Partly built 2026-12-30 (PRs #268, #276):** Treatment sites flags a site with rodent activity on 2 or more days in the last 90, and a follow-up visit has a due date.
A request is finished once a point is baited and all are reported. The app shows bait eaten, but not whether rats came back.
- *Build:* flag new rat activity near a place treated in the last 90 days, and offer an optional recheck date.
- *Decide first:* does the team recheck sites today? If not, build only the flag.

**G9. Sewer problems have no ending (S10) · M**
**Partly built 2026-12-30 (PR #276):** a supervisor can assign someone to visit the site by a due date. The list on Pestec results still works as described here.
Blocked sewers and missing wire or PVC are listed by date. There is no owner, no "fixed" mark, and they drop off when the chosen period passes.
- *Done when:* each one stays listed until someone marks it fixed or passed to another agency, with a date and note.

**G10. PUR needs a file (P3) · S**
**Partly built 2026-12-28 (PR #226):** the PUR Log has a date filter and a monthly summary to download.
The monthly report email was removed on 2026-12-30, so it no longer needs a setting for who gets it.
- *Done when:* one month's applications can be downloaded.

**G11. There are no numbers about complaints (M4, S8) · M**
Pestec results measures Pestec. Nothing measures our own work.
- *Build:* complaints received, finished and still open by month, days from received to first visit, and open complaints by technician with the oldest first.
- *Decide first:* agree on how numbers by person will be used before showing them.

### Later, after asking Pestec

**G12. Pestec can't work from one list (C5) · M**
Each request has its own email. If it's lost, DPH must send it again. The map was designed as read-only, and reporting from it was left out of its [design](superpowers/specs/2026-12-23-pestec-activity-map-design.md).
- *Suggest:* a weekly email to Pestec's saved addresses listing open requests, each with its own report button. This keeps the map read-only.

**G13. Pestec can't give a planned date or say it will be late (C6) · S to M**
- *Suggest:* an optional "We plan to treat on" date on the confirm page. Staff see it beside the due date.

**G14. The report form is hard to finish in the field (C7) · S, then L**
A report can cover 25 places but holds only 10 photos in total. Photos must upload before Send.
- *Suggest:* raise or split the photo limit first. Add sending without a signal only if crews say they need it.

## Not recommended now

- **Pestec accounts.** Signed links work, and G12 solves most of the need.
- **Contacting the complainant.** The app leaves out their details on purpose.
- **Full inspections.** They stay in the separate system.
- **More map views.** The map is ahead of the follow-up tools.

## Check with real people

Ask each person to do the task while you watch. Don't explain first.

1. **Two technicians:** "Show me your last complaint, from getting it to finishing it. Where did you lose signal?" (G3, G5, G6, G7)
2. **A backup supervisor:** "The main supervisor is out today. Find what needs doing." (G1, G4)
3. **A supervisor:** "Pestec couldn't get into this vault. What do you do next?" (G2, G9)
4. **Pestec's office:** "How do you track our requests now? What happens when one will be late?" (G12, G13)
5. **A Pestec crew member:** "Report your last job on this phone." Ask if they would rather use Spanish or another language. The form is in English only. (G14)
