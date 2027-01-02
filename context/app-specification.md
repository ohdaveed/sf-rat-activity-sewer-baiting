SF VECTOR ACTIVITY AND TREATMENT TRACKER — APP SPECIFICATION

Updated 2026-12-24 to match the code on GitHub main (commit 2d736e6) and the staging database. Earlier title: SF Rat Activity Survey — Updated App Specification.
- This file says what is built. "Planned, not built" marks something an earlier version of this specification asked for that the code does not do.
- Merged is not the same as live: an app changes for users only when it is published in Zite.
- The words used here are defined in context/glossary.md.

====================================================================
1. OVERVIEW & BRANDING
====================================================================
Two apps for San Francisco Department of Public Health (SFDPH) Healthy Housing and Vector Control. They share one database in the Zite workspace "SF Vector Activity and Pesticide Tracker". That database is staging. A separate one for live data will be built before go-live.
- SF Vector Activity and Treatment Tracker (apps/rat-complaint-reports): the staff app. Invited @sfdph.org staff only.
- Pestec Treatment Report (apps/pestec-treatment-report): the form and map for Pestec, the city's pest control contractor. No sign-in; signed links only.
- Most work starts as a complaint, typed in or read from an EH Complaint Form PDF, a photo of the form, or a CSV file.
- Technicians keep dated notes on each complaint and log activity as map pins from their phones: rats, mosquitoes, cockroaches or another pest, with or without a complaint.
- Supervisors review logged rat activity and send Baiting Requests to Pestec by email. Technicians do not send requests. The earlier 8-question survey form was replaced by Review (see 4.7).
- Pestec confirms receipt and reports its treatment through its own form. Staff see the results on the request, the complaint and the Pestec results page.
- Mosquito larvae or pupae in a public catch basin are a Treatment Failure. A supervisor sends Pestec a notice.
- Every pesticide a technician applies is recorded, listed in the PUR Log, and totaled there by month.
- The team sees complaints, activity, baiting requests and Pestec's treatment visits on a map of San Francisco.
- Branding: the SF.gov brand kit. The rules are in DESIGN.md, and in docs/emails-and-reports/DESIGN.md for emails, PDFs and spreadsheets.
- Badges: a pill is only for an exception, something wrong, late or off the normal path. It is white with a gray outline. A pill that asks for action has a dot: red for urgent (Overdue, Needs resend, Needs follow-up, Could not treat), yellow for pending or not complete (Not in PUR yet, Not confirmed, Not finished, Partly treated). A label has no dot: Backdated, and the test pills (Test send, Test mode, Demo). Every pill has the same solid outline. One card or row shows at most two pills: a test pill first, then the most pressing action, and the rest as plain text; Backdated is a pill only when no action pill is shown, and otherwise a word after the date. A normal status is plain text (Sent to Pestec, Awaiting Pestec, Open), and a finished one is gray text (Treated, Added to PUR, Closed). Levels and counts are text, with only High in bold. The staff app's src/lib/status.ts decides each status's words and tone, the tones are in packages/components/lib/badge-tones.ts, and DESIGN.md has the rule. A stored value never changes for a badge: only the word on screen does.
- Integrations: Google Maps (address search and every map), Zite's built-in email sender (no outside email account), Gemini (reads complaint PDFs after they are redacted), and the city's open data (DataSF) for cross streets, parcels, census tracts and neighborhoods.
- Formal inspections are kept in a separate system. This app records visits and activity, not inspections.

====================================================================
2. ACCESS, ROLES & PERMISSIONS
====================================================================
- Staff app, internal only: SFDPH staff reach it by invitation to their @sfdph.org email. Nobody can sign up on their own. The public and Pestec cannot sign in.
- Pestec uses a separate app with no sign-in (see 4.11). A request link shows one request. The map link shows the shared map. Neither ever shows complaint or complainant details.
- Visibility: every signed-in staff member can see every complaint that is not archived, and every activity record, note and baiting request.
- Complaint edits: technicians edit details, status, inspector and dates only on complaints assigned to them. Supervisors edit and reassign any complaint, and can reassign several at once.
- Complaint notes: any signed-in staff member can add a dated note to any complaint that is not archived. Each note records its author and date. Notes cannot be edited after saving. Planned, not built: editing a note by its author or a supervisor.
- Activity: any staff member can log activity, with or without a complaint. On a complaint, the assigned inspector and supervisors can edit activity until it is on a baiting request. What Pestec should treat at a pin can be changed by the person who logged it or a supervisor, until it is on a request. After that, log new activity. Edit, on the location page and in Review, lets the person who logged activity, or a supervisor, correct it with or without a complaint, until it is on a request: the signs and levels, where exactly, the staff note and photos. The old answers are kept with who changed them and when, and Pestec never sees that history. Where exactly on a mosquito report is corrected on the PUR Log instead. Activity whose edited address or pin no longer fits its location (another address, or more than 500 feet away) goes under the location at the new address, or a new one, or waits in Review under Needs a location when that isn't clear. Activity Review doesn't list stays where it is, and so does "No activity found". Any staff member can use "Move activity to another location" on a location's page, including for activity someone else logged, until it is on a request.
- Mosquito reports and pesticide records are corrected, not overwritten: the person who logged or applied it, or a supervisor, corrects it, and the earlier answers are kept with who and when. A pesticide correction also asks what was wrong (see 4.12).
- Baiting requests: only supervisors create, send and resend them, always from logged activity. A supervisor can edit or delete any request; other staff only a request they filed. A request Pestec already has cannot be deleted: a supervisor closes it with a reason. Requests not sent, and test sends, can be deleted. While Pestec emails are tests, a supervisor can choose **Open Pestec's report form** on a request Pestec doesn't have, to fill in the form without the email. That counts as a test send, and the link stops working once emails go out for real. Deleting a test send also deletes the test reports made on it. One with an imported report, or that Pestec opened, confirmed or answered without a test send, cannot be deleted.
- Supervisors only: Review; treatment failure notices; repeat catch basins; area history; archiving and restoring complaints; the Archived filter; merging and archiving locations; marking supporting activity as covered; closing a request; importing Pestec data from its invoice or a spreadsheet; every change in Settings.
- Any staff member can mark a Pestec report reviewed, flag it as Needs follow-up (only a supervisor can clear the flag), and revoke a Pestec link.
- Archiving: only supervisors archive a complaint, after a confirmation. An archived complaint is hidden from lists and the map, cannot be changed, and can be restored by a supervisor. Its baiting requests and pesticide records stay.
- Supervisors are listed by email in the Supervisors table and managed in Settings. Only @sfdph.org addresses. Matching ignores letter case. The last supervisor cannot be removed. A workspace editor adds the first supervisor in the database.
- Every staff member can edit their own work phone in Settings under My profile.
- Every permission is checked on the server. Hiding a button is not a control.

====================================================================
3. NAVIGATION
====================================================================
Computer, and a tablet held sideways (1024px and wider): a rail of pages down the left side.
- Complaints (home page; "New complaint" and "Import CSV" are here)
- Map
- Log activity
- Review (supervisors only; shows how many items are waiting)
- Locations
- Requests
- Pestec results
- More: PUR Log, Email samples
- Settings is an icon at the top right.

Phone, and a tablet held upright (under 1024px): a bottom bar.
- Complaints
- Map
- Log
- Requests
- More: Review (supervisors), Locations, Pestec results, PUR Log, Email samples
- Settings is in the header. On phones the bar hides on the new complaint page and on a complaint's log activity page, which have their own Send bar.

Also in the header: a Pending Sync button when items saved without signal are waiting, and a Test mode pill while emails cannot reach Pestec.

====================================================================
4. SCREENS & FEATURES
====================================================================

4.1 Complaints (Home Screen)
- Opens on Mine (complaints assigned to you). All lists everyone's, with yours first.
- Search: Complaint ID, address, ZIP, facility.
- Filters: Status (Active leaves out closed complaints; Active and closed; each status; Needs attention; Archived for supervisors only), Inspector, Date received, Needs Pin only, Sort order.
- Needs attention: complaints with a request that is Overdue or Not Confirmed, with a request Pestec reported on but didn't finish, with a request that has to be sent again, or with Pestec reports to review.
- On a computer and on a phone, the address is a blue, underlined link that opens the complaint, and the complaint number is in small gray text under it. Sort by complaint number from the Sort list.
- Columns: Location, Received, Type, Status, Pestec, Inspector. The Pestec column shows the request's state (Overdue, Not confirmed, Awaiting Pestec, Not finished or Partly treated (both stored as Responded), Treated, Could not treat, Closed, Test send), as a pill only when it is an exception, and how many Pestec reports need review.
- Search, filters and sort run on the server. 25 per page with Previous and Next. A link to a page past the end opens the last page. The view is kept in the page address, so links and Back return to it. Phones get stacked rows.
- Map view (/?view=map): every complaint that matches the filters, nearest first, with the technician's live location and directions. The location stays on the device.
- Buttons: New complaint, Import CSV, Export. Export has the filtered rows only and never has complainant details. Supervisors can reassign several complaints at once.

