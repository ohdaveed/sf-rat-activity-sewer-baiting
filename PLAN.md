# Go-live rules and wording

Branch `feat/go-live-rules`, from `main` at `c4252bf`. Terms are in `CONTEXT.md`. Merging, copying to Zite and publishing each need a separate yes. One new database field, Close Reason (long text) on Sewer Baiting Requests, added 2026-12-22 with David's yes. No stored values change.

## Rules (first pull request)
- [x] Burrows: the option reads "Tree well burrow" (stored value stays `Burrow`) and ticking the Burrows sign never sets it.
- [x] Sending or linking a baiting request leaves the complaint's status alone. "Request Sent" stays readable for old records.
- [x] A request is Treated only when every requested point has been reported and at least one was baited. Until then it stays open as Responded. Applies to the Pestec form, edited reports and CSV import.
- [x] "Could not treat" stays open for a supervisor to act on, instead of counting as finished.
- [x] Activity marked "Nothing" no longer keeps a location on the Review page.
- [x] Technicians can change what to treat on pins they logged, including "Nothing", until the pin is on a request.
- [x] Close button for supervisors, with a reason. Must ship with the rule above: nothing in the app closes a request today, so "Could not treat" would never end.
- [x] Unit tests, type check, and a look at the changed screens at phone and desktop size.

## Wording (second pull request)
- [x] Screens and emails say Activity, Visit and Baiting Request. Database and code names stay.

## Decided
- Closing a request needs a reason, kept in the new Close Reason field on Sewer Baiting Requests. Additional Information is part of the referral, so the reason can't go there.
