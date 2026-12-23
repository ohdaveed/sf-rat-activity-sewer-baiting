# Changelog

## 2026-12-23
- Entries waiting to send are tried again automatically, after 15 seconds and then less often, up to every 5 minutes. Before, one could wait until the page was reopened.
- If a phone can't store an entry, the app says to keep the tab open instead of saying it was saved.
- Baiting requests are only for rats and mice. Activity without them can't start, join or support a request, whatever was marked to treat.
- Mosquito larvae in a catch basin go to Pestec only as a treatment failure notice. If a basin has rats and larvae, the baiting request lists the rats only. The larvae switch is gone from the request's edit form.
- A source placed on the map now lists the pests from its supporting activity in the email to Pestec.
- The navigation bar is shorter and fits on one row on tablets and computers. "New complaint" is now only on the Complaint queue, and Settings is the icon at the top right.
- The complaint queue has a List / Map switch. The map opens on your open complaints and shows where you are, with the nearest complaints listed first and directions to each one. The filters work on both.
- On a phone, Get directions starts turn-by-turn navigation right away.
- Phone screens show the work first:
  - A complaint opens with what was reported, right under the address. Print form and Edit are under More.
  - The Activity map starts at the top. Dates, layers and filters open from the Filters button.
  - The complaint queue has one row of buttons, so the list starts higher.
  - Pestec results shows the work lists before the numbers.
  - More in the bottom bar opens Review, Locations, Pestec results and Mosquito reports.
- Review lists "Ready to send" first, with links and counts for the other sections.
- "Activity logged" is the name everywhere. The status filter and menu used to say Inspected.
- An edited baiting request has one resend button, at the top.
- Yellow now means staff need to act. Open is white, Awaiting Pestec is blue and a Moderate level is grey.
- A complaint has one Directions button at the top, plus Open in Google Maps under its map.

## 2026-12-22
- Every pesticide application is now its own record: product, registration number, amount, unit, when, where and who.
  - Under Mosquitoes, technicians tap FourStar Briquet, CocoBear Oil or both, each with its own amount. A catch basin starts at 1 briquet.
  - More than one corner can be picked when several catch basins at an intersection have the same finding. FourStar starts at 1 briquet for each corner.
  - The technician who logged it or a supervisor can correct a record on the Mosquito reports page. The old value, reason, name and time are kept.
  - Archiving a complaint doesn't remove its pesticide records.
- Larvae or pupae in a catch basin mean Pestec's monthly treatment failed. These show at the top of Review, where a supervisor sends Pestec a notice due in 7 days and marks it resolved.
- Repeat catch basins: larvae or pupae in the same catch basin on 2 or more days in 12 months.
  - Review lists them, worst first, with a spreadsheet download. If a corner is missing, it shows as a possible repeat to check.
  - The map gives them a red ring and a count, and can show only them.
  - Pestec's notice and the SFDPH mosquito alert both say when a catch basin is a repeat.
- "Get directions" sits under the Google Maps link on complaints, activity, locations, mosquito reports and the map. Directions start from the current location.
- Tapping the small map on a complaint opens Google Maps.
- On the map, every report with mosquitoes or cockroaches shows that pest: a mosquito in a dark circle or a cockroach in a brown one, beside the rat pin if there are rats too. Zoomed out, each pest keeps its icon with a blue number; zooming in separates the reports.
- Egg raft is a life stage. It is a mosquito report, not a treatment failure.
- A complaint where the technician saw other pests but no rats becomes No Activity. The form says so before sending.
- The staff app is now called SF Vector Activity and Treatment Tracker.
- Log activity starts with what the technician saw: rats, mosquitoes, cockroaches or something else. Only the questions for those pests show.
  - Live rodents and burrows ask how many. Where to treat asks for the corner or the side of the street.
  - Mosquito reports say whether they are a field visit or backdated, and staff can search them on a new Mosquito reports page.
  - Mosquitoes can be in any standing water, such as a bucket or a drain. The form records life stage, level and any pesticide applied, and every mosquito report emails the alert list.
  - Pins without rats don't wait in Review.
- Sewer manholes are now called PG&E vaults on every screen and in emails. Saved records don't change.
- Baiting requests for one source or area
  - Supervisors can choose **Request sewer baiting here** on the map. They pick a catch basin or manhole technicians logged, place a new source on the map, or ask Pestec to search up to 500 feet around an intersection.
  - They tick the nearby activity that backs the request. Pestec sees how many there are and the highest level, not the addresses. That activity stays in Review.
  - The request page lists the supporting activity. **Mark as covered** takes it off Review, and it comes back if Pestec couldn't treat the source. Tree well burrows are marked one at a time.
  - Requests made in Review can have supporting activity too. Both screens warn when Pestec baited the same place in the last 30 days.
  - Supervisors can read complaint notes while they write to Pestec. The notes are never sent.
