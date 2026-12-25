# Closing the remaining High findings in #154

Approved by David in chat on 2026-12-24 (Option A). Covers the three remaining open High findings in [issue #154](https://github.com/ohdaveed/sf-rat-activity-sewer-baiting/issues/154) after PRs #150, #152 and #153 merged.

## Why
1. **Pestec's shared Activity Map (`/map`):** `loadMosquitoSites` returns every catch basin with larvae or pupae unless marked "Not a failure" or corrected away, including `Waiting` findings no supervisor has sent and `DEMO` / `TEST` records. Baiting requests on the same map wait until a supervisor sends them and hide test sends after go-live.
2. **Private-property `"Nothing"` (`treatmentPoint = 'None'`) and `Covered` rat activity:** Pestec never treats burrows on private property (`CONTEXT.md`), so `waitsForReview` leaves `'None'` out of Review. Locations still counts `'None'` as "to review", the Activity Map keeps `'None'` pins forever as "Needs a request" with a **Check and send** link that toasts "already on a baiting request", `RequestSupport` hides **Mark as covered**, and `setLocationArchived` refuses to archive locations with `'None'` or `Covered` spots.
3. **Clearing every rat sign when editing activity:** Modern rat pins always carry a `groupKey` and `'Rats'` in `pestsObserved`, so `isRodentActivity` stays `true` when `signs` is emptied to `[]`. Both edit dialogs and both server handlers (`checkAreaEdit` and `saveLoggedActivity`) let staff save rat activity with zero signs and a blank overall level.

## Goals
- Show catch-basin treatment failures on Pestec's shared `/map` only when their notice status is `Sent` or `Resolved` (and still a failure after any correction), and leave out `DEMO` / `TEST` locations and notice numbers when email test mode is off.
- Keep `waitsForReview` as the single rule for whether rat activity needs a request across `/locations` counts, `/map` pin filtering and sheet actions, `/review?area=` deep links, supporting-activity coverage, and location archiving.
- Refuse saving an activity edit that removes the last rat sign from a rat-only record (`Choose at least one sign.`), while still letting a mosquito or cockroach report drop an added rat sign and letting pre-sign legacy records keep their overall level.

## Not doing
- Changing how `sendFailureNotice` works in email test mode (`test_inbox` leaves status as `Waiting`), or hiding failures on archived complaints (`treatment-failures.server.ts` keeps them intentionally so Pestec is told).
- Changing badge visuals being adjusted in open PR #155.
- Database schema changes (none needed).

## Rules
- Follow `CONTEXT.md` language ("Nothing for Pestec to treat", "Treatment failure", "Covered", "Review").
- On `/map`, a private-property `'None'` rat pin still offers **Request baiting here** (`/map/request`) so a supervisor can request treatment at a nearby catch basin backed by that pin, without offering **Check and send**.
- On `RequestSupport`, the yellow "still in Review" banner counts only `waiting` spots, while unsent `'None'` supporting rat pins can still be ticked and marked **Covered**.
- `setLocationArchived` blocks archiving only when a spot `waitsForReview(spot)` or sits on an unsent draft request (`spot.state === 'in_request'`).

## Approaches
1. **Option A: Shared map waits for supervisor notice (`Sent` / `Resolved`), `waitsForReview` drives map/locations/archiving, and `needsRatSigns` guards edits (picked).** Matches how baiting requests appear on Pestec's map and removes every state contradiction with zero schema changes.
2. Option B: Show `Waiting` technician findings on Pestec's map immediately and only filter `DEMO` / `TEST`. Faster visibility, but unreviewed mistakes reach Pestec before a supervisor checks them.

## Left to the builder
Exact helper names and test fixtures, keeping files touched by open PR #155 minimal.
