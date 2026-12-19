# Changelog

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
