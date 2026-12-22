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
- **Pestec sees** address, date and signs with levels for each spot. Never complainant details, and never the
  technician's free-text notes unless the supervisor types them into the request.
- **Status.** The stored value stays "Inspected" because the published app still uses it. The label is
  "Activity logged".
- Offline items queued by the older version still save, but as activity only: no email.

## Tasks

- [ ] Database fields on Activity Areas, and the synced types
- [ ] Pure logic with tests: combine by location, sent state, merged details, map date rule
- [ ] Server: save a group, supervisor review data, create and send requests, supervisor-only send
- [ ] Log screen: pin or "Use my location", list of pins, offline queue
- [ ] Review screen: groups by date and time, split by location, send
- [ ] Map: unsent activity always shown, sent activity faded, 500 ft circle, "Request baiting here"
- [ ] Pestec email and Pestec form list each spot
- [ ] Labels, navigation, settings text, docs, changelog
- [ ] Typecheck, tests, browser check at phone and desktop width
- [ ] Pull request, and an unpublished copy in Zite