- Technicians now say where exactly a source is, such as "NW corner", and add a photo or say they couldn't take one. Pestec sees where exactly in the email and on the form.
- GitHub now runs the unit tests and type check on every pull request.
- Fixed: activity saved without signal now keeps what Pestec should treat and the chosen location when it syncs.
- Fixed: photos added without signal are kept with their pin if the page closes before Send.
- Locations (both apps)
  - Supervisors see a notice on the Locations list when two locations share a Location ID. Review and Locations now load every record, however many there are, and look records up by ID faster.
  - Every property or street spot is a location with one Location ID: the one on the PDF, or a new one like L-1002. Its page lists all its complaints, inspections, activity and baiting requests. Street spots can be linked to nearby addresses.
  - Logging activity asks which location the pin belongs to (nearest first, within 500 feet) and what Pestec should treat there: burrow, catch basin, sewer manhole or nothing. Each visit to a location is saved as one inspection.
  - Review lists locations with new activity. Tick several and send them as one batch (BATCH-2026-0001): one email, with a request number and report link for each location, and activity grouped by inspection date. This replaces grouping by 500 feet.
  - Pestec no longer receives the complaint ID or 311 number.
  - The Pestec form starts with one card for each burrow, catch basin or manhole to treat. Sewer questions are skipped for burrows.
- Go-live rules
  - Pestec only treats burrows in tree wells. The choice now reads "Tree well burrow" and is no longer filled in by the Burrows sign. Activity marked "Nothing" no longer waits on Review.
  - Sending a baiting request no longer changes the complaint's status.
  - A request is Treated only when every requested point has been reported. Partly treated and "Could not treat" requests stay open and need attention.
  - The technician who logged a pin, or a supervisor, can change what Pestec treats there on the location page until it's on a request. A pin marked "Nothing" by mistake can now be fixed.
  - Sewer Baiting Queue has a "Not finished" list. An unfinished request now reads "Partly treated" or "Not finished" instead of "Responded".
  - "Add to queue" is now "Check and send".
  - Phones: activity tables show each pin as a block, so what to treat is no longer off screen.
  - The Pestec form no longer starts each point as "Baited". Pestec has to answer.
  - Supervisors can close a request Pestec hasn't finished with **Close request**. A reason is required and shows on the request.
- Wording and layout (both apps)
  - Screens and emails say activity, visit and baiting request. "Inspection" now means only the record in the separate inspections database. Stored values and CSV column names are unchanged.
  - The request page says "Request details", "Location" and "Map pin" instead of "Survey answers", "Location of Sewer" and "Sewer pin".
  - Activity tables fit computer screens without sideways scrolling: time sits under the date, GPS under the address.
  - The Pestec form shows dates like "Dec 25". Settings buttons and fields are larger on phones.
- Rat Complaint Reports
  - Sewer Baiting Queue is now "Pestec results", or "Pestec" in the phone menu.
  - Phones: the Requests filters fold behind one button. On the Complaint queue, Locations and the CSV buttons are under **More**, and Test mode shows once, in the header.
  - Typing in a new complaint starts with the Complaint ID, date and type. Required fields are marked, business details are folded, and a missed field gets the cursor.
  - Baiting requests Pestec already has can't be deleted. A supervisor closes them with **Close request**. Requests that were never sent, and test sends, can still be deleted from the ⋯ menu.
  - Settings: sample addresses no longer look like saved ones, and the test mode note is shorter.
  - Pestec results: "Answered within 14 days" replaces the median and counts late requests with no answer. Lists come before the charts, every request number opens its request, wire or PVC that Pestec replaced no longer counts as a problem, and charts can be shown as tables.
  - Phones: "New complaint" and, for supervisors, "Review" are on the Complaint queue. Filters fold behind one button, and checkboxes are larger.
  - "Log activity" replaces Record inspection, Add area and New baiting request. Drop a pin or use your location; everything else is optional. Pins from one session go to the supervisor together, and it works with no signal.
  - Only supervisors create and send baiting requests, from the new Review page, a map pin or a complaint ("Add to queue"). Activity within 500 feet goes on one request.
  - The map keeps activity that still needs a request, however old, and fades activity already sent. Tapping a pin shows the 500-foot circle.
  - Area history (supervisors, from the map): pick an address or tap the map to see recent and older activity, complaints, requests and treatments within 500 feet, a quarter mile or half a mile.
  - The Pestec page is now "Sewer Baiting Queue". The "Inspected" status is shown as "Activity logged".
  - The duplicate request warning now covers 500 feet instead of 150.
