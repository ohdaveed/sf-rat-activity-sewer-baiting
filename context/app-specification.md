SF RAT ACTIVITY SURVEY — UPDATED APP SPECIFICATION

====================================================================
1. OVERVIEW & BRANDING
====================================================================
An internal complaint and sewer baiting app for San Francisco Environmental Health technicians (Healthy Housing and Vector Control).
- Most work starts as a complaint, entered in the same format as the EH Complaint Form or imported from a PDF, camera scan, or CSV.
- Technicians maintain a dated notes log on each complaint, record multiple rodent Activity Areas per complaint, and file Sewer Baiting Requests from their phones using the exact same 8 questions, order, and wording as the current Microsoft Forms survey.
- Every Sewer Baiting Request is emailed to Pestec Pest Control for baiting (with copies to the Always Copied list and the requesting technician).
- The team views all complaints, activity areas, and baiting requests on a map of San Francisco.
- Branding: Use the SF.gov brand kit.
- Legal basis: San Francisco Health Code Article 11 (Nuisances), https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_health/0-0-0-1890. See 4.12 for the sections the app cites and how they appear in the complaint workflow.
- Integrations: Google Maps (already connected) powers address autocomplete and all maps. Referral emails send through Zite's built-in email sender (no external email account needed).

====================================================================
2. ACCESS, ROLES & PERMISSIONS
====================================================================
- Internal app only: Only SF Environmental Health technicians can access the app by invitation to their @sfdph.org email (firstname.lastname@sfdph.org). Nobody can self-sign up. Public users and Pestec cannot sign in. Pestec reports treatment results through a separate no-login form app reached by a signed, per-request link (see 4.11); that app can see one request at a time and never sees complainant or complaint details.
- Visibility: Every signed-in technician can view every non-archived complaint, activity area, note, and sewer baiting request.
- Complaint edits: Technicians edit core fields, status, and assignment only on complaints assigned to them; Supervisors edit and reassign all complaints.
- Complaint notes (cross-tech coverage): Any signed-in technician can add a dated note to any open complaint for field coverage/backup. Each note is stamped with Author and Note Date, and only the note's author (or a Supervisor) can edit it.
- Activity areas: Assigned technicians and supervisors can add, edit, and delete activity areas on a complaint.
- Baiting requests: Technicians can edit or delete only baiting requests they filed; Supervisors can edit or delete any request.
- Archiving / Soft-delete (Supervisors only): Remove the rule allowing any technician to delete any complaint. Only Supervisors can archive (soft-delete) a complaint with a confirmation dialog. Archived complaints are hidden from default lists and the map, while supervisors can view or restore them if needed. Archiving a complaint hides its notes and activity areas; linked baiting requests remain intact.
- Supervisors & Settings: Supervisors are listed by email in the Supervisors table (first supervisor added in Database by a workspace editor; email matching is case-insensitive). Only supervisors can edit Pestec Recipients, Always Copied, and Supervisors lists. Prevent removing the last remaining supervisor in Settings. Every technician can edit their own Work Phone under Settings -> My profile.

====================================================================
3. NAVIGATION
====================================================================
Desktop left sidebar:
- + New complaint
- + Baiting request (1-tap direct entry for standalone field requests)
- Import from PDF / scan
- Complaints
- Baiting requests
- Map
- Settings

Mobile sticky bottom navigation bar:
- Complaints
- Map
- Baiting
- + Request (1-tap direct entry to Sewer Baiting Request)
Plus a visible Pending Sync queue indicator/drawer when offline items are waiting to sync.

====================================================================
4. SCREENS & FEATURES
====================================================================

