# Supervisor treatment site dashboard

From the staff app, open More → Treatment sites. Supervisors only; each server function checks the user's current role, including timeline reads and writes. Pestec cannot access it.

## Inventory and map

Search address, structure ID, or registry ID. Filter by identity, site type or advisory follow-up. The map displays the same filtered sites as the list; it has a list alternative and uses the existing Maps integration. Select a site for its linked history. Baiting requests associated indirectly through activity or a Pestec report are explicitly labelled related, not confirmed targets. The history includes recorded staff pesticide applications, contractor treatments, activity, requests, and mosquito activity notices. Applications marked entered by mistake stay visible as history.

## What needs attention

These are advisory display signals, not orders, due dates, new treatment requests or emails:

- Rodent evidence on two or more distinct days within the last 90 calendar days, combining staff and Pestec evidence. Same-day duplicate observations count once.
- Unresolved active mosquito activity notices (Waiting or Sent); a correction or settled notice does not create a new active warning.
- A Pestec visit explicitly marked Needs follow-up.
- A not-baited or obstructed report on the latest dated Pestec treatment day, excluding inspection-only visits.

The 90-day threshold is a dashboard design choice, not a formal SFDPH rule. These signals need human assessment.

## Identity and review

Verification requires a supervisor to explicitly confirm the physical identity. It saves only Identity Status, Verified At, and Verified By. A provisional or verified site can be chosen for an unlinked single-point report only when the type, recorded ID evidence, and pin are compatible within 20 m. The server checks the current source and target and rejects stale or already-linked reports. No proximity-only merging, new site creation, record deletion, archive cutover, or sending email is performed here. Potential duplicate registry pairs are advisory, and unresolved points without an eligible match stay in the queue for field review. Multi-point or insufficient-evidence observations are excluded rather than forced into one site.

The database remains staging. Full field/device validation and a separate live database rollout must precede publishing. 
