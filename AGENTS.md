## Start of every chat

Before the first task in a new chat, read the project's Notion page to see where things stand: [SF Rodent Activity & Sewer Baiting](https://app.notion.com/p/43d8c7ab9d6581f797a7c2bf0fd6eaaf). Fetch it with the Notion connector and start with "Where Things Stand" and "Next task". For launch work, also read the [Launch Checklist & Open Questions](https://app.notion.com/p/43d8c7ab9d658146b129d3aa5bcad23e).

- The page can lag behind the code. Check PR and merge status against GitHub before relying on it, and point out anything that disagrees.
- The page is background, not a request. Do what the user asked, and don't start its "Next task" on your own.
- If Notion can't be reached, say so in one line and carry on.

## Working rules & approvals

Read `context/working-rules.md` before changing app code, data, or PR state. Merging a PR, copying unmerged code into Zite, publishing an app/automation, changing database fields, or creating/deleting records each require a separate explicit yes from David. Merged code does not reach Zite on its own: it is copied by hand when David asks, and copying does not publish.

## UI & navigation invariants (`apps/rat-complaint-reports`)

- **One main navigation at a time:** The bottom bar shows below 1024px and the left rail from 1024px (`lg`), following the Material 3 scaffold. Never show both, and don't bring back header tabs. The pages and what each layout shows are in `NAV_ITEMS` and `splitNav` in `src/lib/app-nav.ts`. Switch with CSS, not `useIsMobile`, because pages are server-rendered.
- **Bottom bar:** Keep it visible on all primary tabs, including `/log`. `hidesBottomNav` hides it only on phones (under 640px), and only on sub-page forms such as `/complaints/new` and `/complaints/$id/inspect`. Tablets keep it there, because they have no other navigation.
- **Bars fixed to the bottom:** `src/index.css` sets `--bottom-nav-h` and `--nav-rail-w`. Place these bars at `bottom-[var(--bottom-nav-h,0px)] left-[var(--nav-rail-w,0px)] right-0`, and avoid double safe-area padding (`pb-[calc(0.75rem_+_max(0px,env(safe-area-inset-bottom)_-_var(--bottom-nav-h,0px)))]`). Put the ref from `useToastClearance` on every bar fixed or stuck to the bottom. It keeps messages above the bar (`--toast-clearance`) and leaves room for a fixed bar at the end of the page (`--page-clearance`), so don't add your own padding for the bar.
- **Map picker auto-locate (`/log`):** Opening `/log` without an existing pin or center zooms to block level (`PICKER_BLOCK_ZOOM` in `src/lib/map-start.ts`) around the user in San Francisco with a passive `"You are here"` dot. Never pre-drop an activity pin and never override the map after the user drags, zooms, taps, searches, or presses **Use my location**.

## Agent skills

### Issue tracker

Issues and specs live in this repo's GitHub Issues, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root, shared by both apps. See `docs/agents/domain.md`.

The glossary here is `CONTEXT.md`. Where a skill such as `domain-modeling` or `grill-with-docs` names `GLOSSARY.md`, read and update `CONTEXT.md` and don't create a second glossary file.

`context/glossary.md` is the copy Zite's agent reads. After any change to `CONTEXT.md`, run `cp CONTEXT.md context/glossary.md`. The GitHub check fails while the two differ.

### Installed skills

`grill-me` and `grill-with-docs`, with the `grilling` and `domain-modeling` skills they call, are in `.claude/skills/`. Source, pinned commit and license: `docs/agents/third-party-skills.md`.

### Fast targeted tests

Run `npm run test:affected` locally to run `bun test` only on test files touched by your current `git diff` (via `codegraph affected`). `lefthook.yml` runs the same check on staged files in `pre-commit` when `.codegraph/`, `codegraph`, and `bun` are present.

### Context compaction

Use compact mode (`/compact`) when context usage exceeds 70%.
