# Plan: log activity by pin, supervisor sends baiting requests

Branch `feat/log-activity`. Approved by the user on 2026-12-22, then changed the same day: logging must be
as easy as dropping a pin or tapping "Use my location", a session's activity goes to the supervisor as one
group, and the supervisor can turn several groups into requests. Do not publish either Zite app or merge the
PR without asking.

## Rules

- **Logging.** One "Log rodent activity" screen replaces "Record inspection", "Add area" and "New baiting
  request". A pin is enough; signs, levels, pests, photos and details are optional. Several pins are kept on
  the phone and sent to the supervisor together. Logging never emails Pestec. A complaint is optional.
- **Group** = the pins sent together. They share a `Group Key` and a `Logged At` time.
- **Sent** = linked to a request whose `sentToPestecAt` is set. Test sends and unsent requests don't count.
  Activity linked to an unsent request opens that request; it can't go into a second one.
- **"No activity found"** never counts as unsent activity, never appears in review and can't go in a request.
- **Combining.** Ticked activity within 500 ft goes into one request; farther apart becomes separate requests.
  Unsent activity from other groups within 500 ft is added too, and the supervisor can untick it.
- **Supervisors only** (checked on the server): review, create, send and resend.
- **Activity on a baiting request can't be edited**, sent or not, so the request and its activity always match.
  The supervisor edits the request; the technician logs new activity.
- **Pestec sees** a table with the date, time, activity, severity, GPS and address of each spot. Never complainant details, and never the
  technician's free-text notes unless the supervisor types them into the request.
- **Status.** The stored value stays "Inspected" because the published app still uses it. The label is
  "Activity logged".
- Offline items queued by the older version still save, but as activity only: no email.

## Tasks

- [x] Database fields on Activity Areas, and the synced types
- [x] Pure logic with tests: combine by location, sent state, merged details, map date rule
- [x] Server: save a group, supervisor review data, create and send requests, supervisor-only send
- [x] Log screen: pin or "Use my location", list of pins, offline queue
- [x] Review screen: groups by date and time, split by location, send
- [x] Map: unsent activity always shown, sent activity faded, 500 ft circle, "Add to queue"
- [x] Pestec email and Pestec form list each spot
- [x] Labels, navigation, settings text, docs, changelog
- [x] Typecheck, tests, browser check at phone and desktop width
- [x] Pull request (#42)
- [x] Unpublished copy in Zite (`c5fde67`). Both apps build. Not published.

Added 2026-12-22 at the user's request: the Pestec page (`/pestec`) is named "Sewer Baiting Queue", and the supervisor button is "Add to queue", which opens the request page. Pestec is emailed only from "Send to Pestec" there.

Also added 2026-12-22: the request page, request detail, Pestec email and Pestec form show the logged activity as a table (date, time, activity, severity, GPS, address). Staff also see the technician's name and notes.

- [x] Activity table on the request, email and Pestec form

## Area history (branch `feat/area-history`, on top of #42)

Approved 2026-12-22. Supervisors only. Do not merge or publish without asking.

- [x] Server: everything inside the circle, not just the newest 2,000 records
- [x] Page with map, area size, counts and history list; links from the map
- [x] Typecheck, tests and browser check with a stand-in map
- [x] Pull request (#43)

## Locations, inspections and batches (branch `feat/locations`, on top of #43)

Design agreed and database changes approved by the user on 2026-12-22. Do not merge, publish or email anyone without asking.

Design:
- Location: one property (apartment building = one location) or one street spot. One Location ID per place: the PDF's ID when there is one, otherwise the app makes `L-1001`, `L-1002`... The letter keeps it clear of PDF numbers. Created only on save. Existing locations within 500 ft are offered first, nearest first.
- Street spots link to nearby addresses (within 500 ft, ticked by staff). Their complaints show as related, not as the spot's own.
- Complaints link by Location ID; if blank, suggest by block/lot, then address, and staff confirm. Same ID with a different address: ask, don't link.
- Inspection: one per location per visit (date, time, technician, optional number from the separate inspections database). Each pin has signs with severity, GPS, notes, photos and a treatment point: burrow, catch basin, manhole or none. No complaint needed.
- Batch: supervisor ticks locations with unsent activity, sends one email, `BATCH-2026-0001`. Each location keeps its own SBR number and report link, and needs at least one point to treat. Activity grouped by inspection date. Pestec never sees complaint or complainant details, staff notes or technician names. Can be re-sent with new activity; warn if the last request is still open.
- Pestec reports once per Location ID, one line per burrow, catch basin or manhole.
- Technicians create locations, correct addresses, link addresses. Supervisors merge, archive and send.
- "Review activity" becomes a list of locations with unsent activity, replacing the 500 ft grouping.

Tasks:
- [x] Database: Locations, Inspections, Request Batches, plus links and fields; nothing removed
- [x] Rules with tests: IDs, matching, grouping by inspection date, who can do what
- [x] Server: locations, inspections, linking complaints, merge, archive
- [x] Logging: choose or create a location, treatment point per pin, inspection saved on send
- [x] Locations list and location page
- [x] Review and send a batch; email
- [x] Pestec form: report per Location ID, burrow as a type
- [x] Link the two live complaints (`123951` and `L-1002`)
- [x] Typecheck, tests, browser check, docs
- [x] Pull request (base `feat/area-history`; not merged, not copied to Zite, not published)
