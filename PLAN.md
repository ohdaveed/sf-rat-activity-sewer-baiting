# Fix issue #45: database query findings

Branch `fix/issue-45-queries`, from `main` at `83c53d2`. No database changes. Merging, copying to Zite and publishing each need a separate yes.

- [x] Shared helpers `readAllPages` and `uuidsOnly` in `lib/sql-pages.ts`, with tests
- [x] ID filters compare as `uuid`, so Postgres can use the ID index
- [x] Review list reads pages by last ID seen, so no existing pin is skipped or repeated
- [x] Locations load in full, with no 5,000 cap
- [x] Supervisors see a notice on the Locations list when two locations share an ID
- [x] Checks: unit tests, end-to-end run on in-memory Postgres, index use, typecheck, browser
- [x] Pull request with `Fixes #45`

Decisions: ID lists are passed as JSON and turned into an array (`= ANY(ARRAY(SELECT ...::uuid))`). `IN (SELECT ...)` still scanned the whole table in `EXPLAIN`; the array form uses the ID index. The app's own SQL route still needs a check in Zite preview before publishing.
