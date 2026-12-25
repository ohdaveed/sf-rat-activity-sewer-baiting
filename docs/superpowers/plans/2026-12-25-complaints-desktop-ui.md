# Complaints Desktop UI Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the Complaints screen into a compact, operations-grade desktop layout with a 3-zone single-row header, a single-row content-sized filter strip, denser 4-digit-year table rows, and an all-staff contextual bulk bar (`{count} selected · Assign · Export · Mark closed`) while preserving SF.gov `DESIGN.md` tokens, WCAG 2.2 AA accessibility, and 390 px phone usability.

**Architecture:** Pure queue state, dirty-filter/sort detection, count-chip wording, and bulk-close planning live in `apps/rat-complaint-reports/src/lib/queue-triage.ts` with unit tests. Server enforcement lives in `reports.functions.ts` (`bulkCloseComplaints` using `statusChange` and `isAssignedTo`/`isSupervisor`) and `complaints-csv.server.ts` / `complaints-csv.functions.ts` (optional `complaintIds` on `exportFilteredComplaintsCsv`, filtering out archived rows for non-supervisors). `routes/_app.tsx` scopes tighter `<main>` padding to `/`, and `routes/_app/index.tsx` implements the 3-zone header, compact single-row filter toolbar, slim bulk bar, and tightened desktop table while keeping the `< lg` phone card list intact.

**Tech Stack:** TypeScript, React, TanStack Router & Query, Zod, Tailwind CSS (`DESIGN.md` tokens), Radix `DropdownMenu` / `AlertDialog` / `Checkbox`, `bun test`, Playwright verification via `vite.local.config.ts`.

**Spec:** `docs/superpowers/specs/2026-12-25-complaints-desktop-ui-design.md`

## Global Constraints

- Semantic SF.gov tokens only (`text-foreground`, `border-border`, `bg-card`, `bg-muted`, `text-muted-foreground`, `text-link`) — never raw hex values or Tailwind `slate-*` palette classes (`DESIGN.md`).
- Counts are never exception `<Badge>` pills with dots (`DESIGN.md`); the header count uses a quiet `bg-muted text-muted-foreground` chip.
- Interactive controls keep >= 44 px tap/click hit areas (`h-11`, `min-h-11`, or 44 px hit wrapper), visible `focus-visible:ring-2`, `aria-label` on icon/checkbox controls, and `text-base sm:text-sm` on form inputs/selects to prevent iOS Safari auto-zoom.
- `tabular-nums` on all complaint IDs, `311` case numbers, `Received` dates (`formatFullDay`, e.g. `Dec 22, 2026` and `Sep 4, 2024`), and counts.
- Every permission is enforced on the server (`access.server.ts`): `bulkReassignComplaints` requires supervisor; `bulkCloseComplaints` allows supervisors on any non-archived complaint and technicians only on non-archived complaints assigned to `user.id`; `exportFilteredComplaintsCsv` with `complaintIds` strips archived records for non-supervisors and exports zero complainant PII.
- Preserve 390 px phone layout (`< lg` card list, mobile `Filters (N)` fold `< sm`, and `List | Map` reachable on phones after removing the table subheader).

## Review Focus

1. **Technician selects mixed rows on `All` view and clicks `Mark closed`:** `planBulkClose` must skip complaints not assigned to that technician (`skippedUnauthorizedIds`) and the UI must disable `Mark closed` (with explanatory text) when zero selected rows are editable by the signed-in user, or note skipped rows when some are editable. (Tasks 1, 2, 3)
2. **Selected-row CSV export with archived or duplicate IDs:** `exportFilteredComplaintsServer` with `complaintIds` must deduplicate IDs, preserve selection order, and omit `archived: true` rows when the caller is not a supervisor. (Task 2)
3. **Bulk-closing an already-closed complaint:** `planBulkClose` must skip rows whose `status` is already `'Closed'` (or preserve existing `dateClosed` via `statusChange('Closed', record.dateClosed)`) so historical close dates are never overwritten with today. (Task 1)
4. **`Reset` link when only `Sort` changed from `Newest`:** `hasDirtyQueueControls` must detect non-default sort (`sortBy !== 'dateReceived' || sortDir !== 'desc'`) in addition to `hasActiveQueueFilters`, and `Reset` must restore default sort as well as filters. (Tasks 1, 3)
5. **Mobile `List | Map` toggle after removing the table subheader:** Previously `sm:hidden` `viewToggle` lived inside the removed table subheader; keeping `List | Map` in the header bar across widths ensures 390 px phone users can still switch between List and Map. (Task 3)

