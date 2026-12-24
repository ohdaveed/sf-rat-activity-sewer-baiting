# Closing the five go-live gaps (#121 to #125)

David settled the choices below in a review on 2026-12-24. "My call" marks details David hasn't been asked about.

## Why
Go-live is planned for mid-January 2027. After that, a missed report is a real one. Staff need to know when something is waiting, fix mistakes before Pestec sees them, and act when a treatment fails.

## Order
| Order | Work | Plan | Ships |
| --- | --- | --- | --- |
| 1 | Dashboard fixes David agreed on 2026-12-24 | Its own pull request, not planned here | Before go-live |
| 2 | #121, #124 | `docs/superpowers/plans/2026-12-24-waiting-work.md` | Before go-live |
| 3 | #125 | `docs/superpowers/plans/2026-12-24-edit-logged-activity.md` | Before go-live |
| 4 | #122, #123 | `docs/superpowers/plans/2026-12-24-after-pestec-answers.md` | After go-live if time runs short |

The dashboard fixes come first because they add the **Overdue** and **Not confirmed** filters the morning email links to. Until the last plan ships, a supervisor closes a failed request with a reason and logs the place again.

## 1. Waiting work
- **Review count:** locations with activity to decide on, pins with no location, and treatment failures not sent. Supervisors only. On phones it also shows on **More**, where Review lives.
- **Morning email:** weekdays at 7:30 AM San Francisco time, city holidays included. It gives counts and links only, and isn't sent when nothing is waiting. Lines:
  - Activity to review
  - Treatment failures to send
  - Overdue: no report 14 days after sending
  - Not confirmed: no confirmation within 2 business days
  - Pestec could not treat
  - Places not baited (added by the last plan)
- **Counts match the page each line opens.** A request that is both Overdue and Not confirmed is on both lines, but counts once in the subject.
- **Who gets it:** one checker and one backup, on a **Daily summary** list in Settings. If the list is empty, every supervisor gets it, so an unset list can't hide waiting work.
- **Needs attention** says how many requests with no complaint also need attention, and links to Pestec results.
- **Needs follow-up** gets a button and a required note. Any staff member can flag a report. Only a supervisor can clear the flag. It counts as unfinished until then.
- **Mosquitoes reported** goes away once the Pestec report is reviewed.

## 2. Editing logged activity
- **Edit** on the location page and in Review, for whoever logged the activity or a supervisor, until it is on a baiting request.
- It covers signs and levels, exact spot, staff note and photos. What to treat and the location keep their own controls.
- **Every edit is kept:** the old answer, the new one, who changed it and when. No reason is asked for, the same as mosquito corrections. Editing from a complaint keeps the same history. Pestec never sees it.
- A removed photo stays in the history by name only (my call).
- For activity with mosquitoes, the exact spot is still changed under **Correct this report**.
- Adding a rat sign to a mosquito or cockroach report also marks it as rats, so it can go to Review.

## 3. After Pestec answers
**Request again**
- Supervisors see it when Pestec has reported on every place and at least one wasn't baited, and on requests closed with a place not baited.
- It makes a new request with its own number, for only the places that weren't baited. The supervisor sees the places as a checklist. Ones the app is sure about are ticked. Where Pestec's report doesn't clearly match a place, the supervisor decides.
- **"What's different this time?"** is required: The problem was fixed, Pestec should bring different equipment, Try again, nothing has changed, or Other with a description. Pestec sees the answer in the email and on the form.
- The message to Pestec starts with Pestec's own words from last time, and can be edited. It is in the email only, because the form already leaves staff messages out (my call).
- Signs, level and photos come from the places being sent again. Complaints and supporting activity carry over.
- When the new request is really sent, an old "Could not treat" request closes with "Asked again on SBR-…". A partly treated one stays **Treated**. A test send changes neither.
- Each request can be asked again once. If the new one fails, ask again from that one.

**No more treatment needed**
- For a partly treated request, a supervisor can say no more is needed, with a required reason. The places leave the morning email and the request stays **Treated**. Pestec never sees the reason.

**Technicians hear back**
- **Mine** also covers requests with activity I logged, whether to treat or as support.
- Pestec's report is copied to whoever logged the activity to treat. Supporting activity doesn't add a copy.

**The main risk:** Pestec's form treats pins sent earlier as history and gives the crew no card for them. The same rule is in three places, across both apps. A repeat request must skip it in all three, or Pestec gets a request with nothing to treat.

## Rules for all of it
- WCAG 2.2 AA, touch targets of at least 44 px, plain language.
- Permissions are checked on the server.
- All email goes through `sendOutgoingEmail`, so test mode covers it.

## Database changes
Each needs David's yes, and must be live before the code that reads it is published.
1. Email Recipients, Recipient Type: new choice **Daily summary**.
2. Pestec Treatment Visits: **Review Note**, long text (`reviewNote`).
3. Activity Areas: **Activity Edits**, long text (`activityEdits`).
4. Sewer Baiting Requests: **Previous Request ID**, single line text (`previousRequestId`).
5. Sewer Baiting Requests: **What's Different**, long text (`whatsDifferent`).

The reason for "No more treatment needed" uses the existing Close Reason field. A Treated request with a close reason means its places are settled.

## Not included
Push notifications, a holiday calendar, tracking repairs by other agencies, and editing after Pestec has the activity.

## Approaches considered
- **Morning email:** a named checker and backup (chosen) makes it clear who owns it. Emailing every supervisor needs no setup, but nobody owns it.
- **Request again:** a new linked request (chosen) keeps both records. Reopening the old one mixes two answers in one record. Unlocking the pins in Review weakens the lock that prevents double sends.
- **Missed places:** a reason to clear them (chosen) means someone decided. Dropping them after 14 days needs no work, but a place could be forgotten.
- **Editing:** a small separate form (chosen). The complaint form also changes the address and pin, and needs a complaint to open.
