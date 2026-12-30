# Waiting Work Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supervisors see and are emailed what is waiting, and the follow-up warnings can be trusted (#121, #124).

**Architecture:** Pure counting rules in `lib/attention.ts`, database reads in `lib/attention.server.ts`. The Review count, the complaint queue and a new weekday automation all use them.

**Tech Stack:** TypeScript, React, TanStack Query, Zod, Zite, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-24-go-live-gaps-design.md`, section 1

## Global Constraints
- Paths are under `apps/rat-complaint-reports/src/` unless they start with `automations/`.
- Email goes only through `sendOutgoingEmail`. It carries counts and links, never complaint details, addresses or names.
- Touch targets are at least 44 px (`h-11`). A count is never shown by color alone.
- Changing the live database, creating the automation in Zite, merging and publishing each need David's yes.
- The dashboard fixes this builds on merged in #127: the Overdue and Not confirmed filters on the Requests page, and `pestecLateWord` in `pestec-timing.ts`.
- Add a plain-language line to `CHANGELOG.md` in each task.

## Review Focus
1. A request that is both overdue and not confirmed is on both lines, but counts once in the total (Tasks 1 and 3).
2. A closed request never counts, however old (Task 1).
3. Several pins at one location count as one thing to review (Task 1).
4. Nobody on the Daily summary list still reaches every supervisor (Task 3).
5. A technician can't clear a follow-up flag, even from an old page (Task 5).

---

### Task 1: Count what is waiting

**Files:** Create `lib/attention.ts`, `lib/attention.server.ts`. Test `lib/attention.test.ts`.

**Interfaces:**
- Consumes: `pestecTiming` (`pestec-timing.ts`), `waitsForReview` (`activity-groups.ts`), `loadReviewSpots()` (`activity-spots.server.ts`), `loadTreatmentFailures()` (`treatment-failures.server.ts`).
- Produces, in `lib/attention.ts`:
```ts
export type SentRequest = { sentToPestecAt: string; emailFirstOpenedAt: string; acknowledgedAt: string; pestecStatus: string; firstVisitDay: string; hasComplaint: boolean };
/** `late` counts a request once when it is overdue, not confirmed or both. */
export type RequestCounts = { overdue: number; notConfirmed: number; late: number; couldNotTreat: number; withoutComplaint: number };
export function countRequests(rows: readonly SentRequest[], now: Date): RequestCounts;
export function countToReview(spots: ReadonlyArray<Parameters<typeof waitsForReview>[0] & { locationRecordId: string }>): number;
export type WaitingCounts = { toReview: number; failures: number } & Omit<RequestCounts, 'withoutComplaint'>;
```
- Produces, in `lib/attention.server.ts`: `loadRequestCounts(now?: Date): Promise<RequestCounts>`, `loadReviewCount(): Promise<{ toReview: number; failures: number }>`, `loadWaitingCounts(now?: Date): Promise<WaitingCounts>`.

- [ ] **Step 1: Write the failing test**
```ts
const now = new Date('2026-12-24T18:00:00Z');
const row = (extra = {}) => ({ sentToPestecAt: '2026-12-23T18:00:00Z', emailFirstOpenedAt: '', acknowledgedAt: '', pestecStatus: 'Awaiting Pestec', firstVisitDay: '', hasComplaint: true, ...extra });
const old = '2026-12-01T18:00:00Z';
const zero = { overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0, withoutComplaint: 0 };
it('counts a request that is both on both lines, and once as late', () => expect(countRequests([row({ sentToPestecAt: old })], now)).toEqual({ ...zero, overdue: 1, notConfirmed: 1, late: 1 }));
it('tells the two apart', () => {
  expect(countRequests([row({ sentToPestecAt: old, acknowledgedAt: old })], now)).toEqual({ ...zero, overdue: 1, late: 1 });
  expect(countRequests([row({ sentToPestecAt: '2026-12-17T18:00:00Z' })], now)).toEqual({ ...zero, notConfirmed: 1, late: 1 });
});
it('ignores new, treated and closed requests', () => expect(countRequests([row(), row({ sentToPestecAt: old, pestecStatus: 'Treated', firstVisitDay: '2026-12-05' }), row({ sentToPestecAt: old, pestecStatus: 'Closed' })], now)).toEqual(zero));
it('counts late, failed and part-done requests that have no complaint', () => expect(countRequests([
  row({ sentToPestecAt: old, hasComplaint: false }),
  row({ pestecStatus: 'Could not treat', firstVisitDay: '2026-12-24', hasComplaint: false }),
  row({ pestecStatus: 'Responded', firstVisitDay: '2026-12-24', hasComplaint: false }),
], now)).toEqual({ overdue: 1, notConfirmed: 1, late: 1, couldNotTreat: 1, withoutComplaint: 3 }));
const spot = (extra = {}) => ({ state: 'unsent' as const, treatmentPoint: 'Catch basin', coveredBy: null, pests: ['Rats'], signs: [], otherActivity: '', locationRecordId: 'l1', ...extra });
it('counts a location once and each pin with no location', () => expect(countToReview([spot(), spot(), spot({ locationRecordId: '' }), spot({ locationRecordId: '' }), spot({ locationRecordId: 'l2', state: 'sent' })])).toBe(3));
```
- [ ] **Step 2:** Run `bun test apps/rat-complaint-reports/src/lib/attention.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement both files.** In `countRequests`, `overdue` and `notConfirmed` come from `pestecTiming`'s `overdue` and `acknowledgementLate`. `loadRequestCounts` is one query over `SewerBaitingRequests` where `sentToPestecAt` is set and the status isn't `Treated` or `Closed`. Copy the visit join from `pestec-dashboard.server.ts`. `hasComplaint` is true only for a complaint that isn't archived. `failures` counts `status === 'Waiting' && stillFailure`.
- [ ] **Step 4:** Run the test again. Expected: PASS.
- [ ] **Step 5:** Commit: `Count what is waiting for supervisors`.