---

### Task 1: Pure helpers for bulk-close planning, dirty-state reset, and count/sort labels

**Files:**
- Modify: `apps/rat-complaint-reports/src/lib/queue-triage.ts`
- Test: `apps/rat-complaint-reports/src/lib/queue-triage.test.ts`

**Interfaces:**
- Consumes: `statusChange` (`./complaint-status.server` pattern — pure `dateClosed || today` rule), `isAssignedTo` (`assignedInspector` array/string normalization).
- Produces (in `apps/rat-complaint-reports/src/lib/queue-triage.ts`):
```ts
export const BULK_CLOSE_MAX = 100;

export const QUEUE_DATE_SHORT_LABELS: Record<QueueDateRange, string> = {
  all: 'All',
  '30': 'Last 30d',
  '90': 'Last 90d',
  '180': 'Last 6mo',
  '365': 'Last 12mo',
};

export type BulkCloseCandidate = {
  id: string;
  archived?: boolean | null;
  status?: string | null;
  dateClosed?: string | null;
  assignedInspector?: string | string[] | null;
};

export type BulkClosePlan = {
  updates: Array<{ id: string; patch: { status: 'Closed'; dateClosed: string } }>;
  skippedArchivedIds: string[];
  skippedAlreadyClosedIds: string[];
  skippedUnauthorizedIds: string[];
  missingIds: string[];
};

export function canUserCloseComplaint(
  complaint: Pick<BulkCloseCandidate, 'archived' | 'assignedInspector'>,
  caller: { userId: string; isSupervisor: boolean },
): boolean;

export function planBulkClose(
  requestedIds: readonly string[],
  existingRecords: readonly BulkCloseCandidate[],
  caller: { userId: string; isSupervisor: boolean },
  today: string,
): BulkClosePlan;

export function hasDirtyQueueControls(input: {
  q: string;
  status: string;
  inspectorId?: string;
  dateRange?: QueueDateRange;
  needsPinOnly?: boolean;
  activeSort: ResolvedQueueSort;
}): boolean;

export function formatQueueCountPill(total: number, status: string): string;
```

- [ ] **Step 1: Write the failing unit tests in `apps/rat-complaint-reports/src/lib/queue-triage.test.ts`**

Add tests covering:
- `planBulkClose` for a supervisor: closes `Open` / `Request Sent` rows with `dateClosed: record.dateClosed || today`, skips `archived: true` (`skippedArchivedIds`), skips `status === 'Closed'` (`skippedAlreadyClosedIds`), records missing IDs (`missingIds`), and deduplicates requested IDs.
- `planBulkClose` & `canUserCloseComplaint` for a technician (`isSupervisor: false`): closes only active non-closed rows where `assignedInspector` includes `caller.userId`, and puts unassigned or other-inspector rows in `skippedUnauthorizedIds`.
- `hasDirtyQueueControls`: returns `false` on `{ q: '', status: 'Active', dateRange: 'all', needsPinOnly: false, activeSort: { sortBy: 'dateReceived', sortDir: 'desc' } }`, and `true` when `activeSort` is `{ sortBy: 'dateReceived', sortDir: 'asc' }` or `{ sortBy: 'complaintId', sortDir: 'asc' }` even if all filters are default.
- `formatQueueCountPill`: returns `'2 active'` for `(2, 'Active')`, `'0 active'` for `(0, 'Active')`, `'5 open'` for `(5, 'Open')`, `'3 closed'` for `(3, 'Closed')`, and `'4 matching'` for composite/other statuses (`'Needs attention'`, `'Active and closed'`, `'Inspected'`, `'No Activity'`, `'Request Sent'`, `'Archived'`).

- [ ] **Step 2: Run the unit test file to verify it fails**

Run: `export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH" && bun test apps/rat-complaint-reports/src/lib/queue-triage.test.ts`
Expected: FAIL (`planBulkClose` / `hasDirtyQueueControls` / `formatQueueCountPill` not exported).

