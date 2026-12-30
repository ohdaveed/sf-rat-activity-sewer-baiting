# Live data gets its own database

On 2026-12-29 David decided that the current Zite database is staging and that a new database will be built for live data. Demo and test records stay in staging, and the live database starts empty. This replaces the plan in [ADR 0001](0001-go-live-starts-with-no-records.md) to clear the one database before go-live.

## Consequences

- Demo records can stay, and staging can be used for practice and previews after go-live.
- Email test mode stays on in staging for good. It is off only in the live setup.
- The live database is a second Zite workspace with its own copy of both apps (and, until they were removed on 2026-12-30, both scheduled emails), because a Zite workspace is one database plus the apps built on it. Zite can duplicate a workspace without its records.
- One repo serves both. The app IDs written into the code have to move to one file that differs in each workspace.
- Code and field changes go to staging first, then to live.
- The steps are in `docs/superpowers/plans/2026-12-29-live-database.md`.
- A change to tables or fields has to be made in both databases, or the code will not match one of them.