### Task 2: Show the count on Review

**Files:** Modify `lib/activity-review.functions.ts`, `routes/_app.tsx`. Create `components/WaitingCount.tsx`. Test `lib/attention.test.ts`.

**Interfaces:**
- Consumes: `loadReviewCount()`.
- Produces: `getReviewCount` (GET, supervisors only) returning `{ count: number }`, which is `toReview + failures`; `countLabel(count: number): string` in `lib/attention.ts`; `<WaitingCount count={number} />`.

- [ ] **Step 1: Write the failing test**
```ts
it('keeps the label short', () => expect([0, 1, 99, 100].map(countLabel)).toEqual(['', '1', '99', '99+']));
```
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3: Implement.** `WaitingCount` shows `countLabel` with `aria-hidden`, plus screen-reader text " (N waiting)". It renders nothing at 0. In `_app.tsx`, query key `['review', 'count']`, `enabled` for supervisors only, `staleTime: 60_000`. Existing actions already refresh every key starting with `review`. Show it on Review in the top bar, on **More** in the phone bar, and on Review inside More. If the query fails, show no count.
- [ ] **Step 4:** Run the test, then `npm run typecheck`. Expected: both pass.
- [ ] **Step 5:** With Playwright, check 390 px and 1280 px widths as a supervisor and as a technician. A technician sees no count and makes no request for it.
- [ ] **Step 6:** Commit: `Show how much is waiting on Review`.

### Task 3: Weekday morning email

**Files:**
- Create `lib/waiting-email.ts`, `automations/weekday-waiting-summary/` (same files as `automations/monthly-sf-pesticide-report/`, without `applications.ts`).
- Modify `lib/pestec-staff.server.ts` (`DPH_CONTACT_TYPES`), `lib/pestec-staff.functions.ts` (`removeDphContact`), `components/PestecSettings.tsx`, `lib/attention.server.ts`, `lib/email-samples.ts`, `zite.schema.json` (exported from Zite).
- Test `lib/waiting-email.test.ts`.

**Interfaces:**
- Consumes: `WaitingCounts`, `loadWaitingCounts`, `emailPage` and `infoGrid` (`email-layout.ts`), `APP_URL`.
- Produces: `waitingEmail(counts: WaitingCounts, day: string): { subject: string; html: string } | null`; `summaryRecipients(listed: readonly string[], supervisors: readonly string[]): string[]`, both in `lib/waiting-email.ts`; `loadSummaryRecipients(): Promise<string[]>` in `lib/attention.server.ts`.