- [ ] **Step 3: Implement the new helpers in `apps/rat-complaint-reports/src/lib/queue-triage.ts`**

Implement `BULK_CLOSE_MAX`, `QUEUE_DATE_SHORT_LABELS`, `canUserCloseComplaint`, `planBulkClose`, `hasDirtyQueueControls`, and `formatQueueCountPill` to the exact signatures and assertions above.

- [ ] **Step 4: Run the unit tests to verify they pass**

Run: `export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH" && bun test apps/rat-complaint-reports/src/lib/queue-triage.test.ts`
Expected: PASS (0 failures).

- [ ] **Step 5: Commit**

```bash
git add apps/rat-complaint-reports/src/lib/queue-triage.ts apps/rat-complaint-reports/src/lib/queue-triage.test.ts
git commit -m "feat(complaints): add bulk-close planner and compact queue helpers"
```

---

### Task 2: Server endpoints for `bulkCloseComplaints` and selected-row CSV export

**Files:**
- Modify: `apps/rat-complaint-reports/src/lib/complaints-csv.server.ts`
- Modify: `apps/rat-complaint-reports/src/lib/complaints-csv.functions.ts`
- Modify: `apps/rat-complaint-reports/src/lib/reports.functions.ts`
- Test: `apps/rat-complaint-reports/src/lib/complaints-csv.server.test.ts`

**Interfaces:**
- Consumes: `BULK_CLOSE_MAX`, `dedupeComplaintIds`, `planBulkClose` (`./queue-triage`).
- Produces:
  - In `complaints-csv.server.ts`:
    `exportFilteredComplaintsServer(user: { id: string; email: string }, query: Omit<QueueQuery, 'userId' | 'page'> & { complaintIds?: readonly string[] }): Promise<{ csv: string; count: number; truncated: boolean }>`
    When `query.complaintIds` is provided and non-empty, deduplicate IDs (capped at `5_000`), skip `findAllQueueIds`, load matching records via `SAFE_EXPORT_FIELDS`, filter out `r.archived` when `!supervisor`, and return rows in the requested `complaintIds` order.
  - In `complaints-csv.functions.ts`:
    Add `complaintIds: z.array(z.string().trim().min(1)).min(1).max(500).optional()` to `exportFilteredComplaintsCsv` validator.
  - In `reports.functions.ts`:
    ```ts
    export const bulkCloseComplaints = signedInFn({
      method: 'POST',
      description: 'Marks selected complaints Closed (supervisors: any active; technicians: own assigned active)',
    })
      .validator(z.object({
        complaintIds: z.array(z.string().trim().min(1)).min(1).max(BULK_CLOSE_MAX),
      }))
      .handler(async ({ data, context }) => { ... })
    // Returns: { updatedCount: number; skippedArchivedCount: number; skippedAlreadyClosedCount: number; skippedUnauthorizedCount: number }
    ```

- [ ] **Step 1: Write failing tests in `apps/rat-complaint-reports/src/lib/complaints-csv.server.test.ts`**

Extend the mock `findAll` helper in `complaints-csv.server.test.ts` to support `{ filters: { id: { in: [...] } } }` and add `describe('exporting selected complaints to CSV', ...)`:
- Exports only the requested `complaintIds` in selection order with zero PII fields.
- Strips `archived: true` complaints when called by a non-supervisor (`tech@sfdph.org`), while keeping them when called by a supervisor (`lead@sfdph.org`).

- [ ] **Step 2: Run the server CSV test to verify it fails**

Run: `export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH" && bun test apps/rat-complaint-reports/src/lib/complaints-csv.server.test.ts`
Expected: FAIL (`complaintIds` ignored or `findAllQueueIds` called instead).

- [ ] **Step 3: Implement selected-IDs CSV export and `bulkCloseComplaints`**

