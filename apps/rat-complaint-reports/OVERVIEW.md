# Rat Complaint Reports

A private workspace for the Healthy Housing and Vector Control team to enter complaint reports, assign technicians, record field observations, and send inspection activity to Pestec. Complaint intake avoids complainant identity and contact details; technician reports remain linked to the originating complaint.

## Screens
- `/`: complaint queue. Search, status and sort are kept in the address, so links and Back/Forward land on the same view. Phones get stacked rows instead of a table.
- `/complaints/new`: new complaint. Complaint ID is required and typed by staff (letters, numbers, hyphens, up to 40). "Generate ID" fills `HHVC-YYYYMMDD-XXXXXX` for complaints that arrive without one. An ID already in use (any case, archived included) is refused; if two saves of the same new ID land at once, the earlier one keeps it.
- `/complaints/$id`: complaint detail, with the Pestec response card (see below).
- `/complaints/$id/inspect`: record an inspection.
- `/settings`: Pestec email recipients, Pestec replies address, Mosquito alerts list and bait products.

## Pestec referrals
- Recording an inspection saves an Activity Area and a Sewer Baiting Request with a Request Number (`SBR-<year>-<seq>`) and emails Pestec. The email has "Confirm receipt" and "Report treatment results" buttons on a signed link to the Pestec Treatment Report app (needs the `ZITE_PESTEC_LINK_SECRET` secret), a 14-day treat-by date and a GPS row with a Google Maps link.
- Recipients must be at @pestecipm.com or a Mailtrap demo inbox (@inbox.mailtrap.io, shown as "Demo inbox"). While a demo inbox is saved, referrals go only to demo inboxes, with a "[Demo]" subject prefix.
- Replies go to the "Pestec replies" address in Settings, which also gets a copy of every treatment report (falls back to nader.shatara@sfdph.org). The requesting technician is Cc'd.
- The Pestec response card shows Sent, Opened, Acknowledged and Baited dates and each reported visit, with Mark reviewed and Revoke link. It flags no acknowledgement after 2 business days and no report after 14 days.