- [ ] **Step 1:** With David's yes, add the **Daily summary** choice to Recipient Type in Zite and export the schema.
- [ ] **Step 2: Write the failing test**
```ts
const none = { toReview: 0, failures: 0, overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0 };
it('is not sent when nothing is waiting', () => expect(waitingEmail(none, '2026-12-24')).toBeNull());
it('lists only what is waiting, with links', () => {
  const email = waitingEmail({ ...none, toReview: 1, overdue: 2, notConfirmed: 1, late: 2 }, '2026-12-24')!;
  expect(email.subject).toBe('3 items waiting – SF Vector Activity and Treatment Tracker');
  expect(email.html).toContain(`${APP_URL}/review`);
  expect(email.html).toContain(`${APP_URL}/baiting-requests?pestecStatus=Overdue`);
  expect(email.html).toContain(`${APP_URL}/baiting-requests?pestecStatus=Not%20confirmed`);
  expect(email.html).not.toContain('Pestec could not treat');
});
it('says item for one', () => expect(waitingEmail({ ...none, failures: 1 }, '2026-12-24')!.subject).toBe('1 item waiting – SF Vector Activity and Treatment Tracker'));
it('falls back to every supervisor and drops repeats', () => {
  expect(summaryRecipients([], ['A@sfdph.org ', 'a@sfdph.org', 'b@sfdph.org'])).toEqual(['a@sfdph.org', 'b@sfdph.org']);
  expect(summaryRecipients(['c@sfdph.org'], ['a@sfdph.org'])).toEqual(['c@sfdph.org']);
});
```
- [ ] **Step 3:** Run it. Expected: FAIL.
- [ ] **Step 4: Implement the email and recipients.** Labels: "Activity to review" (`/review`), "Treatment failures to send" (`/review#treatment-failures`), "Overdue: no report after 14 days" (`/baiting-requests?pestecStatus=Overdue`), "Not confirmed by Pestec" (`/baiting-requests?pestecStatus=Not%20confirmed`), "Pestec could not treat" (`/baiting-requests?pestecStatus=Could%20not%20treat`). The subject total is `toReview + failures + late + couldNotTreat`. Add it to `SAMPLE_IDS` as `waiting-summary`, sent to Staff.
- [ ] **Step 5: Add the Settings list.** Title **Daily summary**. Description: "Who gets the weekday morning email about waiting work. Add one person who checks each day and one backup." Empty text: "No address set. Every supervisor gets it." Let `removeDphContact` remove this type too; it accepts only mosquito alerts now.
- [ ] **Step 6: Add the automation.** With David's yes, create it in Zite to get its own `id` for `zite.config.json`. Don't copy the monthly report's id. Schedule: `{ type: 'schedule', frequency: 'weekly', daysOfWeek: ['mon', 'tue', 'wed', 'thu', 'fri'], times: ['07:30'], timezone: 'America/Los_Angeles' }`. Send inside `step.run`, throw if `success` is false, and use the key `waiting-summary-${day}`. Return without sending when `waitingEmail` is null.
- [ ] **Step 7:** Run in parallel: `bun test apps automations packages`, `npm run typecheck`, and `npx vite build` in `automations/weekday-waiting-summary` and `apps/rat-complaint-reports`. Expected: all pass.
- [ ] **Step 8:** Run the automation once in Zite while test mode is on. Expected: one "[Test]" email at the test address, with each count matching the page its link opens. This also proves that `loadReviewSpots`, which lists app users, works outside the app.
- [ ] **Step 9:** Commit: `Email supervisors each weekday when work is waiting`.

### Task 4: Needs attention names what it leaves out

**Files:** Modify `lib/pestec-dashboard.functions.ts`, `routes/_app/index.tsx`. Test `lib/attention.test.ts`.

**Interfaces:**
- Consumes: `loadRequestCounts()`.
- Produces: `getRequestsWithoutComplaint` (GET, signed in) returning `{ count: number }`; `withoutComplaintText(count: number): string` in `lib/attention.ts`.