1. Update `exportFilteredComplaintsServer` in `apps/rat-complaint-reports/src/lib/complaints-csv.server.ts` and `exportFilteredComplaintsCsv` in `apps/rat-complaint-reports/src/lib/complaints-csv.functions.ts` to accept optional `complaintIds`.
2. Add `bulkCloseComplaints` in `apps/rat-complaint-reports/src/lib/reports.functions.ts` using `isSupervisor(context.user.email)`, `zite.complaints.findAll({ filters: { id: { in: uniqueIds } }, fields: ['archived', 'status', 'dateClosed', 'assignedInspector'], limit: uniqueIds.length })`, and `planBulkClose(uniqueIds, records, { userId: context.user.id, isSupervisor: supervisor }, sfToday())`, updating in batches of 10. If `plan.updates.length === 0 && plan.skippedUnauthorizedIds.length > 0 && !supervisor`, return counts cleanly so the UI can toast why zero rows closed (or throw `FORBIDDEN` if every requested row was unauthorized — choose returning `{ updatedCount, skippedArchivedCount, skippedAlreadyClosedCount, skippedUnauthorizedCount }` consistently, matching `bulkReassignComplaints`).

- [ ] **Step 4: Run unit tests and typecheck**

Run: `export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH" && bun test apps/rat-complaint-reports/src/lib/complaints-csv.server.test.ts apps/rat-complaint-reports/src/lib/queue-triage.test.ts && npm run typecheck`
Expected: PASS and `zitejs check` exits 0.

- [ ] **Step 5: Commit**

```bash
git add apps/rat-complaint-reports/src/lib/complaints-csv.server.ts apps/rat-complaint-reports/src/lib/complaints-csv.functions.ts apps/rat-complaint-reports/src/lib/complaints-csv.server.test.ts apps/rat-complaint-reports/src/lib/reports.functions.ts
git commit -m "feat(complaints): add bulk close endpoint and selected-row CSV export"
```

---

### Task 3: Refactor `_app.tsx` shell spacing and `routes/_app/index.tsx` desktop UI

**Files:**
- Modify: `apps/rat-complaint-reports/src/routes/_app.tsx`
- Modify: `apps/rat-complaint-reports/src/routes/_app/index.tsx`

**Interfaces:**
- Consumes: `bulkCloseComplaints` (`../../lib/reports.functions`), `exportFilteredComplaintsCsv` with `complaintIds` (`../../lib/complaints-csv.functions`), `canUserCloseComplaint`, `formatQueueCountPill`, `hasDirtyQueueControls`, `QUEUE_DATE_SHORT_LABELS` (`../../lib/queue-triage`), `formatFullDay` (`../../lib/dates`).

- [ ] **Step 1: Scope compact `<main>` spacing on `/` in `apps/rat-complaint-reports/src/routes/_app.tsx`**

In `AppLayout` (`_app.tsx`), detect `const isComplaintsQueue = pathname === '/';` and apply `sm:px-5 sm:py-4` on `/` while keeping `sm:px-8 sm:py-9` on all other routes (and keeping mobile `px-4 pt-4 pb-[calc(1.75rem_+_var(--bottom-nav-h,0px))] sm:pb-4` on `/`).

- [ ] **Step 2: Refactor `ComplaintsPage` and `ReportsPage` in `apps/rat-complaint-reports/src/routes/_app/index.tsx`**

Apply all four spec sections while preserving every existing query, URL search param, error/empty state, demo/delivery banner, and `< lg` phone card list:
1. **Page shell & typography:**
   - Outer wrapper: `space-y-3`.
   - Heading: `<h1 className="font-sans text-xl font-semibold tracking-tight text-foreground">Complaints</h1>`.
   - `tabular-nums` on complaint IDs, `311` case numbers, `Received` dates, header count pill, bulk count, and pagination text.
2. **Header bar (single row, 3 zones):**
   - `flex flex-wrap items-center justify-between gap-3`
   - **Left:** `Complaints` `<h1>` + subtle count pill (`!loading && !error` → `<span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">{formatQueueCountPill(total, status)}</span>`).
   - **Center:** Grouped `Mine | All` and `List | Map` segmented toggles (`flex flex-wrap items-center gap-2`), visible on both desktop and mobile so Map view stays reachable without the old table subheader.
   - **Right:** `CSV ▾` `DropdownMenu` (`Import CSV`, `Export CSV` for all filtered rows) next to primary `+ New complaint` (`<Plus />` or `New complaint` with `+`).
