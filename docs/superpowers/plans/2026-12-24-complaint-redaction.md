# Complaint Redaction Implementation Plan

**Goal:** No complaint file uploads until staff have checked every page with the complainant details covered.

**Architecture:** A pure module decides where boxes go from page text. A browser module turns files into page images and paints the boxes in. A check component sits between choosing a file and the existing upload and AI step.

**Tech Stack:** React 19, pdfjs-dist, pdf-lib, bun test. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-complaint-redaction-design.md`

Branch `fix/complaint-redaction`. Paths are under `apps/rat-complaint-reports/src/`.

## Global Constraints
- Box positions are fractions of the page (0 to 1), measured from the top left.
- Only made-up people in tests: phone numbers use 555-01xx, emails use example.com.
- Buttons are at least 44 px. Boxes work by touch, mouse and keyboard.

## Review Focus
1. A name, phone or email split across two lines, or written with other punctuation or capitals, is still covered.
2. A short or common name ("Li", "Unknown") doesn't cover unrelated words.
3. A file that was skipped before its check, then restored, still needs its check.
4. Boxes drawn before rotating a photo still cover the same spot after.
5. 311 case numbers, block/lot and facility contacts stay readable.

### Task 1: Where the boxes go
Files: `lib/redaction-boxes.ts`, `lib/redaction-boxes.test.ts`
Produces: `TextPiece`, `RedactionBox`, `findRedactionBoxes(pages: TextPiece[][]): { boxes: RedactionBox[][]; labelsFound: boolean }`, `rotateBox(box)`, `FIXED_PDF_BOXES`, `PHOTO_BOX`.
- [x] Tests for the label cells, repeats on later pages, focus lines 1, 2, 4 and 5, and a page with no labels
- [x] Write it; tests pass; commit

### Task 2: Page images and the covered file
Files: `lib/redactComplaintPdf.ts` (rewritten)
Produces: `prepareComplaintFile(file, kind): Promise<PreparedFile>`, `rotatePage(page)`, `buildCoveredFile(prepared, boxes): Promise<{ blob, previewDataUrl }>`, `releasePrepared(prepared)`.
- [x] Write it. `buildCoveredFile` paints every page's boxes and throws if a page has no box list
- [x] Type check; commit

### Task 3: The check, and nothing uploads before it
Files: `components/RedactionCheck.tsx` (new), `components/BatchPdfIntakeQueue.tsx`, `lib/batch-pdf-intake.ts`, its test, `README.md`, `OVERVIEW.md`
- [x] Test: a waiting file is never ready, a restored unchecked file goes back to waiting, and waiting files are picked as next
- [x] Files stop at "Check before upload". Upload is enabled after the last page has been shown
- [x] Docs updated; type check, tests and build pass; commit

### Task 4: Proof in a real browser
- [x] Made-up 5-page PDF, scanned PDF without text, and a sideways photo, run in a browser at phone and desktop size with upload and AI calls stubbed
- [x] The uploaded file has no text layer, and its pixels are black where the details were
- [ ] Fresh reviewer reads the branch; fix what holds up
- [ ] PR opened with `Part of #129`. Ask David before merging or publishing in Zite
