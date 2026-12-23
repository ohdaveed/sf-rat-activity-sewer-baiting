# Pestec Treatment Report

External (no sign-in) app where Pestec reports what they did at a baiting request. It shares the database with the internal app, Rat Complaint Reports.

## How Pestec gets here
The Pestec referral email from Rat Complaint Reports carries two buttons on the same signed link: "Confirm receipt" (adds `confirm=1`) and "Report treatment results". Its URL is `/respond/<request id>?v=&exp=&sig=`, signed with HMAC-SHA256 using the workspace secret `ZITE_PESTEC_LINK_SECRET`. Each link works for one request only, expires 120 days after the first send, and stops working when staff press "Revoke link" (which bumps the request's Pestec Link Version).

## Screens
- `/respond/$requestId`: request header, visit details, one card per burrow, catch basin or PG&E vault, started from the points DPH asked to have treated (bait, rodent signs, obstruction, missing wire/PVC, mosquito check, photos; burrows skip the sewer-only questions), confirmation screen. A source DPH placed on the map gets a card too. For an area, the page says how far to search and starts with one blank card. Drafts are kept on the phone until sent.
- With `confirm=1`, the same page first shows "Thanks, DPH knows you have <Request Number>". After the page loads in a browser it calls `markPestecLinkOpened`, which records Email First Opened At (first time) and, with `confirm=1`, Acknowledged At. It is never called from the loader, so mail-scanner previews and prefetches do not count.
- The visit has one date, "Date baited" (stored as Date Responded). The header shows the 14-day due date until the first report.
- Expired or invalid link screen; `/` tells visitors to use the email button.

## What a submission does
`recordPestecVisit` in `src/lib/pestec.server.ts` is the one write path. It validates with the shared schema in `src/lib/pestec-form.ts`, saves a Pestec Treatment Visit and its Pestec Treatment Locations, updates the request's Pestec Status, adds a "Pestec" note to the complaint, emails a summary to the "Pestec replies" address (requesting technician Cc'd), and sends a mosquito alert to the "Mosquito alerts" list when larvae or adults are reported. Either list falls back to david.arrizon@sfdph.org when empty. If a submission is sent again with the same Submission Key (for example after a dropped connection), it finishes any steps the first try missed (locations, request update, note) instead of stopping, and emails already sent are not sent twice. All email goes through `src/lib/outgoing-email.server.ts` (same file in both apps), which sends only to the "Pestec replies" address while email test mode is on.

## Privacy
Server functions are `publicFn` and check the signature before reading anything. They return only the request number, Location ID, linked nearby addresses, sewer location, ZIP, GPS, date observed, activity observed and level, the source or area to treat, and the date, time, activity, severity, treatment point, exact spot, GPS and address of each logged pin. Supporting activity is never read here. Complainant and complaint details are never read.