3. **Filter strip (compact single row on desktop):**
   - `<section aria-label="Filter complaints" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5">`
   - **Search input:** `relative min-w-[160px] flex-1 sm:min-w-[240px]` with `placeholder="Search ID, address, ZIP, facility..."`, `text-base sm:text-sm`, and mobile `Filters (N)` toggle button (`sm:hidden`).
   - **Content-sized inline-prefix selects (`w-auto` on `sm+`, full-width when folded open on `< sm`):**
     - `Status: {label}` (default `Active`)
     - `Inspector: {All | name}` (default `All`)
     - `Date: {QUEUE_DATE_SHORT_LABELS[dateRange]}` (default `All`, options retain full labels in dropdown)
     - `Sort: {Newest | Oldest | ID A–Z | ...}` (default `Newest` for `dateReceived:desc`)
     Each select keeps `h-11` (`44px`), `text-base sm:text-sm`, accessible `aria-label`, and `focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2`.
   - **Needs Pin toggle:** Compact inline toggle chip (`Needs Pin`, `aria-pressed={needsPinOnly}`, `h-11 px-3 text-sm font-medium`).
   - **Dirty `Reset` link:** Rendered only when `hasDirtyQueueControls` is `true` (`<button type="button" onClick={resetAll} className="inline-flex h-11 items-center px-2 text-sm font-medium text-link underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">Reset</button>`), clearing search, filters, and custom sort.
4. **Table density, Option A bulk bar, 4-digit dates & `Pestec` column:**
   - Remove the `"Assigned to you / Active"` card subheader above the table; keep an `<p aria-live="polite" className="sr-only">...</p>` status announcement inside the card.
   - Enable selection whenever `status !== 'Archived' && !mapFilters` for **all staff** (`selectablePageIds = canSelectRows ? reports.filter(r => !r.archived).map(r => r.id) : []`).
   - Render slim contextual bulk-action bar (`{selectedCount} selected · Assign · Export · Mark closed` + `Clear`) only when `selectedCount > 0 && !mapFilters`:
     - `tabular-nums` on `{selectedCount} selected`.
     - `Assign` (rendered only when `isSupervisor`): `DropdownMenu` listing team inspectors (`(member.name || member.email)`), selecting one sets `targetInspectorId` and opens the existing reassign confirmation `AlertDialog`.
     - `Export`: calls `exportFilteredComplaintsCsv` with `complaintIds: [...selectedIds]` and saves `sf-rodent-complaints-selected`.
     - `Mark closed`: disabled when zero selected rows satisfy `canUserCloseComplaint(row, { userId, isSupervisor })` (with `title` explaining why); otherwise opens a close confirmation `AlertDialog` (noting any selected rows that will be skipped because they are already closed or assigned to another inspector) and runs `bulkCloseComplaints`.
   - Tighten desktop table headers and cells to `px-3 py-2.5 text-sm leading-tight` (keeping 44 px hit targets on checkboxes and sort header buttons).
   - Format `Received` dates in both desktop table and `< lg` mobile list with `formatFullDay(report.dateReceived)` + `tabular-nums` (`—` when empty on desktop, `No date` on mobile).
   - Add `title="Pestec baiting request status and reports waiting for review"` on the `Pestec` `<th>` and render `<span className="text-muted-foreground">—</span>` when `report.pestec` is empty.

- [ ] **Step 3: Run tests, typecheck, and production build**

Run:
```bash
export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH"
bun test apps automations packages && npm run typecheck && (cd apps/rat-complaint-reports && npx vite build)
```
Expected: All unit tests pass, `zitejs check` passes with 0 errors, and `vite build` succeeds.

- [ ] **Step 4: Verify live UI in Playwright across desktop (1440×900) and phone (390×844) + run `antislop` review**

Render the refactored `ReportsPage` / app in headless Chromium at `1440×900` and `390×844` with realistic mock records (including `2026` and `2024` dates, empty and populated `Pestec` cells, dirty filters showing `Reset`, and 2 selected rows showing the `{count} selected · Assign · Export · Mark closed` bar), verify computed font family (`Roboto Flex` sans-serif on `h1`, `tabular-nums`), zero horizontal overflow at `390px` and `1440px`, clean console, and inspect screenshots. Run `antislop` (`antislop-ui`, `antislop-layoutmobile`, `antislop-code`) checks.

- [ ] **Step 5: Commit**

```bash
git add apps/rat-complaint-reports/src/routes/_app.tsx apps/rat-complaint-reports/src/routes/_app/index.tsx
git commit -m "feat(complaints): tighten desktop layout, filter strip, and bulk actions"
```