- [ ] **Step 1: Write the failing test**
```ts
it('names requests the queue cannot show', () => {
  expect(withoutComplaintText(0)).toBe('');
  expect(withoutComplaintText(1)).toBe('1 request with no complaint also needs attention.');
  expect(withoutComplaintText(3)).toBe('3 requests with no complaint also need attention.');
});
```
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Fetch only while the status filter is **Needs attention**. Show the text above the list, including when the list is empty, with a **See Pestec results** link to `/pestec`.
- [ ] **Step 4: Finish the late words.** #127 left the Location page showing "Awaiting Pestec" for late requests. Use `pestecLateWord` there (`components/LocationDetail.tsx` and the query behind it), with Overdue winning when both apply.
- [ ] **Step 5:** Run the test and `npm run typecheck`. Expected: pass.
- [ ] **Step 6:** Commit: `Say when requests without a complaint need attention`.

### Task 5: Follow-up button, and mosquito warnings that clear

**Files:** Create `lib/visit-review.ts`. Modify `lib/pestec-staff.functions.ts`, `lib/pestec-staff.server.ts` (`toPestecVisitView`), `lib/pestec-dashboard.server.ts`, `lib/pestec-dashboard.types.ts`, `lib/queue-pestec.server.ts`, `components/PestecDashboard.tsx`, `components/PestecResponses.tsx`, `components/complaint-attention.tsx`, `zite.schema.json`. Test `lib/visit-review.test.ts`.

**Interfaces:**
- Produces, in `lib/visit-review.ts`: `visitReviewSchema` (Zod: `{ visitId, status, note? }`); `canSetReview(current: string, next: string, isSupervisor: boolean): boolean`; `mosquitoesToReview(visits: ReadonlyArray<{ reviewStatus: string; locations: ReadonlyArray<{ mosquitoesSeen: string }> }>): boolean`. Visit views and `ReviewRow` gain `reviewNote: string`.

- [ ] **Step 1:** With David's yes, add **Review Note** to Pestec Treatment Visits in Zite and export the schema.
- [ ] **Step 2: Write the failing test**
```ts
const ok = (value: unknown) => visitReviewSchema.safeParse(value).success;
it('needs a note for follow-up only', () => {
  expect(ok({ visitId: 'v1', status: 'Reviewed' })).toBe(true);
  expect(ok({ visitId: 'v1', status: 'Needs follow-up', note: '  ' })).toBe(false);
  expect(ok({ visitId: 'v1', status: 'Needs follow-up', note: 'Call PG&E about the vault' })).toBe(true);
});
it('lets anyone flag, but only a supervisor clear a flag', () => {
  expect(canSetReview('New', 'Needs follow-up', false)).toBe(true);
  expect(canSetReview('New', 'Reviewed', false)).toBe(true);
  expect(canSetReview('Needs follow-up', 'Needs follow-up', false)).toBe(true);
  expect([canSetReview('Needs follow-up', 'Reviewed', false), canSetReview('Needs follow-up', 'New', false)]).toEqual([false, false]);
  expect(canSetReview('Needs follow-up', 'Reviewed', true)).toBe(true);
});
const visit = (reviewStatus: string, mosquitoesSeen = 'Larvae') => ({ reviewStatus, locations: [{ mosquitoesSeen }] });
it('drops the mosquito warning after review', () => {
  expect(mosquitoesToReview([visit('Reviewed')])).toBe(false);
  expect(mosquitoesToReview([visit('New', 'None')])).toBe(false);
  expect(mosquitoesToReview([visit('Reviewed'), visit('Needs follow-up')])).toBe(true);
});
```
- [ ] **Step 3:** Run it. Expected: FAIL.
- [ ] **Step 4: Implement.** `markPestecVisitReviewed` checks `canSetReview` against the saved status, and refuses with "Only a supervisor can clear a follow-up." Notes are trimmed, 1 to 1000 characters. Saving **New** clears the note; saving **Reviewed** keeps it. In `queue-pestec.server.ts`, count every report that isn't `Reviewed` as unreviewed, so follow-ups stay in Needs attention.
- [ ] **Step 5: Add the button.** **Needs follow-up** beside **Mark reviewed** on Pestec results and on the request's report card. It opens a dialog with one required field, "What still needs doing?". Show the saved note wherever the status shows. The report card says "Needs follow-up" instead of "Unreviewed". On a flagged report, technicians don't see **Mark reviewed**.
- [ ] **Step 6:** Run all tests, the type check and both app builds in parallel. Expected: pass.
- [ ] **Step 7:** Commit: `Let staff flag a report for follow-up, and clear reviewed mosquito warnings`.