4.2 New Complaint (/complaints/new)
- Two ways in: Manual entry, or Import from PDF / camera (see 4.3).
- Complainant name, phone, email and address are not collected. The form says so. The database still has those fields, and the app never fills them.
- Required: Complaint ID, Date complaint received (starts as today), Location (address and map pin), Location type, Complaint narrative. Assigned inspector starts as the person entering it. Date assigned is set to today.
- Complaint ID: typed by staff as on the form, for example 420151 or 9-112569. Letters, numbers and hyphens, up to 40. "Generate ID" fills HHVC-YYYYMMDD-XXXXXX for a complaint that arrives without one. An ID already in use is refused, in any letter case, archived complaints included.
- Optional: 311 Case #, Location ID, Cross street, Unit #, Block / Lot, ZIP, Complaint type (Rats, Mice, Other pest; starts blank), Method received (311, Phone, Email, Walk-in, Referral), and business details (facility name, website, ownership, contact name, phone and email).
- Location type: Residential, Business, Park, City Owned Property, Street / Sidewalk, Other.
- Typed dates: a two-digit year means the nearest such year (12/26/26 is 2026, 12/26/99 is 1999). Text that can't be read as a date stays in the box with "Enter a date like 12/26/2026.", and New complaint and Edit complaint don't save while it shows. The server refuses a complaint date that isn't a real day.
- Edit complaint starts Location type empty when the complaint has none, and asks for it before saving.
- Leaving New complaint, Edit complaint or Edit baiting request with unsaved changes asks before they are discarded.
- Dropping the map pin fills the nearest cross street, the parcel (block/lot) and the census tract from DataSF, unless staff typed them.
- A complaint links to a Location (see 4.6) by the Location ID printed on it, which the location keeps as its Legacy ID, or staff confirm a suggested one by block/lot or address. Status starts as Open.
- Planned, not built: checking that a 311 Case # is unique.

4.3 Import Complaint — PDF or Camera
- Upload up to 50 EH Complaint Form PDFs at once (20 MB each), or photograph a paper form.
- The file is redacted on the phone or computer first: the complainant's name, email, phone and address are blacked out before anything is uploaded or saved. Camera photos get a wider black band.
- Gemini reads the redacted file and fills in the fields for review. It is asked for complaint fields only, never the complainant. Photos and handwriting may need fixing by hand.
- The batch queue shows each file's state and how many were created or skipped. A Complaint ID already in the app is flagged and skipped.
- Staff review each file before saving. Only missing required fields block saving.
- Inspector: the name on the form is matched to a team member; if there is no match, the reviewer picks one.
- Dated notes on the form become separate complaint notes. The redacted file is attached as the source document.
- Leaving the queue, or reloading or closing the page, asks first if some files are not complaints yet.

4.4 Import Existing Complaints — CSV
- From "Import CSV" on Complaints.
- Technicians import their own complaints: every row is assigned to them. Supervisors can assign rows to any team member with an Inspector email column.
- Column headers are matched to complaint fields, and staff can change each match.
- Before importing, a summary shows rows ready, rows already in the app (skipped; a technician's row with an archived complaint's ID is skipped when the import runs) and rows with problems, with a download of the problem rows.
- A Notes column is split into dated notes wherever text starts with a date.
- Addresses are matched to map pins in batches, with progress, so large files finish. Intersections are detected. A row with no match still imports as "Needs Pin".
- Unlinked baiting requests with a matching Complaint ID are linked to the imported complaint.
- A complaint whose notes can't be saved is not kept, so the row can be imported again.
- Files over 10 MB, and spreadsheets too big for the page to open, are refused with a message.

4.5 Complaint Detail (/complaints/$id)
- Shows the address, Complaint ID, 311 Case #, Location ID, what was reported, the assigned inspector and dates, with Edit, Print form (a PDF in the EH Complaint Form layout, notes included) and Directions (Google Maps).
- A Needs attention strip at the top links to each problem: no receipt after 2 business days, report overdue, mosquitoes on a report not yet reviewed, reports to review, test send only, link needs resending.
- Status: Open, Inspected (shown as "Activity logged"), No Activity, Request Sent, Closed. Logging activity sets Inspected, and "No activity found" sets No Activity; neither changes a Closed complaint. Sending a baiting request does not change it: a complaint is finished when the technician finishes the inspection, separately from any request. Request Sent is kept for older records. Choosing Closed sets Date closed to today (editable); reopening clears it.
- Only the assigned inspector or a supervisor can change status, inspector and dates. Others see them read-only.
- Technician activity: the pins logged on the complaint, with Log activity (a fixed bar at the bottom on phones) and "No activity found", which sets the complaint to No Activity. One saved without signal leaves the status alone if something was seen, or a request was sent, after it.
- Baiting requests on the complaint, under the activity, each with its Pestec response card (see 4.11). Supervisors get "Check and send", which opens Review, on activity with rats or mice that is not on a request yet. When activity is logged and there is no request, this part says why: waiting for a supervisor to send it to Pestec, already on another baiting request, or no baiting request needed. The page asks for activity only when none is logged, on a request or saved on the phone.
- One Location card: the location the complaint belongs to, with Change location, and a small map of the complaint's pin and its activity.
- Notes: add a dated note; newest first, each with its date and type (Field Note, System, Pestec).
- Archive (supervisors only, with a confirmation). An archived complaint shows a banner, cannot be changed, and a supervisor can Restore it.

