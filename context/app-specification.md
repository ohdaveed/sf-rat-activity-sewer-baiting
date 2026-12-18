SF RAT ACTIVITY SURVEY — UPDATED APP SPECIFICATION  
  
====================================================================  
1. OVERVIEW &amp; BRANDING  
====================================================================  
An internal complaint and sewer baiting app for San Francisco Environmental Health technicians (Healthy Housing and Vector Control).  
- Most work starts as a complaint, entered in the same format as the EH Complaint Form or imported from a PDF, camera scan, or CSV.  
- Technicians maintain a dated notes log on each complaint, record multiple rodent Activity Areas per complaint, and file Sewer Baiting Requests from their phones using the exact same 8 questions, order, and wording as the current Microsoft Forms survey.  
- Every Sewer Baiting Request is emailed to Pestec Pest Control for baiting (with copies to the Always Copied list and the requesting technician).  
- The team views all complaints, activity areas, and baiting requests on a map of San Francisco.  
- Branding: Use the [SF.gov](http://SF.gov) brand kit.  
- Integrations: Google Maps (already connected) powers address autocomplete and all maps. Referral emails send through Zite's built-in email sender (no external email account needed).  
  
====================================================================  
2. ACCESS, ROLES &amp; PERMISSIONS  
====================================================================  
- Internal app only: Only SF Environmental Health technicians can access the app by invitation to their @[sfdph.org](http://sfdph.org) email ([firstname.lastname@sfdph.org](mailto:firstname.lastname@sfdph.org)). Nobody can self-sign up. Public users and Pestec cannot sign in.  
- Visibility: Every signed-in technician can view every non-archived complaint, activity area, note, and sewer baiting request.  
- Complaint edits: Technicians edit core fields, status, and assignment only on complaints assigned to them; Supervisors edit and reassign all complaints.  
- Complaint notes (cross-tech coverage): Any signed-in technician can add a dated note to any open complaint for field coverage/backup. Each note is stamped with Author and Note Date, and only the note's author (or a Supervisor) can edit it.  
- Activity areas: Assigned technicians and supervisors can add, edit, and delete activity areas on a complaint.  
- Baiting requests: Technicians can edit or delete only baiting requests they filed; Supervisors can edit or delete any request.  
- Archiving / Soft-delete (Supervisors only): Remove the rule allowing any technician to delete any complaint. Only Supervisors can archive (soft-delete) a complaint with a confirmation dialog. Archived complaints are hidden from default lists and the map, while supervisors can view or restore them if needed. Archiving a complaint hides its notes and activity areas; linked baiting requests remain intact.  
- Supervisors &amp; Settings: Supervisors are listed by email in the Supervisors table (first supervisor added in Database by a workspace editor; email matching is case-insensitive). Only supervisors can edit Pestec Recipients, Always Copied, and Supervisors lists. Prevent removing the last remaining supervisor in Settings. Every technician can edit their own Work Phone under Settings -&gt; My profile.  
  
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
4. SCREENS &amp; FEATURES  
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
- Sections &amp; fields match the paper EH Complaint Form, either typed manually or prefilled from PDF/camera import:  
  1. Complaint Information:  
     - Street address / Intersection toggle (SF address autocomplete or two cross streets; saves ZIP code and map pin).  
     - Complaint ID (required; accepted as-is in any format, e.g., 420151 or 9-112569; must be unique; blocks duplicates and links to existing).  
     - 311 Case # (optional; unique when entered).  
     - Location ID (optional).  
     - Date received (optional).  
     - Unit #, Block / Lot.  
     - Location type (Single select: starts with Residential, Business, Park, Street / Sidewalk, Other; new values typed by staff are added to the list).  
     - Complaint type (e.g., Animals and Pests / Rats).  
     - Method received (Single select: starts with 311, Phone, Email