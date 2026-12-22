# Plan: a level for each sign (`feat/sign-levels`)

Tapping a sign adds it to a list and asks Low, Moderate or High for that sign. One save sends the whole list.

- Stored as JSON text in "Sign Levels" on Activity Areas and Sewer Baiting Requests, e.g. `{"Droppings":"High"}`.
- `activityLevel` stays and is the highest level in the list, worked out on the server. Map, filters and CSV keep using it.
- Pests with no signs (inspection form only) still ask for one overall level.
- Queued offline reports and older open tabs send no sign levels. They are accepted and stored with none.
- `apps/sf-rat-activity-survey` is not touched.

## Tasks

- [x] Add "Sign Levels" to both tables in the live Zite database (2026-12-22, both tables empty)
- [x] `lib/sign-levels.ts` with tests: parse, highest level, missing levels, display text
- [x] Shared sign list control, used by the inspection, activity area and baiting request forms
- [x] Server checks and saving in every place that writes signs, plus offline sync
- [x] Show levels on the complaint page, request details, case file, Pestec email and Pestec form
- [x] Update the spec and app overviews
- [x] Tests and typecheck pass; forms checked at phone and computer widths
- [x] PR #41 open; copied to Zite, not published

Publishing both apps needs the owner's go-ahead.