4.6 Log Activity (/log, or /complaints/$id/inspect from a complaint)
- One step: "Use my location" or a tap on the map drops a pin. The technician picks what they saw (Rats, Mosquitoes, Cockroaches, Other pest), and only the questions for those picks show and are saved.
- From a complaint, the page opens on the questions, with no map: one entry is filled in with the complaint's address, cross street, ZIP, type and map pin, and goes to the complaint's location without asking. "Add another entry here" starts a second one at the same address. An entry nobody has answered is not kept as unsent work. For a sewer manhole or tree well burrow, or mosquitoes in water in a catch basin or PG&E vault, it asks "Is it right at this address?" with no answer picked. Yes keeps the complaint's map point. No opens a map, and the pin must be moved with "Use my location" or the map before it can be sent; Yes puts it back. The technician is still asked for the location of a sewer manhole, or of a catch basin or PG&E vault with mosquitoes, and when the complaint has no location and none nearby has its address. A complaint marked Needs Pin gets the map, because it has no spot to fill in.
- Date seen: every pin has one, for every pest. It starts as the day the pin was dropped and can be made earlier, never later than today. A pin seen on an earlier day shows a "Backdated" pill on the form and in Review.
- Rats: at least one sign (Droppings, Rub Marks, Gnawing, Damaged Toters, Live Rodent, Burrows, Other), each with a level (Low, Moderate, High). Live Rodent and Burrows are counted (1, 2 to 4, 5 or more, saved as Low, Moderate, High). The activity level is the highest level in the list. Then what Pestec should treat: Sewer manhole, Tree well burrow, Nothing, or Not sure. Pestec does not bait catch basins, so that is not a choice. If there is something to treat, the pin also needs the corner or side of the street (or a description) and a photo or "Couldn't take a photo".
- Mosquitoes: a time beside the date seen. An earlier day or time saves the report as a Backdated report; otherwise it is a Field visit. If the phone is not at the pin, or the app cannot tell, the technician taps "Seen just now" or enters when. Then standing water and where, life stage (Egg raft, Larvae, Pupae, Adults), level, and any pesticide applied (product, amount, unit; several products allowed). Sending a mosquito report emails the Mosquito alerts list, every supervisor and the Technician emails list. If the email fails twice, the activity stays saved and the technician is told to tell a supervisor. Larvae or pupae in a catch basin also need the corner and a photo, and become a Treatment Failure (see 4.13).
- Cockroaches: where. Other pest: what it was.
- A form does not start with an answer nobody gave. What still starts filled in: Date seen (the day the pin was dropped), Date complaint received (today), the assigned inspector (you), FourStar briquets (1 for each catch basin corner), and on Pestec's form "Replaced on this visit?" (No) and the name from the last report sent from that phone. Pestec's "Date baited" and the day checked for "No activity found" start blank, with Today and Yesterday to tap.
- Location: every pin belongs to a Location. Existing ones within 500 feet are offered, nearest first, or a new one is made. The form fills in a clear match; otherwise the technician must choose before sending. Only when the list cannot load, such as with no signal, can a pin be sent without one; the server then matches it by the same rules, or it waits in Review under Needs a location. A sewer manhole, catch basin or PG&E vault is never filed under the complaint's property by itself, including one with standing water and mosquitoes.
- Locations: one Location ID per property (an apartment building is one) or spot on a street (a catch basin, manhole, tree well or stretch of sidewalk). Every location has one of four types: Private property, City-owned property, Street/Sidewalk or Tree well. A new location gets its type from its pin: a catch basin, sewer manhole or PG&E vault is Street/Sidewalk, a burrow on the street is a Tree well, and an address is Private property unless the pin or complaint says Park or City Owned Property. Staff can change the type with Edit location. The app makes it (L- and a number, such as L-1027). Nobody types it, and it never changes. The number printed on a complaint from the older system is kept as the location's Legacy ID, shown in gray beside the L- number, and a new complaint with the same number and address links to that location. A location made before this change keeps its printed number as its Location ID until it is moved by hand; the app treats it as a Legacy ID. An address printed in capitals is shown and saved in mixed case. Street/Sidewalk and Tree well locations link to nearby addresses, whose complaints show as related. A location's page shows a map of the area right below the address, with a note in its place when the location has no pin. Parts with nothing in them are named in one line at the end, not shown as empty boxes. Locations and each location's page (/locations, /locations/$id) list its complaints, visits with their activity, and baiting requests. The person who added a location, anyone who made a visit there, or a supervisor can correct its address, pin or nearby addresses; only supervisors merge or archive. An archived location can't be changed until a supervisor restores it. A complaint whose address no longer matches its location can be given a new one.
- Locations list (/locations): search by address or either number. Filter buttons with counts: All, Private property, City-owned property, Street/Sidewalk, Tree well, To review, Open complaints. On a phone they are behind a Filters button that says how many are on. Each row counts complaints, visits and requests. Locations named DEMO or TEST carry a Demo or Test tag.
- Several pins are sent together. They share a group key and time. The pins at one location on one day are saved as one Visit (the Inspections table), which can hold the number from the separate inspections system. The technician who made the visit, or a supervisor, can change that number.
- Pins with rats wait in Review. A pin without rats is saved with treatment point None: it does not wait in Review and cannot support a request. Logging a pin on a complaint changes its status to Inspected (shown as "Activity logged"), whether the pin has rats or another pest. A closed complaint stays Closed.
- Photos: up to 10 per pin, 10 MB each. The form reminds staff to avoid photos that show names, unit numbers or private information.
- Send: a line above the Send button says what is still missing. The button always works: with something missing, it jumps to the first answer to fix. A line by the button says when the answers are saved on the phone, or that they could not be.
- Removing a pin shows an Undo button for 10 seconds. Undo puts the pin back with its answers and unsent photos.
- Pins are locked while they send. One that fails to send opens again for changes.
- Saved without signal: the Log activity page changes to "Saved on this phone. It will be sent to DPH when you have signal. Nothing goes to Pestec until a supervisor sends it." with a button to log more, so nobody records the same visit twice.
- Offline: the Log activity page opens with no signal, or while the server is down, for 14 days after the last signed-in visit. Unsent pins are kept on the phone. With no signal they go to Pending Sync and are sent once when signal returns. A complaint note is kept on the phone before it is sent, so closing the app can't lose it, and with no signal it waits the same way. Other pages need a signal. If the server fails, an item is tried again by itself for about nine minutes, then shows "Didn’t sync" and needs a tap.
- Logging never emails Pestec. Activity itself is never sent: Pestec gets only what a supervisor puts on a baiting request.

4.7 Baiting Requests: Review and Request Baiting Here
The stand-alone 8-question survey form is gone. /baiting-requests/new now opens Review, and every request starts from logged activity. The survey's questions live on as fields of the request (see 5), and the old form is now only the Edit screen of an existing request.
- Review (/review, supervisors) says how much is waiting in the numbers on its tabs: ready to send, needs a location, treatment failures and repeat catch basins. There is no summary above the tabs. The numbers beside Review and PUR Log in the menu count demo and test records too.
- Review, tab "Ready to send": locations with rat activity not yet on a request. Tick up to 10 and choose "Check and send": untick pins, change what to treat, add a message or up to 3 photos. "Send to Pestec" makes one request and one email for each location. Requests sent together share a batch number (BATCH-year-sequence). If one email fails, the others still go, and sending again sends only the ones that failed. "Requests not sent yet" counts the requests waiting to send, and opens them in the Requests list.
- A location needs at least one point to treat. The app asks before sending again while the location's last request is open.
- Review, tab "Needs a location": pins saved without a location that the server could not match. A pin with a location of the same kind within 100 feet is listed first, with "File under" and its address to accept it in one tap.
- Request baiting here (/map/request, supervisors; opened from the map): ask Pestec to treat one logged source, a source placed on the map (sewer manhole or tree well burrow), or an area of 100, 150, 250 or 500 feet around a point. Logged sources within 300 feet are listed; Choose logged activity searches every one still waiting for a request, and starts open when none is near. Activity with no location links to Review instead. Opened from activity that can't be sent, the page says why. A request already at the source shows before Send: an open one needs a tick to send another, an unsent one has to be sent or deleted first. A test send does not count as either. Tick the activity within a quarter mile that backs it (300 feet and 90 days shown first; nothing is ticked in advance). A placed source or an area needs at least one.
- Supporting activity is saved in the Request Support table, never in the activity/request link, because that link means "sent to Pestec". Pestec gets only a count and the highest level. A supervisor can mark it as covered, which takes it off Review, or put it back. It comes back by itself if the request ends as Could not treat, is closed with nothing baited, or is deleted.
- The app warns about bait placed at the same spot in the last 30 days.
- Sending again after a lost connection never makes a second request or a second email.
- Sending needs at least one Pestec recipient in Settings. With none, nothing is sent and the app says so.
- On send: the request gets its Request Number, Status becomes Sent to Pestec (or stays Not sent if the email fails or is a test send), and a System note is added to the linked complaint. If the request was closed or edited, or its link revoked, while the email was sending, that is kept, and an edit or revoked link shows Needs resend. If the email went out but that can't be saved after three tries, the app says so, and the request shows Needs resend and can't be deleted until it is sent again. If the app can't save before the email goes, no email is sent.
- Planned, not built: a first-time prompt for the sender's work phone. The email shows the work phone saved in Settings, if there is one.

