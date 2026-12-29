# Live data gets its own database

On 2026-12-29 David decided that the current Zite database is staging and that a new database will be built for live data. Demo and test records stay in staging, and the live database starts empty. This replaces the plan in [ADR 0001](0001-go-live-starts-with-no-records.md) to clear the one database before go-live.

## Consequences

- Demo records can stay, and staging can be used for practice and previews after go-live.
- Email test mode stays on in staging for good. It is off only in the live setup.
- A Zite workspace is a database plus the apps built on it, and both share one ID. So the live database probably needs its own workspace, with its own copy of both apps and both scheduled emails. This is not confirmed with Zite yet.
- The repo points at one workspace today: `zite.config.json`, `zite.schema.json` (its table and field IDs) and `.github/workflows/copy-to-zite.yml`. How one repo serves two workspaces is still to be decided.
- Records, Settings, connections and secrets do not come with the code. `PLAN.md`, Task 8, Step 3b lists what to set up.
- A change to tables or fields has to be made in both databases, or the code will not match one of them.
