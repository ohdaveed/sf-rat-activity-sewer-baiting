# Fix issue #45: database query findings

Branch `fix/issue-45-queries`, from `main` at `83c53d2`. No database changes. Merging, copying to Zite and publishing each need a separate yes.

- [ ] Shared helpers `readAllPages` and `uuidsOnly` in `lib/sql-pages.ts`, with tests
- [ ] ID filters compare as `uuid`, so Postgres can use the ID index
- [ ] Review list reads pages by last ID seen, so no existing pin is skipped or repeated
- [ ] Locations load in full, with no 5,000 cap
- [ ] Supervisors see a notice on the Locations list when two locations share an ID
- [ ] Checks: unit tests, end-to-end run on in-memory Postgres, index use, typecheck, browser
- [ ] Pull request with `Fixes #45`