4.8 Map (San Francisco Activity Map, /map)
- Area history (/map/history, supervisors only, checked on the server): everything recorded within 500 ft (default), ¼ mile or ½ mile of a chosen point, newest first by year. Solid pins are from the last 90 days, hollow pins are older. Only records with a map pin; archived complaints are left out. Three counts sit above the map: rodent activity in the last 90 days and older, complaints open and closed, and the last day Pestec baited with open requests and baited visits. The map key filters the map and the list by kind (`show`), the list can be sorted newest first, oldest first or by location (`sort`), the points of one Pestec visit are one row, and Copy link copies the page address.
- Summary cards, in one row on a computer and under the map on a phone. Each names the dates it counts. Open complaints: all dates; only the technician filter changes it. Baiting requests: follows every filter and the date range, says how many are still waiting to be sent (as Needs action counts them: not a test-sent request that is already treated, and not a closed one), and is yellow while any are. Busy grid cells: cells in the two darkest colors for what is counted and the date range; choosing the card opens the Grid at the busiest one.
- Request baiting (supervisors) opens the request page with no spot chosen. It is a button inside the map frame on a computer, and under the map on a phone.
- Show as (in the page address as `view`): Grid (default), Neighborhoods, Pins.
  - Where it opens: on a computer, the citywide Grid. On a phone (a screen under 640 px wide), Pins around the phone's location at street level, about 3 blocks in every direction, with the usual Pins defaults (complaints, activity and baiting requests from the last 30 days; treatment visits off). The citywide Grid shows while the phone is found. If location is off, takes more than 8 seconds or is outside San Francisco, the map stays citywide with a one-line hint. A late location never moves a map the person has already moved or opened with Show pins here. A link to Grid or Neighborhoods stays citywide. **Near me** (phones only) tries again. The location stays on the device, and the last view is not remembered.
  - Grid: fixed six-sided cells 200 m from center to corner, about 3 blocks across. Color is the number of records in the cell, light for few and dark for many, in five classes with fixed breaks for each date range so a color keeps its meaning (30 days: 1, 2, 3, 4–5, 6+; 90 days: 1, 2, 3–4, 5–7, 8+; 6 months: 1, 2–3, 4–6, 7–11, 12+; 12 months: 1–2, 3–5, 6–10, 11–19, 20+; all time: 1–3, 4–7, 8–15, 16–29, 30+). The breaks come from a year of public 311 cases about rodents and insects, and should be checked against real records once there are a few months of those. A tap within 24 pixels of a cell picks it.
  - Neighborhoods: the city's 41 Analysis Neighborhoods (DataSF j2bu-swwd), colored by records per square mile in five equal-sized groups. A neighborhood with fewer than 5 records is gray and has no rate.
  - Pins: every record as a pin. Layer buttons, "Needs action" and "Only repeat catch basins" apply to this view only.
  - Needs action (`action`): only work still to do, whatever the date range, and the page says so. It shows open complaints; activity with no baiting request or treatment failure notice yet, when one is needed; and baiting requests to send, to send again, overdue, not confirmed, not finished or that Pestec could not treat. Activity already on a request is left to that request. The summary cards do not change.
  - Count (Grid and Neighborhoods; `count`): Activity (default; activity of every pest, or only the picked Pest, and never "no activity" visits), Complaints, or Baiting requests.
  - Date range: Grid and Neighborhoods open with the last 90 days, Pins with the last 30. A range someone picks stays when they change the view, and Show pins here keeps the dates the area counted.
  - Compare with the period before (`compare`): colors each area by change against the same number of days just before, blue for fewer, gray for about the same (within 15%), orange for more. Areas with fewer than 5 records in both periods together count as about the same. Off for All time, and off when the earlier period reaches past the newest 2,000 loaded records.
  - Picking an area shows its count, the period before or its rate, Low / Moderate / High bars (the picked pest's own level, or the worse one for all pests), 12 weekly bars, Show pins here, and for a grid cell Area history and (supervisors) Request baiting here.
  - A table under the map lists the same areas, top 10 first, for keyboards and screen readers. A bar in the map's color sits beside the count (Grid) or the rate (Neighborhoods).
  - The map key says that counts are records staff logged, so they also show where staff looked.
- Filters: Layers (complaints, activity, baiting requests, treatment visits; Pins view), Pest (Mosquitoes, Rats or Cockroaches; an older link that filtered by one rat sign opens with Rats picked), Activity level (Low / Moderate / High; with Rats it is the rat level, with Mosquitoes the mosquito level, and cockroaches have no level, so the filter is off for them), Requested by / Technician, Date range. The Pest filter works in every view. Rats keeps a complaint about rats or mice even when nobody has visited yet, and any complaint with rat activity or a baiting request. The other pests, and any level, keep only complaints with matching activity (or a baiting request, for a level). The date of the linked activity does not matter. Baiting requests are only for rats and mice, so the page says why none show under another pest.
- Pins:
  - Each layer has its own pin shape, with a map key. Pest icons sit beside their reports. Mosquito pins show their notice status.
  - Pins are grouped when zoomed out, so many records stay fast and readable.
  - Tapping reports a few feet apart lists each one, with a link to its page.
  - Show all pins and Near me are on the map. Show all pins moves the map so every pin that matches the filters is in view. Google's full screen button is turned off, because full screen hid pin details and those two buttons. A phone outside San Francisco keeps the citywide map, and the page says why.
  - Complainant details never appear on the map.

4.9 Baiting Requests List & Request Page (/baiting-requests, /baiting-requests/$id)
- List: search by location, ZIP, Complaint ID or request number; All / Mine (requests you sent, or with activity you logged, supporting activity included); filters for Delivery status (with Waiting to send, which leaves out closed requests and test-sent ones that are treated, and Test send while any request has only been test sent), Pestec status (with Not sent), Activity sign, Activity level, Requested by and Date observed; 25 per page; Export CSV (filtered rows only).
- Each row shows: location; request number, cross street and ZIP; the status line; then level, signs seen, complaint number, date observed and who requested it.
- Each request in the list has one status line: one plain status, then a pill only where someone has to act. The list does not repeat Sent to Pestec beside it. A request that has not gone to Pestec shows Not sent, on the page and in the CSV. A test send shows Not sent and a Test send pill. A sent request shows Awaiting Pestec, then Queued with Pestec once Pestec confirms receipt, then what Pestec reported. A late request shows Awaiting Pestec with an Overdue or Not confirmed pill. A request to send again shows Update pending in place of Awaiting Pestec, with a pill that says why: "No link: resend" (Pestec's link was revoked) "Edited: resend" (edited since it was sent) or "May be sent: resend" (the app couldn't save whether the first email went out; Update pending then replaces Not sent). These are words on the screen only: the stored Status and Pestec Status do not change, and the CSV keeps its Status, Pestec status and Needs resend columns.
- The list is rows at every width, with no table. From 768 px a row is compact: location at the left, pills at the right, the status at the end of the line under the location, then the level, signs, complaint number, date and technician. On a phone, a row with a pill gives the status its own line with the pills below it, and a row with no pill keeps the status on the request number line. The location and the complaint number are blue, underlined links: the location (and the rest of the row) opens the request, the complaint number opens the complaint. A row shows two pills at most: a Test send pill first, then the most pressing in the shared order (send again, could not treat, overdue, then the yellow ones, with Mosquito larvae last). A status that doesn't fit shows as plain words beside the status. A Sort by list above the rows gives ten orders: date observed, status, activity level, location and requested by, each both ways. Status sorts in the order a request moves.
- Request page: at the top, the same status words and tones as the request's row in the list, then one Pestec card with the Send button or the dates and reports (see 4.11), the activity and supporting activity (with Mark as covered and Put back in Review), the request details, linked complaint, Location ID, photos and the map pin. On a wide screen the Pestec card and the map are on the right. A problem is said at the top, in a pill and, when the request has to be sent again, a banner with the Resend button. The Pestec card does not repeat it: only the date tile says Not confirmed (yellow) or Overdue with the date it was due (red).
- Edit (the person who filed it, or a supervisor). Editing a sent request marks it "Edited since last sent" until a supervisor resends it. A closed request is never resent. The edit screen warns about another request within 500 feet, or for the same Complaint ID or intersection, in the last 30 days. Where exactly, or the size of an area, can be edited too, with a reminder to check it when the location changes. A request edited to another address, or more than 500 feet from its location, moves to the location there, or a new one.
- Delete request (the person who filed it, or a supervisor; with a confirmation; not once Pestec has the request).
- Request again (supervisors): once Pestec has reported on every place and at least one was not baited, or the request is Could not treat or Closed. It makes a new request, with its own number, for the locations the supervisor ticks, and links the two. Locations the app is sure were not baited start ticked; the rest say "Pestec's report doesn't clearly match this place." A place Pestec said they didn't bait stays counted until they report it baited at the same address; if a later visit baited an address nobody asked for, the supervisor decides. Locations left unticked are named, with a warning that the app won't remind the supervisor about them. The supervisor must choose what's different this time: The problem was fixed, Pestec should bring different equipment, Try again, nothing has changed, or Other with a description. The message to Pestec starts with Pestec's own words from last time. When the new request is really sent, a Could not treat request closes with "Asked again on [Request Number]." A Treated one stays Treated. Each request can be asked again once.
- No more treatment needed (supervisors, with a reason): settles the locations not baited on a Treated request, which stays Treated. Pestec does not see the reason.
- Close request (supervisors, with a reason): for a request Pestec has not finished. Closed is final, and later Pestec reports are saved but do not reopen it.

4.10 Baiting Request Email & Settings Screen
- Request email, one for each location:
  - To: the Pestec recipients saved in Settings. Each must be at @pestecipm.com, or be a test address (@sfdph.org or @inbox.mailtrap.io). While a test address is saved, requests go only to test addresses and count as a test send.
  - The supervisor who sends it and the Technician emails list get a separate staff notice, without Pestec's buttons. When Pestec taps Confirm receipt, they get one more, once per request. A test send tells only the supervisor.
  - Cc: any "Always copied" rows in the Email Recipients table. Settings has no screen for the Always copied list. A test sent to a test address leaves them out.
  - Reply-To: the "Pestec replies" address in Settings. If none is saved, a fallback address set in the code is used. Zite allows one Reply-To, so the sender is copied instead.
  - Subject: "Baiting request - [place]", or "Updated baiting request - [place]" when it is sent again after an edit. A second request for the same location is "Repeat baiting request - [place]", or "Updated repeat baiting request - [place]" after an edit.
  - Body, in this order: the place; "Treat [what] by [date]", 30 days out; two buttons in the middle, "Confirm receipt" first and "Report treatment results" under it, on one signed link to the Pestec form (see 4.11); on a second request, what's different this time; "Where to treat", with a numbered card for each location (corner, pests and signs, severity, time seen, map link); separate lists for activity with nothing to treat and activity sent before (on a repeat request, every place is to be treated again); the location with its map picture, GPS and "Open in Google Maps"; what we found; and the request details (Request Number such as SBR-2026-00123, with the year in San Francisco time, the sending supervisor's name, email and work phone, Location ID, nearby addresses and photo count).
  - Up to 3 photos are attached, and shown as small pictures in the email when a mail app can draw them.
  - Every email to Pestec, treatment failure notices included, ends with the office phone, address and website (`office-contact.ts`). Staff emails don't.
  - A source placed on the map is a row in "Where to treat". An area request has its instruction instead of a list. A row shows an address only when it isn't the request's own.
  - An updated request adds an amber strip that says it replaces the earlier email.
  - Both buttons are left out until the ZITE_PESTEC_LINK_SECRET workspace secret is set.
  - Privacy rule: NEVER include complainant name, phone, email or address, the Complaint ID, complaint details, complaint notes, staff notes, technician names or source documents in any email to Pestec. Supporting activity is sent only as a count and the highest level.
