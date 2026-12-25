# Complaints Desktop UI Refactor

Approved by David in chat on 2026-12-25 (Option A).

## Why
The desktop Complaints screen (`apps/rat-complaint-reports/src/routes/_app/index.tsx`) spreads controls across five clusters, a two-row equal-width filter card, a redundant `"Assigned to you / Active"` table banner, and tall `px-5 py-4` cells. Row checkboxes only render for supervisors and only support reassignment. Tightening the desktop layout into a single-row header, a compact single-row filter toolbar, and denser rows—while opening row selection to all staff with role-gated bulk actions—lets staff and supervisors triage, export, assign, and close complaints above the fold without breaking `DESIGN.md` tokens or 390 px phone usability.

## Goals
- **Page shell & typography:** Scope `<main>` padding on `/` in `apps/rat-complaint-reports/src/routes/_app.tsx` to `max-w-[1440px] mx-auto px-4 pt-4 sm:px-5 sm:py-4` with `space-y-3` in `ReportsPage`. Switch `<h1>Complaints</h1>` to UI sans-serif (`font-sans text-xl font-semibold tracking-tight text-foreground`). Apply `tabular-nums` to all complaint IDs, `311` reference numbers, `Received` dates, and counts.
- **Single-row 3-zone header:** Balance the top bar (`flex flex-wrap items-center justify-between gap-3`) into Left (`Complaints` heading + subtle quiet count chip in `bg-muted text-muted-foreground`, e.g. `2 active` or `5 matching`, with no exception-pill dot), Center (`Mine | All` and `List | Map` segmented toggles, reachable on phones too), and Right (`CSV ▾` dropdown with `Import CSV` and filtered `Export CSV` next to primary `+ New complaint`).
- **Compact single-row desktop filter strip:** Replace the two-row filter card and equal-quarter grid with `flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5` containing a `flex-1 min-w-[240px]` search input (`Search ID, address, ZIP, facility...`, `text-base sm:text-sm`, preserving the phone `Filters (N)` fold `< sm`), content-sized `w-auto` inline-prefix selects (`Status: Active`, `Inspector: All`, `Date: All`, `Sort: Newest`), an inline `Needs Pin` toggle chip, and a conditional `Reset` text link shown only when any filter or sort differs from default.
- **Dense table, consistent dates, `Pestec` empty/tooltip & Option A bulk bar:** Remove the redundant `"Assigned to you / Active"` card subheader (retaining an `sr-only` `aria-live` count summary); tighten desktop cells to `px-3 py-2.5 text-sm leading-tight` while preserving 44 px interactive hit targets and the `< lg` phone card list; format all `Received` dates with a 4-digit year (`formatFullDay`, e.g. `Dec 22, 2026` and `Sep 4, 2024`); render empty `Pestec` cells with a muted `—` and add a brief `title` tooltip on the `Pestec` column header; and enable row + header select-all checkboxes for all staff (`status !== 'Archived'`) driving a slim `{count} selected · Assign · Export · Mark closed` bar when 1+ rows are checked.

## Not doing
- Changing database tables or `zite.schema.json`.
- Altering other routes' `<main>` padding or replacing the `< lg` phone card view with a horizontal-scroll table on 390 px screens.
- Using raw Tailwind `slate-*` palette colors or status-dot `<Badge>` pills for counts (`DESIGN.md` forbids both).

## Rules
- Follow `DESIGN.md` semantic tokens (`text-foreground`, `border-border`, `bg-card`, `bg-muted`, `text-muted-foreground`, `text-link`) and WCAG 2.2 AA (44 px minimum interactive hit targets, visible `focus-visible:ring-2`, `aria-label` on icon/checkbox controls, `aria-sort` on sortable headers).
- **Bulk permissions (Option A, enforced on the server):**
  - **Assign:** Shown only to supervisors; calls `bulkReassignComplaints` (`requireSupervisor`).
  - **Export:** Available to all staff; passes `complaintIds: [...selectedIds]` to `exportFilteredComplaintsCsv` so only selected visible rows export (non-supervisors never receive archived rows; zero complainant PII).
  - **Mark closed:** Available to all staff via a new `bulkCloseComplaints` endpoint; supervisors close any selected non-archived complaint, while technicians close only selected non-archived complaints assigned to them (unassigned or other-inspector complaints are skipped on the server and surfaced clearly in confirmation/toast feedback). Existing `dateClosed` values are preserved via `statusChange('Closed', existing.dateClosed)`.

## Approaches
1. **Option A: All staff get row selection with role-gated actions (`Assign` for supervisors, selected-row `Export` and permission-checked `Mark closed` for all staff) (picked).** Gives technicians bulk export and bulk close on their own caseload while keeping supervisor reassignment and server permission boundaries intact.
2. Option B: Restrict checkboxes and the entire bulk bar (`Assign · Export · Mark closed`) to supervisors only. Simpler permissions, but denies technicians selected-row export and bulk close on their own complaints.

## Left to the builder
Exact helper names in `queue-triage.ts`, inline select wrapper markup so native `<select>` menus remain accessible across desktop and mobile, and test fixture IDs.
