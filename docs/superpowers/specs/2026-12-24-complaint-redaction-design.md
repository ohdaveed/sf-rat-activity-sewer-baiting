# Checking complaint files before they upload

Approved by David in chat on 2026-12-24. Fixes the first two High items in #129.

## Why
Staff upload EH Complaint Form PDFs and photos. The app covered four fixed spots on page 1, uploaded the file, sent it to the AI reader, and only then showed page 1 to staff. A real form has several pages of inspector notes, and those pages had nothing covered. Photos got one fixed band wherever the form sat.

## Goals
- Nothing uploads until a person has seen every page and tapped **Details are covered, upload**.
- PDFs with readable text: find the complainant labels on any page and cover the cells beside and below them.
- Take the name, phone, email and address from those cells and cover them wherever they appear. Also cover every other phone number and email in the notes.
- Staff can move, resize, add and remove boxes, and rotate a photo.
- If the labels aren't found, say "Complainant details not found. Cover them yourself." and start from the old fixed boxes.
- **Create all ready** only takes checked files.

## Not doing
- Files already uploaded. They need a separate check.
- Finding names of other people in the notes, or reading photos on the phone. Staff cover those by hand.
- Stopping storage of the source document.

## Rules
- The saved file is flat images with the boxes painted in, so covered text can't be recovered. No original text or photo metadata is kept.
- The facility's own phone and email on the form stay visible: the app fills them in. So does the complaint's own address, above the complainant section.
- Originals stay in the browser tab. Nothing is written to device storage.
- No real complaint is used in tests, the repo or GitHub. Test files are made up.

## Approaches
1. **Check every file before upload (picked).** One check per file, and the only option that covers photos and shifted scans.
2. Refuse files that don't match the form. Faster, but shifted or edited forms still get through.
3. Don't store the file. The AI still needs to read it, and staff lose the source document.

## Left to the builder
Page size, box handles, wording, and how pages are kept in memory. Follow `DESIGN.md`.
