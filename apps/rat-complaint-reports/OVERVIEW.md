# Rat Complaint Reports

A private workspace for the Healthy Housing and Vector Control team to enter complaint reports, assign technicians, record field observations, and send inspection activity to Pestec. Complaint intake avoids complainant identity and contact details; technician reports remain linked to the originating complaint.

## Screens
- `/`: complaint queue. Opens on **Mine** (complaints assigned to you); **All** lists everyone's with yours first. Search, Mine/All, status and sort are kept in the address, so links and Back/Forward land on the same view. Each row shows a Pestec badge (Overdue, Not acknowledged, Awaiting Pestec, Responded, Treated, Could not treat, Closed, Test send) and a count of unreviewed Pestec reports; the **Needs attention** status filter shows complaints that are overdue, not acknowledged or have unreviewed reports. Phones get stacked rows instead of a table.
- `/complaints/new`: new complaint. Complaint ID is required and typed by staff (letters, numbers, hyphens, up to 40). "Generate ID" fills `HHVC-YYYYMMDD-XXXXXX` for complaints that arrive without one. An ID already in use (any case, archived included) is refused; if two saves of the same new ID land at once, the earlier one keeps it.
- `/complaints/$id`: complaint detail, with the Pestec response card (see below). A **Needs attention** strip at the top links to each problem (no receipt after 2 business days, report overdue, mosquitoes, reports to review, test send only, link needs resending). Directions button opens the location in Google Maps. On phones, Record inspection sits in a fixed bar at the bottom.
- `/complaints/$id/inspect`: record an inspection. Activity level is required. Large tap targets, a sticky Save bar, Use my location, and it scrolls to the first error. An unsaved draft is kept on the phone until it is saved.
- `/pestec`: Pestec dashboard ("Sewer baiting results"). Pick 30 days, 90 days (default), 6 months or 12 months; key numbers compare with the period before: Awaiting Pestec, median days to respond (14-day target), locations reported, heavy bait take (over half gone; spoiled, missing or unchecked stations left out), sewer problems (obstructed or missing wire/PVC) and mosquito reports. Charts show median days to respond and bait eaten by week. Work lists: Awaiting Pestec, To review, Sewer problems, Mosquitoes and Bait used, each searchable; lists show the newest 500 rows. Period and tab are kept in the address (`/pestec?range=30&tab=sewer`).
- `/settings`: Pestec email recipients, Pestec replies address, Mosquito alerts list and bait products.

Dropping the map pin (new complaint or inspection) fills the nearest cross street from the city's intersection list (DataSF), unless staff already typed one. New complaints also get the parcel (block/lot) and census tract.

On phones a bottom bar holds Complaints, New complaint, Pestec and Settings; it hides on the two form pages, which have their own Save bar. The header shows a **Test mode** pill while referral emails can't reach Pestec (see below). Styling follows DESIGN.md.

## Pestec referrals
- Recording an inspection saves an Activity Area and a Sewer Baiting Request with a Request Number (`SBR-<year>-<seq>`) and emails Pestec. The email has "Confirm receipt" and "Report treatment results" buttons on a signed link to the Pestec Treatment Report app (needs the `ZITE_PESTEC_LINK_SECRET` secret), a 14-day treat-by date and a GPS row with a Google Maps link.
- Recipients must be at @pestecipm.com or a Mailtrap demo inbox (@inbox.mailtrap.io, shown as "Demo inbox"). While a demo inbox is saved, referrals go only to demo inboxes, with a "[Demo]" subject prefix.
- Replies go to the "Pestec replies" address in Settings, which also gets a copy of every treatment report (falls back to david.arrizon@sfdph.org). The requesting technician is Cc'd.
- The Pestec response card shows Sent, Opened, Acknowledged and Baited dates and each reported visit, with Mark reviewed and Revoke link. It flags no acknowledgement after 2 business days and no report after 14 days.
- **Email test mode**: while the workspace secrets `ZITE_MAILTRAP_API_KEY` and `ZITE_MAILTRAP_SANDBOX_ID` are both set, every Pestec email (referrals, report copies, mosquito alerts) goes to the Mailtrap test inbox and reaches no one. Settings shows a banner; delete the API key secret to go live.
- A test send (test mode or a demo inbox) records Demo Sent At and shows "Test send". The request stays Not sent, no 14-day clock starts, and it can still be sent to Pestec for real later.
