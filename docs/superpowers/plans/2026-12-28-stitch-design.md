# Build the rest of the Stitch design (issue #225)

Branch `feat/stitch-design`, from `main` at `1c063d7`. David asked for all of #225 on 2026-12-28.

## Decisions

- The navigation merged in #223 stays. Stitch's tablet rail and desktop drawer are not built.
- No email test mode switch in Settings. `context/working-rules.md` says test mode stays on until David turns it off.
- The monthly summary shows amounts in the unit the technician recorded. Stitch converts to ounces, but nobody has checked the label weights that needs.
- Text boxes are left to #221.
- No database fields change.

## Tasks

- [ ] Sync `.stitch/` from the live project
- [ ] Shared parts: button, tabs, checkbox, radio, switch, dialog, toasts, select, progress, table, filter chip
- [ ] Remove the corner classes on pages that would undo the new button shape
- [ ] PUR Log: technician and date filters, and entered progress
- [ ] PUR Log: table view with copy and bulk mark
- [ ] PUR Log: monthly summary
- [ ] Review: progress bar
- [ ] `DESIGN.md`, `CHANGELOG.md` and the app overview
- [ ] Tests, type check, builds of every app, and a browser check at 390, 744 and 1280px