4.1 Complaints (Home Screen — Technician's Queue)
- Lists every active (non-archived) rat complaint, with the signed-in technician's assigned complaints shown first.
- Toggle: Mine / All.
- Search: Complaint ID, 311 Case #, address.
- Filters: Status (default Open; includes Open, Inspected, No Activity, Request Sent, Closed; Supervisors also get an Archived filter), Inspector, Date Received.
- Columns: Complaint ID, 311 Case #, Address, Inspector, Received, Status.
- Sort any column; 25 rows per page.
- Buttons: Import CSV, Export current view (exports filtered rows only; complainant name, phone, email, and address are NEVER included in CSV exports).

4.2 New Complaint (EH Complaint Form Format)
- Sections & fields match the paper EH Complaint Form, either typed manually or prefilled from PDF/camera import:
  1. Complaint Information:
     - Street address / Intersection toggle (SF address autocomplete or two cross streets; saves ZIP code and map pin).
     - Complaint ID (required; accepted as-is in any format, e.g., 420151 or 9-112569; must be unique; blocks duplicates and links to existing).
     - 311 Case # (optional; unique when entered).
     - Location ID (optional).
     - Date received (optional).
     - Unit #, Block / Lot.
     - Location type (Single select: starts with Residential, Business, Park, Street / Sidewalk, Other; new values typed by staff are added to the list).
     - Complaint type (e.g., Animals and Pests / Rats).
     - Method received (Single select: starts with 311, Phone, Email, Walk-in, Referral; new values typed by staff are added to the list).
     - Assigned Inspector (required; defaults to creator unless another team member is picked).
     - Facility name, Facility ownership, Facility contact / phone, Contact email.
  2. Complainant Information:
     - Anonymous checkbox (checking Anonymous clears and hides complainant name, phone, email, and address).
     - Name, Phone, Email, Address (all optional).
  3. Complaint Details:
     - Long text (required).
     - Source document attachment (auto-attached if imported from PDF/scan).
- Only 4 fields are required: Complaint ID, Location (street address or two cross streets), Assigned Inspector, and Complaint Details. Status defaults to Open (or Closed if a Date Closed is provided on import).
- Auto-link orphaned baiting requests: Whenever a complaint is created or imported, automatically check Sewer Baiting Requests for unlinked rows where Complaint ID Entered matches the new Complaint ID (trimmed, case-insensitive), link them to the complaint, and update status to Request Sent if not already Closed.

4.3 Import Complaint — PDF or Camera Scan
- Upload up to 50 EH Complaint Form PDFs at once (20 MB each) or take photos of a paper form with the phone camera.
- Parses form text by matching form labels (no external AI service connected; works best on system-exported PDFs; camera photos/handwriting may need manual review).
- Review queue shows all files with status badges (Reviewing, Ready - X fields, Already in app, Couldn't read) and progress counts (X created, Y skipped).
- Duplicate Complaint IDs already in the app are flagged and skipped by default.
- Review before saving: Side-by-side preview of the uploaded form page and extracted fields. Only missing required fields block creation; optional fields remain blank.
- Inspector matching: Matches inspector name on the form to a signed-up team member; if unmatched, reviewer picks the inspector before creating.
- Bulk action: Add a "Create all ready" button to batch-create clean PDFs where all 4 required fields parsed cleanly and no duplicate exists, while keeping individual review for items with missing fields, duplicates, or parse errors.
- Each dated note parsed from the form imports as a separate dated entry in Complaint Notes. Original PDF/photos attach to Source Documents.

4.4 Import Existing Complaints — CSV
- Accessible via "Import CSV" on the Complaints screen at any time.
- Technicians can import their own complaints (all rows automatically assigned to them); Supervisors can assign rows to any team member using the Inspector email column.
- Automatic column header matching to complaint fields, with manual override dropdowns and sample value previews.
- Validation summary before import: Ready to import count, Already in app - skipped count, Rows with problems count (missing required fields, bad dates, unknown inspectors), plus a "Download problem rows" button.
- Notes column splits into separate dated Complaint Notes wherever text starts with a date.
- Resilient background geocoding: Process address geocoding in background batches with progress feedback so large imports (1,000+ rows) do not time out. Auto-detect intersections (e.g., "&", "/", "at") in the address column. Rows that fail geocoding still import with Geocode Status = "Needs Pin" so staff can place them on the map later.
- Auto-link any existing unlinked Sewer Baiting Requests matching imported Complaint IDs.

4.5 Complaint Detail (Case File)
- Header: Address/Unit, Complaint ID, 311 Case #, Location ID, Print form button (generates PDF matching EH Complaint Form layout with notes included), Edit button.
- Complainant info, Date Received, Location Type, Assigned Inspector, Complaint Details.
- Right rail:
  - Status dropdown (saves instantly: Open, Inspected, No Activity, Request Sent, Closed). Automatically moves to Request Sent when a linked baiting request is emailed to Pestec (unless already Closed). Setting Closed stamps Date Closed with today's date (editable); reopening clears Date Closed.
  - Sewer baiting requests list (linked requests with date, signs, status) + "+ Request sewer baiting" button.
  - Small map showing the complaint's pin and all of its activity area pins + "Open in Google Maps" button.
  - Archive complaint button (visible to Supervisors only, with confirmation dialog).
- Areas with rodent activity list: Shows count, each area's location/type/photo count, and "+ Add area" button. Clicking an area opens its detail/edit view.
- Complaint notes log: Add a dated note input + chronological log (newest first) stamped with date, author, and Note Type badge (visually distinguishing Field Notes from auto-logged System/Pestec notes).

4.6 Activity Area (Rodent Activity Spot)
- Technicians can add any number of activity areas to a complaint (at the complaint address, another street address, or an intersection).
- Fields:
  - Location mode: Complaint address / Street address / Intersection (required).
  - Location type (required).
  - GPS coordinates (required; "Use my location" button fills GPS; draggable Google Maps pin updates GPS; each area has an "Open in Google Maps" link).
  - Signs observed (required, multi-select): Burrows, Droppings, Gnawing, Rub Marks, Damaged Toters, Live Rodent, Other.
  - Activity level (required): Low, Moderate, High.
  - Details (optional text).
  - Photos (up to 10 photos, 10 MB each). Display reminder: "Avoid photos showing complainant names, unit numbers, or private info."
- "Request sewer baiting here" button: Opens Sewer Baiting Request prefilled with the area's location, GPS, signs observed, activity level, complaint ID, and Activity Area link; lets the technician select up to 3 of the area's photos (first 3 preselected, swappable via thumbnails). Everything copied can be edited before submitting.
- Activity areas themselves are never emailed to Pestec; only what is copied into a Sewer Baiting Request is sent.
- Works offline (including adding/editing areas and launching a baiting request directly from an offline-created area).

4.7 Sewer Baiting Request (Phone-Friendly Survey Form)
- Single mobile-friendly page preserving the exact 8 questions, order, and wording of the current Microsoft Forms survey:
  1. Location of Sewer (required; address/intersection input + "Use my current location" + draggable map pin).
  2. Date Rodent Activity Was Observed (required, date).
  3. Complaint ID (if applicable) (optional; auto-links to matching complaint if it exists, or saves as typed text for future auto-linking).
  4. Observed Rodent Activity (required, at least one checkbox): Droppings, Rub Marks, Gnawing, Damaged Toters, Live Rodent, Burrows, Other (checking Other reveals a short text input). Plus optional whole-number counts for Tree wells with activity and Catch basins with activity, and required Activity level (Low / Moderate / High; set manually, not calculated from counts).
  5. Food and Garbage Sources (optional; helper text: "Include location, and business or restaurant name if any.").
  6. Harborage Sites Observed (optional; helper text: "e.g. clutter, overgrown vegetation, planter boxes, tree wells with burrows.").
  7. Additional Information (optional; helper text: "Shared with Pestec. Don't include complainant names or contact details.").
  8. Upload Photos or Maps (optional; up to 3 files—photos, PDFs, Word docs, or videos, 10 MB each). Reminder: "Avoid photos showing complainant names, unit numbers, or private info."
- Duplicate baiting warning: When location/GPS or Complaint ID is entered, show a non-blocking alert if another baiting request was already sent within ~150 ft or for the same Complaint ID/intersection in the last 30 days (showing date and requester).
- Empty recipient guard: Warn/block submission if no Pestec recipients are configured in Settings.
- First-time work phone prompt: If the signed-in technician has no Work Phone saved in Settings -> My profile, prompt once to enter and save it before sending.
- Offline support: Works with no signal. Technicians can fill the form using phone GPS or typed location and attach photos; saved locally on the phone with a unique Submission Key and sent automatically when online (never sent twice). Waiting requests appear in a Pending Sync queue drawer (showing queued notes, activity areas, and baiting requests with status and manual retry). Emails send to Pestec only once the request reaches the server.
- On submit: Emails Pestec, sets Status = Sent to Pestec (or Not sent if delivery fails), stamps Sent To Pestec At, and adds an auto-logged System note on the linked complaint (if any).

4.8 Map (San Francisco Activity Map)
- Summary KPI cards (dynamically updated by active filters): Open complaints, Baiting requests last 30 days, Requests not sent, Top ZIP.
- Filters: Layer (Complaints / Activity areas / Baiting requests), Activity sign, Activity level (Low / Moderate / High), Requested by / Technician, Date range (e.g., Last 30 days).
- Pin styling & readability:
  - Use distinct pin shapes/icons for each layer (e.g., Complaints vs. Activity Areas vs. Baiting Requests) so Activity Areas and Baiting Requests do not look identical even though both are color-shaded Low / Moderate / High (include a clear legend).
  - Enable marker clustering when zoomed out so 1,200+ records stay fast and readable.
  - When multiple pins share the exact same GPS coordinates, show a combined selectable popup listing each record and linking to its detail screen.
  - Never display complainant contact details in map popups.

4.9 Baiting Requests Table & Detail Screen
- Table view: Search by location, ZIP, or complaint ID; All / Mine toggle; same filters as Map; sort any column including Activity Level; 25 rows per page; Export CSV (filtered rows only).
- Columns: Sewer location, Complaint, Activity observed, Level, Requested by, Observed date, Status (Sent to Pestec / Not sent).
- Detail screen: Shows all recorded survey answers, linked complaint (and linked activity area if applicable), photo gallery, map pin on the sewer, Edit button, Delete request button (with confirmation; creator or Supervisor only), and Pestec email status card (timestamp, recipient, "Resend to Pestec" button).
- Post-send edit tracking: If a sent request is edited, mark Needs Resend = true, update Last Edited At, and show an "Edited since last sent" banner prompting the user to resend updated details to Pestec.

4.10 Pestec Referral Email & Settings Screen
- Referral email contents:
  - To: All active Pestec recipients from Settings.
  - Cc: All Always Copied recipients (pre-populated with nader.shatara@sfdph.org at launch) + the requesting technician.
  - Reply-To: the "Pestec replies" address in Settings (nader.shatara@sfdph.org at launch). Zite allows one Reply-To, so the requesting technician is Cc'd instead.
  - Request Number (SBR-year-sequence, for example SBR-2026-00123) in the subject and body, a "Confirm receipt" button (one tap records Acknowledged At) and a "Report treatment results" button that opens the Pestec Treatment Report form for this one request (see 4.11), and the treatment target: "Please treat this location within 14 days, by [date]." Both buttons use the same signed link and are left out until the ZITE_PESTEC_LINK_SECRET workspace secret is set. The GPS row links to Google Maps.
  - Subject: "Sewer baiting request — [Location], [ZIP]" (prefix with "[UPDATED] " on any resend after edits so Pestec knows it supersedes the earlier email).
  - Body (top to bottom): Requesting technician name, sfdph.org email, and work phone; GPS coordinates (latitude, longitude); Complaint ID & 311 #; Date observed; Observed rodent activity & Activity level; Tree wells & Catch basins counts; Food and garbage sources; Harborage sites; Additional information; Photos/maps inline previews with externally accessible (signed/public, no-login-required) download links so large files never bounce emails and Pestec can open them without a Zite account; "Open in Google Maps" button.
  - Privacy rule: NEVER include complainant name, phone, email, address, complaint details, complaint notes, source documents, or Health Code Findings (4.12) in Pestec emails or copies.
- Settings screen:
  - My profile: Name, email (read-only), Work phone (editable by every technician).
  - Pestec recipients (Supervisors only): Add/remove recipient name + email.
  - Always copied (Supervisors only): Add/remove CC name + email (defaults to nader.shatara@sfdph.org).
  - Supervisors (Supervisors only): Add/remove supervisor name + email (cannot remove the last remaining supervisor).
  - Pestec replies (Supervisors only): the one @sfdph.org address that gets Pestec's email replies and a copy of every Pestec treatment report (defaults to nader.shatara@sfdph.org).
  - Mosquito alerts (Supervisors only): @sfdph.org addresses alerted when Pestec reports mosquito larvae or adults (nader.shatara@sfdph.org, decided 2026-12-18). Pestec rates mosquitoes only as Low, Moderate or High: no dip counts or species.
  - Bait products (Supervisors only): products Pestec picks from on the treatment form; "Other" with free text always stays.

4.11 Pestec Treatment Report (external, no-login form)
- A separate Zite app ("Pestec Treatment Report", external access) in the same workspace. The internal app stays invite-only.
- Link: <form app>/respond/<request id>?v=<link version>&exp=<expiry>&sig=<HMAC-SHA256 signature>, signed with the ZITE_PESTEC_LINK_SECRET workspace secret. Works for one request only, expires 120 days after the first send, and is revoked by bumping the request's Pestec Link Version ("Revoke link" on the request card). Resends keep the same link. Rotating the secret kills every link.
- Form (phone-first): read-only header (Request Number, sewer location, map link, date observed, activity observed); visit fields (Visit type: Initial baiting, Pulse baiting, Inspection only, Other; Date baited (one date, stored as Date Responded: the day the sewer was baited, and DPH's response date); Pestec technician name; notes; photos); one card per manhole or catch basin (structure type, location, optional structure ID and GPS, baited or not, bait product, bait placed and consumed with unit, bait eaten band, signs of activity, obstruction and type, missing wire/PVC and whether replaced, mosquito check: standing water, mosquitoes seen, level, photos, notes). Up to 10 photos per visit. Draft kept on the phone until sent. Confirmation screen; expired-link screen. The header shows the 14-day due date until the first report. Opening the form from either email button records Email First Opened At (first time only, recorded by the page after it loads so mail-scanner previews do not count); the Confirm receipt button also records Acknowledged At and shows "Thanks, DPH knows you have [Request Number]". A submitted report also sets both if they are empty.
- On submit: saves a Pestec Treatment Visit and its Pestec Treatment Locations (retry-safe via Submission Key), updates the request's Pestec Status and response dates, adds a "Pestec" note to the linked complaint, emails a summary to the Pestec replies address (requesting technician Cc'd), and, when larvae or adults are reported, emails a mosquito alert (location, level, map link, photos; never complaint details) to the Mosquito alerts list.
- Internal app: each baiting request card shows its Request Number, Pestec Status, Pestec's visits newest first with one row per location, an Unreviewed/Reviewed badge with a Mark reviewed button, a Mosquitoes badge, Revoke link, and four dates: Sent, Opened, Acknowledged, Baited. Requests not acknowledged within 2 business days, and requests with no report 14 days after sending, are flagged.
- Later phases: Pestec dashboard (response times against the 14-day target, bait eaten, sewer problems, mosquito reports), supervisor review list, map layers, CSV import of Pestec data, editing a sent visit through the link, Pestec sign-in by emailed code.

4.12 Health Code citations (SF Health Code Article 11, Nuisances)
- Source: San Francisco Health Code, Article 11, https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_health/0-0-0-1890 (text checked 2026-12-20; American Legal Publishing notes its posted code may not reflect the latest legislation).
- Sections the app cites:
  - Sec. 580 (Definitions): "Director" is the Director of Public Health or designee; "Responsible Party" includes the Owner, Manager, tenant, anyone with control over the property, or anyone who creates, allows, contributes to or fails to correct a nuisance condition.
  - Sec. 581(a): no Person shall have any public nuisance on premises or real property they own, occupy or control.
  - Sec. 581(b) conditions used in this app: (1) accumulation of filth, garbage, decayed or spoiled food, or waste not set out for collection under Sec. 283; (2) accumulation of hay, grass, straw, weeds or vegetation overgrowth; (3) accumulation of waste paper, litter or combustible trash not set out for collection under Sec. 283; (4) a building or structure, or part of one, found to be unsanitary; (5) matter that is, or is contaminated by, animal or human excrement, urine or other biological fluids; (7) any pest harborage or infestation, "including but not limited to" pigeons, skunks, raccoons, opossums and snakes; (8) any noxious insect harborage or infestation, including cockroaches, fleas, houseflies and mosquitoes. Rats and mice are not named in (b)(7); the app files them under (b)(7) because its list is open-ended.
  - Sec. 596(a): when a written or oral complaint is made that a Sec. 581 nuisance exists, or the Director has reasonable cause to believe one exists, the Director shall inspect to verify it.
  - Sec. 615: where Article 11 says "shall" or "must" for a City duty, the duty is discretionary. Sec. 616(c): inspections under Article 11 are at the City's discretion.
- Complaint workflow:
  - Complaint Detail shows a "Health Code basis" note in the complaint record: SF Health Code Article 11, Sec. 596(a), with links to Sec. 596, Sec. 581 and the full Article.
  - Record inspection (the technician activity form) has an optional "Health Code findings" question: the seven Sec. 581(b) conditions above, each with its citation and a one-line summary. The form suggests findings from what the technician recorded (Rats, Mice, Burrows, Live Rodent, Rub Marks or Gnawing suggest (b)(7); Cockroaches suggest (b)(8); Droppings suggest (b)(5)) but never selects them: the technician decides. Findings can be recorded on a "no activity observed" inspection too (for example garbage without rodent signs). Drafts saved on the phone keep the findings.
  - Findings save on the inspection's Sewer Baiting Request (Health Code Findings) and show on its card in Complaint Detail with the Sec. 581(b) citation.
  - Findings are internal: they are not sent to Pestec.
- Reference only (not built; NOV tracking stays out of scope, see 6): Sec. 596(b) has the Director serve a Notice of Violation on the Responsible Parties within 15 days of determining a nuisance exists; Sec. 596(e)(1) has the Notice set the abatement period, not over 30 days unless the Director extends it; Sec. 596.5 allows administrative citations as an alternative; Sec. 609.1(c) says the Vector Control and Healthy Housing Inspection Program Fee (Sec. 609, apartment houses and hotels) covers initial complaint-based inspections and the first reinspection, with reinspection fees from the second reinspection on.

====================================================================
5. DATABASE SCHEMA
====================================================================

Table 1: Complaints (35 fields)
- Complaint ID (Text) [Required, Unique]
- 311 Case Number (Text) [Unique when present]
- Location ID (Text)
- Date Received (Date)
- Location Type (Single select)
- Address (Text)
- Cross Street (Text)
- Unit Number (Text)
- Block Lot (Text)
- ZIP Code (Text)
- Latitude (Number)
- Longitude (Number)
- Geocode Status (Single select: Mapped, Needs Pin)
- Complaint Type (Single select)
- Method Received (Single select)
- Facility Name (Text)
- Facility Ownership (Text)
- Facility Contact Name (Text)
- Facility Contact Phone (Phone)
- Facility Contact Email (Email)
- Assigned Program (Single select)
- Assigned Inspector (User) [Required]
- Date Assigned (Date)
- Anonymous (Checkbox)
- Complainant Name (Text)
- Complainant Email (Email)
- Complainant Phone (Phone)
- Complainant Address (Text)
- Complaint Details (Long text) [Required]
- Status (Single select: Open, Inspected, No Activity, Request Sent, Closed)
- Date Closed (Date)
- Source Documents (Attachments)
- Archived (Checkbox)
- Archived At (Date and time)
- Archived By (User)
- Created At (Created time)

Table 2: Complaint Notes (7 fields)
- Note Date (Date)
- Note (Long text)
- Note Type (Single select: Field Note, System, Pestec)
- Complaint (Link to Complaints)
- Author (User)
- Submission Key (Text)
- Created At (Created time)

Table 3: Activity Areas (14 fields)
- Location (Text)
- Cross Street (Text)
- Complaint (Link to Complaints)
- Location Type (Single select)
- Latitude (Number)
- Longitude (Number)
- ZIP Code (Text)
- Details (Long text)
- Signs Observed (Multiple select)
- Activity Level (Single select: Low, Moderate, High)
- Photos (Attachments)
- Added By (User)
- Submission Key (Text)
- Created At (Created time)

Table 4: Sewer Baiting Requests (25 fields)
- Location of Sewer (Text)
- Date Activity Observed (Date)
- Complaint (Link to Complaints)
- Complaint ID Entered (Text)
- Activity Area (Link to Activity Areas)
- Observed Rodent Activity (Multiple select)
- Other Activity (Text)
- Tree Wells With Activity (Number)
- Catch Basins With Activity (Number)
- Activity Level (Single select: Low, Moderate, High)
- Food and Garbage Sources (Long text)
- Harborage Sites Observed (Long text)
- Additional Information (Long text)
- Health Code Findings (Multiple select: 581(b)(7) Pest harborage or infestation, 581(b)(8) Insect harborage or infestation, 581(b)(1) Garbage, filth or food waste, 581(b)(3) Litter or combustible trash, 581(b)(2) Weeds or vegetation overgrowth, 581(b)(4) Unsanitary building or structure, 581(b)(5) Animal excrement or urine) [added with 4.12; internal, never sent to Pestec]
- Photos or Maps (Attachments)
- ZIP Code (Text)
- Latitude (Number)
- Longitude (Number)
- Requested By (User)
- Status (Single select: Sent to Pestec, Not sent)
- Sent To Pestec At (Date and time)
- Last Edited At (Date and time)
- Needs Resend (Checkbox)
- Resend Count (Number)
- Submission Key (Text)
- Created At (Created time)

Sewer Baiting Requests: Pestec fields (added with 4.11)
- Request Number (Text) [SBR-year-sequence, set on first save or send]
- Pestec Status (Single select: Awaiting Pestec, Responded, Treated, Could not treat, Closed)
- First Pestec Response At (Date and time)
- Last Pestec Visit At (Date and time)
- Pestec Link Version (Number, starts at 1)
- Pestec Link Expires At (Date and time)
- Email First Opened At (Date and time) [first time Pestec opens either email button]
- Acknowledged At (Date and time) [Confirm receipt, or the first report]

Table 5: Supervisors (2 fields)
- Email (Email)
- Name (Text)

Table 6: Email Recipients (3 fields)
- Email (Email)
- Name (Text)
- Recipient Type (Single select: Pestec, Always Copied, Mosquito alerts, Pestec replies)

Table 7: Technician Profiles (2 fields)
- Work Phone (Phone)
- Technician (User)

Table 8: Pestec Treatment Visits (one row per Pestec trip)
- Visit Label (Text), Baiting Request (Link), Visit Type (Single select), Date Responded (Date) [the day the sewer was baited], Pestec Technician (Text), Overall Notes (Long text), Photos (Attachments), Source (Single select: Link form, CSV import, Staff entry, Webhook), Review Status (Single select: New, Reviewed, Needs follow-up), Reviewed By (User), Reviewed At (Date and time), Form Version (Number), Extra Data (Long text, JSON), Submission Key (Text), Submitted At, Last Edited At, Mosquito Alert Sent At, Summary Emailed At (Date and time)

Table 9: Pestec Treatment Locations (one row per manhole or catch basin per visit)
- Location (Text), Visit (Link), Baiting Request (Link), Structure Type, Structure ID, Latitude, Longitude, Treated (Baited, Not baited), Bait Product (Text), Bait Placed, Bait Consumed (Number), Bait Unit (Blocks, oz, lb), Bait Eaten (None eaten, 1-25%, 26-50%, 51-75%, 76-100%, All gone - station empty, Not eaten - bait spoiled, Bait missing - station damaged or removed, Could not check), Evidence of Activity (Multiple select), Obstructed (Checkbox), Obstruction Types (Multiple select), Obstruction Notes, Missing Hardware (Wire, PVC bait station, None), Hardware Replaced (Checkbox), Standing Water (Yes, No, Not checked), Mosquitoes Seen (None, Larvae, Adults, Larvae and adults), Mosquito Level (Low, Moderate, High), Photos, Notes, Sort Order, Row Key

Table 10: Pestec Options
- Label (Text), List (Single select: Bait product), Active (Checkbox), Sort Order (Number)

====================================================================
6. OUT OF SCOPE (NOT INCLUDED)
====================================================================
- Importing past responses from the legacy Microsoft Forms survey
- Reading handwritten notes accurately via external AI OCR
- Automatic direct import from SF 311
- Tracking NOVs, compliance deadlines, or generating NOV letters (the Article 11 rules for these are cited for reference in 4.12)
- A Pestec sign-in portal (Pestec reports treatment results through the no-login signed-link form in 4.11 instead)
- A public reporting form
- Editing or creating Complaints while offline (offline mode covers viewing cached complaints, adding notes, adding/editing activity areas, and filing sewer baiting requests)
- Re-inspection reminders
