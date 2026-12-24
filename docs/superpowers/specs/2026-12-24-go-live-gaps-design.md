# Closing the five go-live gaps (#121 to #125)

Draft. David hasn't approved it. "My call" marks choices David hasn't confirmed.

## Why
Go-live is planned for mid-January 2027. After that, a missed report is a real one. Staff need to know when something is waiting, fix mistakes before Pestec sees them, and act when a treatment fails.

## Three pieces of work, in this order (my call)
| Order | Issues | Plan |
| --- | --- | --- |
| 1 | #121, #124 | `docs/superpowers/plans/2026-12-24-waiting-work.md` |
| 2 | #125 | `docs/superpowers/plans/2026-12-24-edit-logged-activity.md` |
| 3 | #122, #123 | `docs/superpowers/plans/2026-12-24-after-pestec-answers.md` |

Each one can ship without the others.

## 1. Waiting work
- **Review count:** locations with activity to decide on, pins with no location, and treatment failures not sent. Supervisors only. On phones it also shows on **More**, where Review lives.
- **Morning email:** weekdays at 7:30 AM San Francisco time (my call). It lists activity to review, treatment failures to send, requests late or not confirmed, and requests Pestec could not treat. It gives counts and links only, and isn't sent when all four are zero.
- **Who gets it (my call):** a **Daily summary** list in Settings, for the daily checker and backup. If the list is empty, every supervisor gets it.
- A failed request stays in the email every day until someone closes it or asks again.
- **Needs attention** says how many requests with no complaint also need attention, and links to Pestec results.
- **Needs follow-up** gets a button and a required note. It counts as unfinished until marked reviewed.
- **Mosquitoes reported** goes away once the Pestec report is reviewed.

## 2. Editing logged activity
- **Edit** on the location page and in Review, for whoever logged the activity or a supervisor, until it is on a baiting request.
- It covers signs and levels, exact spot, staff note and photos. What to treat and the location keep their own controls.
- For activity with mosquitoes, the exact spot is still changed under **Correct this report**, which keeps a history.
- Adding a rat sign to a mosquito or cockroach report also marks it as rats, so it can go to Review.

## 3. After Pestec answers
- **Request again** shows to supervisors on "Could not treat" requests, and on closed requests where nothing was baited. It makes a new request with its own number.
- The new request copies the place, the pins to treat, their details and photos, the complaints and the supporting activity.
- The message to Pestec starts with Pestec's own words from last time. The supervisor can edit it. The close reason is never copied. The message is in the email, not on Pestec's form, which already leaves staff messages out (my call).
- When the new request is really sent, the old one closes with "Asked again on SBR-…", so it stops counting as unfinished. A test send closes nothing.
- Each request can be asked again once. If the new one fails, ask again from that one.
- **Mine** also covers requests with activity I logged, whether to treat or as support.
- Pestec's report is also copied to whoever logged the activity to treat. Supporting activity doesn't add a copy (my call).

**The main risk:** Pestec's form treats pins sent earlier as history and gives the crew no card for them. The same rule is in three places, across both apps. A repeat request must skip it in all three, or Pestec gets a request with nothing to treat.

## Rules for all three
- WCAG 2.2 AA, touch targets of at least 44 px, plain language.
- Permissions are checked on the server.
- All email goes through `sendOutgoingEmail`, so test mode covers it.

## Database changes
Each needs David's yes, and must be live before the code that reads it is published.
1. Email Recipients, Recipient Type: new choice **Daily summary**.
2. Pestec Treatment Visits: **Review Note**, long text (`reviewNote`).
3. Sewer Baiting Requests: **Previous Request ID**, single line text (`previousRequestId`).

## Not included
City holidays, push notifications, editing after Pestec has the activity, a history of edits, and asking again for only some of the pins.

## Approaches considered
- **Morning email:** one shared list (chosen) makes it clear who owns it. Emailing every supervisor needs no setup, but nobody owns it. A count alone needs someone to open the app.
- **Request again:** a new linked request (chosen) keeps both records. Reopening the old one mixes two answers in one record. Unlocking the pins in Review weakens the lock that prevents double sends.
- **Editing:** a small separate form (chosen). The complaint form also changes the address and pin, and needs a complaint to open.