- Pestec Treatment Report: the request header shows a table of the logged activity: date, time, activity, severity, GPS and address. The baiting request page and the email show the same table.
- Rat Complaint Reports: on inspections, activity areas and sewer baiting requests, tapping a sign adds it to a list and asks for its level (Low, Moderate or High). The overall activity level is now the highest one in the list. Levels show on the complaint page, request details, printed case file and Pestec email.
- Pestec Treatment Report: the request header shows each sign with its level.

## 2026-12-21
- Rat Complaint Reports
  - Supervisor role: supervisors (listed in Settings, @sfdph.org only, the last one can't be removed) archive and restore complaints, see archived complaints and change Settings. Technicians change status, inspector and dates only on complaints assigned to them (#26).
  - Complaint queue searches, filters and pages on the server, 25 per page with Previous/Next, so every complaint is reachable. Archived view for supervisors only (#26).
  - New complaints get an assigned inspector (defaults to the person entering it) and today's date assigned (#26).
  - Status rules: inspections and Pestec sends no longer reopen a Closed complaint; closing sets Date closed to today, reopening clears it (#26).
  - Note dates and the year in SBR request numbers use San Francisco time, not UTC (#26).
- Pestec Treatment Report: resending a report (same submission) now finishes any steps a failed first try missed instead of reporting a duplicate, without sending emails twice (#26).
- Repo tooling only, no app change: `.agents/environment.json` sets up agent environments (#27).

## 2026-12-20
- Rat Complaint Reports: new Pestec dashboard at `/pestec` ("Pestec" in the nav). For a chosen period it shows how many requests are waiting on Pestec, how fast Pestec responds against the 14-day target, how much bait is being eaten, sewer problems and mosquito findings, with weekly charts and work lists for follow-up (#20).
- Repo tooling only, no app change: added the modern-web-guidance Claude skill and the chrome-devtools MCP server for Claude sessions (#22).

## 2026-12-19
- Rat Complaint Reports
  - Dropping the map pin fills the nearest cross street from the city's intersection list (DataSF) on new complaints and inspections (#15).
  - Email test mode: while the Mailtrap secrets are set, every Pestec email goes to a test inbox and reaches no one; Settings shows a banner and the header a "Test mode" pill. Test sends show "Test send" and leave the request Not sent with no 14-day clock (#14, #17).
  - DPH fallback contact for Pestec replies and mosquito alerts is now david.arrizon@sfdph.org (#14).
  - Phone layout for field work: bottom nav, Mine/All queue with Pestec badges and a "Needs attention" filter, Needs attention strip, Directions and a fixed Record inspection bar on the complaint page; inspection form with large chips, required activity level, sticky Save, Use my location and a draft kept on the phone (#17).
  - Look: SF.gov colors and type for both apps (DESIGN.md), navy header with the City and County of San Francisco seal (#18, #19).
- Pestec Treatment Report: same email test mode and DPH fallback (#14); SF.gov look and city seal header (#18, #19).

## 2026-12-18
- Workspace source imported from Zite into this repo (#1).
- Rat Complaint Reports
  - Each screen has its own address: queue `/`, `/complaints/new`, `/complaints/$id`, `/complaints/$id/inspect`, `/settings` (#3).
  - Staff type the Complaint ID; duplicates are refused, even when two saves land at once. A "Generate ID" button fills `HHVC-YYYYMMDD-XXXXXX` for complaints without one (#6, #7, #8).
  - Phone layout: stacked queue rows, a shorter complaint page with review status near the top, short dates like "Dec 17", one status colour map, "Delivery" tab renamed "Settings" (#2, #4, #5).
  - Pestec referral emails carry a Request Number, "Confirm receipt" and "Report treatment results" buttons, a 14-day treat-by date and a Google Maps link. Replies go to the "Pestec replies" address; the requesting technician is Cc'd (#12).
  - New Pestec response card on the complaint page: Sent, Opened, Acknowledged and Baited dates, late flags (2 business days to acknowledge, 14 days to report), Mark reviewed and Revoke link (#12).
  - Settings: Pestec replies address, Mosquito alerts list and bait products (#12). Mailtrap demo inboxes (@inbox.mailtrap.io) are allowed as recipients; while one is saved, referrals go only to demo inboxes with a "[Demo]" subject (#13).
- New app, Pestec Treatment Report: a no-sign-in form on a signed, expiring, revocable link where Pestec confirms receipt and reports baiting per manhole or catch basin, with photos and a mosquito check. Reports update the request, add a complaint note and email staff; mosquito findings email the Mosquito alerts list (#12).
- New workspace secret `ZITE_PESTEC_LINK_SECRET` signs the Pestec links (#13).