- Settings (/settings). Everyone can see it; only supervisors can change anything except their own profile:
  - My profile: name, email, work phone.
  - Who gets which email: one card with a row for each of the four lists below. The email box shows only after Add or Change is tapped (also in Supervisors).
  - Pestec recipients.
  - Pestec replies: the one @sfdph.org address that gets Pestec's replies and a copy of every treatment report.
  - Mosquito alerts: @sfdph.org addresses told when staff or Pestec report mosquitoes. Pestec rates mosquitoes only as Low, Moderate or High: no dip counts or species.
  - Technician emails: @sfdph.org addresses told when a request goes to Pestec, when Pestec confirms receipt, when Pestec reports treatment, and when staff or Pestec find mosquitoes.
  - Pestec map link: create, copy, replace or turn off the one shared link to Pestec's map. Replacing it or turning it off stops the old link at once.
  - Bait products: what Pestec picks from on its form. "Other" with free text always stays.
  - Supervisors.
  - A banner at the top while email test mode is on (see 4.14).
  - Links at the top jump to each section.
  - Removing an address or a supervisor, and replacing the Pestec replies address, ask first.

4.11 Pestec Treatment Report (external app, no sign-in)
- A separate Zite app with external access, in the same workspace. The staff app stays invite-only.
- Request link: `<form app>/respond/<request id>?v=<link version>&exp=<expiry>&sig=<HMAC-SHA256 signature>`, signed with the ZITE_PESTEC_LINK_SECRET workspace secret. It works for one request only, expires 120 days after the first send (a resend with 15 days or less left adds 120 more), and stops when staff press "Revoke link" (which raises the request's Pestec Link Version). Resends keep the same link. Changing the secret stops every link.
- Form (phone-first): a read-only header (Request Number, location, map link, date observed, activity, and the 30-day due date until the first report); visit fields (Visit type: Initial baiting, Pulse baiting, Inspection only, Other; Date baited, stored as Date Responded, which cannot be before the day DPH made the request; Pestec technician name; notes; photos); and one card per sewer manhole or tree well burrow, started from the points DPH asked to have treated.
- Each card: structure type, location, optional node ID, PUC ID and GPS, baited or not, bait product, bait placed with unit, how much of the last visit's bait was eaten and consumed (not asked on an Initial baiting visit), evidence of activity, obstruction and its type, missing wire or PVC and whether it was replaced, and a mosquito check (standing water, mosquitoes seen, level), photos and notes. Burrows skip the sewer-only questions, and their cards leave out the answers about a bait station or a lid. The bait consumed can be more than the bait placed, because it is what was eaten since the last visit. Evidence of activity and missing hardware are optional. Evidence of activity uses the words on Pestec's log sheet, and three of them carry on down the card: No wire marks the wire missing, Inaccessible marks the location obstructed, and Mosquitoes asks which kind. Inaccessible and Not found can't go with Baited. The form requires "Mosquitoes seen?" once that question shows.
- "Was it baited?" and "Was it obstructed?" start unanswered and must be answered. A location marked Not baited needs a reason: No activity found, Couldn't get to it (which also marks it obstructed), Already treated, or Another reason with an explanation. A tree well burrow has two more: Doesn't connect to the sewer (Pestec baits a burrow only when it does) and Burrow not found. It is saved at the start of the location's notes. A request where no location was baited is still Could not treat, whatever the reason. Send lists every answer that needs a fix the first time. After sending, Copy summary copies the report as text. For an area request, the page says how far to search and starts with one blank card.
- Up to 10 photos per visit and 25 cards. Unsent answers are kept on the phone until the link stops working, and a line by the Send button says so. Older ones, and the technician’s name the phone remembers, are removed the next time a form opens. Send waits until every photo is uploaded or removed.
- A card shows "Done" once it has every answer it needs, and a line by the Send button counts the locations done. A Send that needs fixes jumps to the first one. Removing a card shows an Undo button for 10 seconds.
- Opening the form from either email button records Email First Opened At, the first time only, and only after the page loads in a browser, so mail-scanner previews do not count. "Confirm receipt" also records Acknowledged At and shows "Thanks, DPH knows you have [Request Number]". A sent report sets both if they are empty.
- On send: saves a Pestec Treatment Visit and its Pestec Treatment Locations, updates the request's Pestec Status and dates, adds a "Pestec" note to each linked complaint that isn't archived, emails a summary to the Pestec replies address (the supervisor who sent the request and the technicians whose activity is new on it and the Technician emails list are copied, once each), and, when larvae or adults are reported, emails the Mosquito alerts list, that supervisor and the Technician emails list (location, level, map link, photos; never complaint details). Sending the same report twice never saves or emails twice. If the app has no record of the summary or the mosquito alert going out 10 minutes later, the request page says so until the report is marked Reviewed.
- Edit visit: Pestec can correct a sent report through the same link. A corrected report that was Reviewed goes back to New, and staff get an "Updated" email.
- A request is Treated once every requested point is reported and at least one was baited. Points at the same address are told apart by their exact spot, across all of the visits. Until then it stays open as Responded. Could not treat also stays open until a supervisor closes it.
- Shared map (/map on the Pestec app): one link for all of Pestec, with no expiry, managed in Settings. Read-only. Round pins are treatment failures from the last 12 months; square pins are the baiting requests sent to Pestec. The map link cannot open a request, and a request link cannot open the map.
- What Pestec can see: the request number, Location ID, linked nearby addresses, location, ZIP, GPS, date observed, activity and level, the source or area to treat, and each logged pin's date, time, activity, level, treatment point, exact spot, GPS and address. Never complaints, complainants, staff names, staff notes, close reasons or supporting activity.
- Staff app, Pestec response card on each request: Sent, Opened, Confirmed and Reported dates; Pestec's visits, newest first, one row per location; New / Reviewed / Needs follow-up; Mark reviewed; Needs follow-up (asks for a note that only DPH staff see); Revoke link; Close request (supervisors).
- Not Confirmed: no receipt 2 business days after sending. Overdue: no report 30 days after sending. A closed request is never overdue.
- Test send: a send in email test mode or to a test address records Demo Sent At and shows "Test send". The request stays Not sent, no 30-day clock starts, and it can be sent to Pestec for real later. Once Pestec emails are no longer tests, the link in a test email stops working and a request that was only test sent stops covering activity. The first real send gets a new link version and a full 120 days.
- Supervisors can upload Pestec's invoice (PDF) on the Pestec results page. It is read on the device and not kept. Each order becomes one visit, saved once by its order number. The supervisor checks the rows, picks the baiting request or Routine service, and picks the visit type. An order can't be saved until its rows match the total on the log sheet, or the supervisor says they checked every row. The supervisor also confirms how many rows the sheet has. A request made after the work can't be chosen. Routine service has no request, changes no complaint and sends no mosquito alert.
  - Bait is saved the way the invoice gives it: the count in Each (its "Finished Qty") and the ounces (its "Undiluted Qty"). The invoice gives ounces for a whole order, so each manhole gets its share by count. If the ounces can't be read, only the count is saved, and the page says so.
  - Every word in the sheet's Evidence of activity column is saved as a choice in the same field. No wire, Inaccessible and Moldy bait also fill in the missing wire, the obstruction and the bait eaten. Mosquitoes and cockroaches are also recorded as sightings, with no kind or amount. The ounces are left blank when the rows don't add up to the printed count.
  - Each and Blocks are the same pieces of bait when a report is linked to its product in Pesticide Products.
- Supervisors can import Pestec treatment data from a CSV file on the Pestec results page. An import that stopped part way is finished by importing the same file again. A row with Treated left blank is counted as baited only when the row shows bait was placed or lists other bait details on a baiting visit; as not baited when the location was obstructed or the visit was an inspection, with no bait details; otherwise it is a problem row. One visit can have up to 200 locations. The request's visit dates come from the file, not from the day of the import.
  - Rows are matched by what they say. A file with only the fixed rows adds just those to the visit. A place already saved for the visit with other answers is listed as a problem, not overwritten.
  - It reads evidence of activity, obstruction notes, missing hardware and hardware replaced, with the same choices as Pestec's form.
  - Mosquitoes seen in the last 30 days are emailed to the Mosquito alerts list, one email per visit. Older sightings are saved without an email.
- Not built: Pestec sign-in by emailed code (see 6).

4.12 PUR Log and Pesticide Records (/mosquito-reports)
- If a report's mosquito alert email never went out, its card or table row says "Staff may not have been emailed about these mosquitoes". Whoever logged it, or a supervisor, can tap "Send mosquito alert". It can't go out twice.
- PUR Log: every mosquito report from logged activity, newest first. Reports with nothing applied stay off the list until "Include reports with nothing applied" (/mosquito-reports?untreated=show) is on, except one whose alert email never went out. A link to one report always opens it. Search by location, Complaint ID, water source, product, EPA registration number and note, and filter by technician and by when the pesticide was applied. A line above the list says how many reports are entered in PUR. Activity on archived complaints is left out, unless it has pesticide. Any staff member sees that, because it still has to go into PUR. The card never shows the Complaint ID, and only a supervisor or whoever logged the activity can find it by an archived one.
- Staff use it to enter pesticide in the state's Pesticide Use Report (PUR), then tap "Mark as added to PUR". A report in PUR can't change (see below), so PUR never needs updating.
- A product with no EPA registration number can't be marked or copied for PUR, and a copy of several reports says how many it left out. Its report says Missing EPA Reg. No., with "Add EPA Reg. No." for a supervisor. A report whose other products are ready keeps its own status, and those can still be marked. While only some of a report's products are in PUR, each one says "Already in PUR" or "Still to add to PUR". Reports waiting only for the number are left out of the to do count and the bar, which gives their number separately, and "Missing EPA Reg. No." (/mosquito-reports?pur=missing-epa) lists them.
- A report with nothing applied, or whose pesticide was all entered by mistake, says "No PUR action needed". A report from the older form, which has no pesticide record, shows its product and asks staff to check that it is in PUR.
- Each report with pesticide has a PUR status beside its location: Not in PUR yet (a pill with a yellow dot), Missing EPA Reg. No. (a pill with a red dot) or Added to PUR (a line with a check mark, who marked it and when, and Undo). On a phone the status is on its own line under the location. Cards are at most 840 px wide.
- A card with pesticide shows only what staff type into PUR: the location; a line with the site, exact spot, cross street and ZIP, such as "Catch basin · NE corner · Near Steiner Street · 94115"; a line with "Applied" and the time, and who logged it; then one tile per product with its amount and "EPA Reg. No.", and a Copy button beside the number. The tiles sit side by side from 768 px and stack on a phone. When products were applied at different times, each tile shows its own time. The activity level, what was seen, the "Seen" time, the technician's note, the report's corrections, the PUR marks, any product entered by mistake, and the Google Maps and directions links fold into one "More details" drawer at the bottom. "Target: Mosquitoes" is the same on every report, so it is only in the copied text. The link beside a mark there reads "Undo PUR mark": it takes back the mark only and changes nothing in the report. A card with no pesticide keeps the level, what was seen and the "Seen" time in view.
- A field visit is the usual kind, so only a backdated report says so: with the Backdated pill when the PUR status is text, and with the word "Backdated" after the time when the PUR status is a pill. Under More details, a pesticide entered by mistake is struck through with "Entered by mistake" in bold.
- A pencil in the top right corner of the card edits the report, and, for a supervisor, a pencil in the top right corner of each product tile edits that product until it is in PUR. "Edit report" or "Edit product" pops up when the pointer or the keyboard focus is on one, and the pencil gets a gray fill under the pointer.
- The main button is last on the card: full width on a phone, at the bottom right from 768 px.
- From 1024 px the reports are a table, and "Cards" switches back. Pick reports to use "Copy selected for PUR", which gives spreadsheet rows with a last column saying whether each is already in PUR, or "Mark selected as entered", up to 100 products at a time. One Undo takes back what that save marked. If a save stops partway, a message says so.
- "Monthly summary" (/mosquito-reports?view=monthly) totals each product for a month in the unit staff recorded, to copy or download as CSV. It counts San Francisco records only: by ZIP code or map pin, or when a record has neither. Records marked "Entered by mistake" and locations that start with TEST or DEMO are left out.
- Each product applied is its own Pesticide Application record. It is never deleted, and a correction keeps the earlier value, the reason, who and when.
- Once a pesticide is logged, the technician can't change it. A supervisor can, until the report is marked as added to PUR. After that nobody can, unless someone undoes the PUR mark first. The form then says to change it on the state's site too, if it is still there. The server checks this on every save. Log activity says so under the product and amount. The rest of a mosquito report can still be edited by whoever logged it or a supervisor.
- Correcting a pesticide record starts with "What was wrong?": Wrong amount, Wrong product details, Wrong date or time, Duplicate entry, Nothing was applied, or Other. Nothing is picked in advance, except Wrong product details from "Add EPA Reg. No.", and a note is needed only for Other. Wrong date or time changes only when it was applied, never to a time in the future. Duplicate entry and Nothing was applied take the application out of what is reported: it stays on the page, crossed out, with an "Entered by mistake" badge. Corrections made before this list keep the reason people typed.

4.13 Treatment Failures and Repeat Catch Basins (Review tabs, supervisors)
- A Treatment Failure is mosquito larvae or pupae in a public catch basin. An egg raft or adults alone are a mosquito report, not a failure.
- Tab "Treatment failures": rows filtered by To send, Sent and Settled, 25 at a time with Show more. A supervisor sends Pestec a Treatment Failure Notice (number TF-date-code), one at a time or up to 25 ticked together after a confirmation. In a bulk send, one failure never stops the rest.
- The notice is a friendly FYI email. It gives Pestec the place, corner, map pin, date, life stage, level, photos and any pesticide applied. It never has names, staff notes or complaint details. It does not ask Pestec to treat again and has no due date. It stays on the list until a supervisor settles it as Resolved or Not a failure.
- Tab "Repeat catch basins": a catch basin with treatment failures on 2 or more days in 12 months. It is the same catch basin when the corner matches and the pins are within about 100 feet. When a corner or pin is missing, or the corner isn't clear, it is only a "Possible repeat" for a person to check, and Pestec is not told it is a repeat. The list can be downloaded as a spreadsheet.

4.14 Pestec Results and Emails
- Pestec results (/pestec): pick 30 days, 90 days (default), 6 months or 12 months. Three key numbers compare with the period before: Answered within 30 days, Locations reported and Heavy bait take (over half the bait eaten). Not finished also lists treated requests with locations not baited, as "Treated, 1 location not baited", until Pestec is asked again or a supervisor settles them. Work lists are tabs, each with its count: Awaiting Pestec (with a second, red count when requests are overdue or not confirmed), Not finished, To review, Sewer problems, Mosquitoes, Bait used. On wider screens, date and number columns in the lists sort from their headers. The lists are cards below 1024px (1280px for To review) and tables above that. On phones each list starts with 5 cards. Two charts, Days to respond (by week) and Bait eaten (by week, or by month for 6 and 12 months), each have a "Show as table" option and say why they are empty. A report dated before the request was first sent doesn't count toward the 30 days. A test send never starts the 30-day clock, so it is never timed, and the page says how many reports are on test sends or unsent requests, under Locations reported, Heavy bait take and Bait eaten, which count them. Look up a manhole, at the top, takes a node ID and shows its past baiting from the city's open data: the corner or block, when it was last baited, and each visit's bait placed and eaten. The same list is under Past baiting on each manhole with a node ID in a Pestec report. Nothing from it is saved.
- Email samples (/email-samples): a sample of every email the two apps send, with made-up details, built by the same code as the real emails. Nothing is sent.
- Email test mode: while the workspace secrets ZITE_MAILTRAP_API_KEY and ZITE_MAILTRAP_SANDBOX_ID are both set, every email from both apps goes only to the Pestec replies address in Settings, marked "[Test]", with a note saying who would have received it. If no address is saved, a Mailtrap test inbox catches it. To go live, delete the ZITE_MAILTRAP_API_KEY secret in Zite.

====================================================================
5. DATABASE SCHEMA
====================================================================
16 tables. Field names, types and choices below were read from zite.schema.json on 2026-12-24 and match the staging database. A note in [brackets] says how the app uses a field. "Link from" is the other side of a link made on another table.

On 2026-12-26 a change made in the Zite editor added 15 more tables to the database: Summary, and 14 whose names start with "Archive" (Staff Profiles, Email Recipients, Locations, Complaints, Complaint Contacts, Complaint Notes, Inspections, Activity Areas, Baiting Requests, Pestec Options, Pestec Treatment Visits, Pestec Treatment Locations, Pesticide Applications, Treatment Failures). No screen or code reads or writes them, so they are not listed below. The 16 tables below are the ones the apps use.

Table 1: Complaints (42 fields)
- Complaint ID (Text) [Required, unique in any letter case, archived complaints included]
- 311 Case Number (Text) [optional; the app does not check that it is unique]
- Location ID (Text)
- Date Received (Date) [Required]
- Location Type (Single select: Residential, Business, Park, Street / Sidewalk, Other, City Owned Property) [Required]
- Address (Text) [Required]
- Cross Street (Text)
- Unit Number (Text)
- Block Lot (Text)
- ZIP Code (Text)
- Latitude (Number)
- Longitude (Number)
- Complaint Type (Single select: Animals and Pests / Rats, Animals and Pests / Mice, Animals and Pests / Other)
- Method Received (Single select: 311, Phone, Email, Walk-in, Referral)
- Facility Name (Text)
- Facility Ownership (Text)
- Facility Contact Name (Text)
- Facility Contact Phone (Phone)
- Facility Contact Email (Email)
- Assigned Program (Single select: Healthy Housing and Vector Control)
- Assigned Inspector (User) [Required; starts as the person entering it]
- Date Assigned (Date)
- Anonymous (Checkbox) [not used: the app does not collect complainant details]
- Complainant Name (Text) [not used]
- Complainant Email (Email) [not used]
- Complainant Phone (Phone) [not used]
- Complainant Address (Text) [not used]
- Complaint Details (Long text) [Required]
- Status (Single select: Open, Inspected, No Activity, Request Sent, Closed) ["Inspected" is shown as "Activity logged"; "Request Sent" is kept for older records]
- Date Closed (Date)
- Geocode Status (Single select: Mapped, Needs Pin)
- Archived (Checkbox)
- Archived At (Date and time)
- Archived By (User)
- Source Documents (Attachments) [the redacted PDF or photos]
- Created At (Created time)
- Complaint Notes (Link from Complaint Notes)
- Activity Areas (Link from Activity Areas)
- Sewer Baiting Requests (Link from Sewer Baiting Requests)
- Census Tract (Text) [filled from the map pin]
- Facility Website (URL)
- Location Record (Link to Locations) [the Location this complaint belongs to]

Table 2: Complaint Notes (7 fields)
- Note Date (Date)
- Note (Long text)
- Complaint (Link to Complaints)
- Author (User)
- Note Type (Single select: Field Note, System, Pestec)
- Submission Key (Text)
- Created At (Created time)

Table 3: Activity Areas (53 fields) [one row per pin: pests, or signs of pests, at one point on one date]
- Location (Text)
- Cross Street (Text)
- Complaint (Link to Complaints) [empty when activity is logged without a complaint]
- Location Type (Single select: Residential, Business, Park, Street / Sidewalk, Other)
- Latitude (Number)
- Longitude (Number)
- ZIP Code (Text)
- Details (Long text)
- Signs Observed (Multiple select: Droppings, Rub Marks, Gnawing, Damaged Toters, Live Rodent, Burrows, Other)
- Activity Level (Single select: Low, Moderate, High)
- Photos (Attachments)
- Added By (User)
- Submission Key (Text)
- Created At (Created time)
- Sewer Baiting Requests (Link from Sewer Baiting Requests) [this link means "sent to Pestec"]
- Date Observed (Date) [the day the technician saw it]
- Sign Levels (Long text) [JSON such as {"Droppings":"High"}; empty on older records]
- Group Key (Text) [shared by pins sent together]
- Logged At (Date and time)
- Pests Observed (Multiple select: Rats, Mice, Cockroaches, Other pest, Mosquitoes)
- Other Activity (Text) [catch basin flags]
- Food and Garbage Sources (Long text)
- Harborage Sites Observed (Long text)
- Tree Wells With Activity (Number)
- Catch Basins With Activity (Number)
- No Activity Observed (Checkbox)
- Treatment Point (Single select: Burrow, Catch basin, Sewer manhole, None) [Burrow is shown as Tree well burrow, None as Nothing; Catch basin is only on older records, and has to be changed in Review before a request can be sent]
- Inspection (Link to Inspections) [the visit this pin belongs to]
- Request Support (Link from Request Support)
- Exact Spot (Text) [where the crew should look; Pestec sees it]
- Photo Skipped (Checkbox) [the technician could not take one]
- Standing Water Source (Text)
- Mosquito Life Stage (Multiple select: Larvae, Pupae, Adults, Egg raft)
- Mosquito Level (Single select: Low, Moderate, High)
- Pesticide Product (Text) [no longer written; read only for activity logged with the older form. See Pesticide Applications]
- Pesticide Amount (Number) [no longer written]
- Pesticide Unit (Single select: oz, fl oz, lb, g, mL, Tablets, Briquets) [no longer written]
- Cockroach Location (Text)
- Mosquito Report Type (Single select: Field visit, Backdated report)
- Mosquito Observed At (Date and time)
- Mosquito Standing Water (Single select: Yes, No, Not checked)
- Pesticide Applications (Link from Pesticide Applications)
- Treatment Failures (Link from Treatment Failures)
- Mosquito Corrections (Long text) [JSON history of corrections to a mosquito report]
- Mosquito Alert Sent At (Date and time) [when staff were emailed; empty on activity logged before December 25, 2026]
- Activity Edits (Long text) [JSON history of edits to logged activity: was, now, by, at]

Table 4: Sewer Baiting Requests (48 fields)
- Location of Sewer (Text)
- Date Activity Observed (Date)
- Complaint (Link to Complaints)
- Complaint ID Entered (Text) [typed text from older requests]
- Activity Area (Link to Activity Areas) [the activity sent to Pestec on this request]
- Observed Rodent Activity (Multiple select: Droppings, Rub Marks, Gnawing, Damaged Toters, Live Rodent, Burrows, Other)
- Other Activity (Text)
- Tree Wells With Activity (Number)
- Catch Basins With Activity (Number)
- Activity Level (Single select: Low, Moderate, High)
- Food and Garbage Sources (Long text)
- Harborage Sites Observed (Long text)
- Additional Information (Long text)
- Photos or Maps (Attachments)
- ZIP Code (Text)
- Latitude (Number)
- Longitude (Number)
- Requested By (User)
- Status (Single select: Not sent, Sent to Pestec) [delivery status]
- Sent To Pestec At (Date and time)
- Last Edited At (Date and time)
- Needs Resend (Checkbox)
- Resend Count (Number)
- Submission Key (Text)
- Created At (Created time)
- Pests Observed (Multiple select: Rats, Mice, Cockroaches, Other pest)
- Cross Street (Text)
- Pestec Treatment Visits (Link from Pestec Treatment Visits)
- Pestec Treatment Locations (Link from Pestec Treatment Locations)
- Request Number (Text) [SBR-year-sequence, set on first save or send]
- Pestec Status (Single select: Awaiting Pestec, Responded, Treated, Could not treat, Closed)
- First Pestec Response At (Date and time)
- Last Pestec Visit At (Date and time)
- Pestec Link Version (Number) [starts at 1; Revoke link adds 1]
- Pestec Link Expires At (Date and time)
- Email First Opened At (Date and time) [first time Pestec opens either email button]
- Acknowledged At (Date and time) [Confirm receipt, or the first report]
- Demo Sent At (Date and time) [a test send; the request stays Not sent]
- Sign Levels (Long text) [same format as Activity Areas]
- Location Record (Link to Locations)
- Request Batch (Link to Request Batches) [requests sent together from Review]
- Close Reason (Long text) [why a supervisor closed the request; required to close. On a Treated request, why the locations not baited need no more treatment]
- Previous Request ID (Text) [on a repeat request, the record id of the request before it]
- What's Different (Long text) [on a repeat request, what is different this time; Pestec sees it]
- Request Support (Link from Request Support)
- Source Type (Single select: Catch basin, Sewer manhole, Burrow, Area) [set only when the source was placed on the map; Catch basin is only on older requests]
- Area Feet (Number) [how far to search, for an Area request]
- Exact Spot (Text)

Table 5: Supervisors (3 fields)
- Email (Email)
- Name (Text)
- User (User) [added in the database on 2026-12-26; no screen or code uses it yet]

Table 6: Email Recipients (4 fields)
- Email (Email)
- Name (Text)
- User (User) [added in the database on 2026-12-26; no screen or code uses it yet]
- Recipient Type (Single select: Pestec, Always copied, Mosquito alerts, Pestec replies, Daily summary, Technician emails) [Settings has no screen for "Always copied". "Daily summary" is no longer used]

Table 7: Technician Profiles (2 fields)
- Work Phone (Phone)
- Technician (User)

Table 8: Pestec Options (4 fields) [bait products, and the shared map link]
- Label (Text)
- List (Single select: Bait product) [the row labelled "Pestec map link" has no List; its Sort Order is the link version]
- Active (Checkbox)
- Sort Order (Number)

Table 9: Pestec Treatment Visits (20 fields) [one row per Pestec trip]
- Visit Label (Text)
- Baiting Request (Link to Sewer Baiting Requests)
- Visit Type (Single select: Initial baiting, Pulse baiting, Inspection only, Other)
- Date Responded (Date) [the day the sewer was baited]
- Pestec Technician (Text)
- Overall Notes (Long text)
- Photos (Attachments)
- Source (Single select: Link form, CSV import, Staff entry, Webhook)
- Review Status (Single select: New, Reviewed, Needs follow-up)
- Reviewed By (User)
- Reviewed At (Date and time)
- Form Version (Number)
- Extra Data (Long text) [JSON]
- Submission Key (Text)
- Submitted At (Date and time)
- Last Edited At (Date and time)
- Mosquito Alert Sent At (Date and time)
- Summary Emailed At (Date and time)
- Pestec Treatment Locations (Link from Pestec Treatment Locations)
- Review Note (Long text) [DPH staff only]

Table 10: Pestec Treatment Locations (28 fields) [one row per sewer manhole or tree well burrow per visit]
- Location (Text)
- Visit (Link to Pestec Treatment Visits)
- Baiting Request (Link to Sewer Baiting Requests)
- Structure Type (Single select: Sewer manhole, Catch basin, Other, Burrow) [Catch basin is offered only on a card that already says it]
- Structure ID (Text) [the city's node ID, digits only; shown as Node ID]
- PUC ID (Text) [SFPUC's Maximo asset ID, starts with N-; added 2026-12-30]
- Latitude (Number)
- Longitude (Number)
- Treated (Single select: Baited, Not baited)
- Bait Product (Text)
- Bait Placed (Number)
- Bait Consumed (Number)
- Bait Unit (Single select: Blocks, oz, lb, Each) [Each is the unit on Pestec's invoice. Pestec's form offers it only on a card that already has it]
- Undiluted Qty (oz) (Number) [what the placed bait weighs, from Pestec's invoice; added 2026-12-31]
- Bait Eaten (Single select: None eaten, 1-25%, 26-50%, 51-75%, 76-100%, All gone - station empty, Not eaten - bait spoiled, Bait missing - station damaged or removed, Could not check)
- Evidence of Activity (Multiple select: None seen, Droppings, American cockroaches, Gnawing, Sightings, Mosquitoes, Moldy bait, No wire, Inaccessible, Not found, Bait eaten, Rub marks, Live rodent, Dead rodent, Burrows, Other) [the first ten are the words on Pestec's log sheet, where None seen is "None"]
- Obstructed (Checkbox)
- Obstruction Types (Multiple select: Parked vehicle, Paved or sealed over, Debris or trash, Lid stuck or rusted, Flooded or high water, Unsafe traffic, Other)
- Obstruction Notes (Text)
- Missing Hardware (Multiple select: Wire, PVC bait station, None)
- Hardware Replaced (Checkbox)
- Standing Water (Single select: Yes, No, Not checked)
- Mosquitoes Seen (Single select: None, Larvae, Adults, Larvae and adults)
- Mosquito Level (Single select: Low, Moderate, High)
- Photos (Attachments)
- Notes (Long text)
- Sort Order (Number)
- Row Key (Text)

Table 11: Locations (18 fields) [one row per property or spot on a street]
- Location ID (Text) [made by the app: L- and a number. Older locations may still hold the number printed on a complaint]
- Kind (Single select: Private Property, Street/Sidewalk, City Owned Property, Treewell, as read on 2026-12-28; before 2026-12-26 they were Property and Street spot) [shown as Private property, Street/Sidewalk, City-owned property, Tree well. The app reads the names by meaning, saves the name the table's records use, and leaves an existing location's option alone unless its type changes]
- Address (Text)
- Cross Street (Text)
- Zip Code (Text)
- Block Lot (Text)
- Latitude (Number)
- Longitude (Number)
- Other Nearby Addresses (Long text)
- Archived (Checkbox)
- Merged Into ID (Text) [set when a supervisor merges this location into another]
- Added By (User)
- Submission Key (Text)
- Inspections (Link from Inspections)
- Complaints (Link from Complaints)
- Sewer Baiting Requests (Link from Sewer Baiting Requests)
- Nearby Locations (Link to Locations)
- Legacy ID (Text) [the Location ID printed on a complaint from the older system]

Table 12: Request Batches (5 fields) [requests a supervisor sent together from Review]
- Batch Number (Text)
- Sent By (User)
- Sent At (Date and time)
- Submission Key (Text)
- Sewer Baiting Requests (Link from Sewer Baiting Requests)

Table 13: Inspections (8 fields) [a light visit record: the pins at one location on one day. The official inspection is in a separate system]
- Inspection Label (Text)
- Location Record (Link to Locations)
- Inspected At (Date and time)
- Date Observed (Date)
- Technician (User)
- External Inspection Number (Text) [the number from the separate inspections system]
- Submission Key (Text)
- Activity Areas (Link from Activity Areas)

Table 14: Request Support (4 fields) [one row per activity backing a request]
- Support Key (Text) [request id:activity id, so saving twice adds nothing]
- Request (Link to Sewer Baiting Requests)
- Activity (Link to Activity Areas)
- Covered (Checkbox)

Table 15: Pesticide Applications (16 fields) [one row per product applied; staff only; never deleted]
- Application Key (Text) [submission key and position, so a retry never adds a second]
- Activity (Link to Activity Areas)
- Product (Text)
- Registration Number (Text)
- Amount (Number)
- Unit (Single select: oz, fl oz, lb, g, mL, Tablets, Briquets)
- Applied At (Date and time)
- Applied By (User)
- Location (Text)
- Cross Street (Text)
- ZIP Code (Text)
- Latitude (Number)
- Longitude (Number)
- Entered By Mistake (Checkbox)
- Corrections (Long text) [JSON: was, now, code (the Correction Reason), reason, by, at]
- PUR History (Long text) [JSON: when it was marked as added to the state report]

Table 16: Treatment Failures Mosquitoes (9 fields) [renamed from "Treatment Failures" in the database on 2026-12-26; the code still calls it treatmentFailures; added when a supervisor acts on larvae or pupae in a catch basin]
- Notice Number (Text) [TF-date-code]
- Activity (Link to Activity Areas)
- Status (Single select: Waiting, Sent, Resolved, Not a failure)
- Sent At (Date and time)
- Sent By (User)
- Due Date (Date) [not used: a notice has no due date]
- Resolved At (Date and time)
- Resolved By (User)
- Resolution Note (Long text)
====================================================================
6. OUT OF SCOPE (NOT INCLUDED)
====================================================================
- Importing past responses from the legacy Microsoft Forms survey
- Reading handwritten notes accurately (Gemini reads typed forms well; handwriting needs review by hand)
- Automatic direct import from SF 311
- Tracking NOVs, compliance deadlines, or generating NOV letters. A Health Code Article 11 feature was built and then removed on purpose; ask before adding it again
- Formal inspection records (kept in a separate system)
- A Pestec sign-in portal (Pestec reports through the signed-link form in 4.11 instead)
- A public reporting form
- Collecting or storing complainant names or contact details
- Opening, editing or creating complaints while offline (offline covers logging activity, and notes waiting to send)
- Re-inspection reminders
