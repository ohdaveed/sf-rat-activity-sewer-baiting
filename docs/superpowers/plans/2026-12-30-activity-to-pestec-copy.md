# Activity-to-Pestec UX Copy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make it unmistakable when staff are saving activity internally, reviewing a possible treatment request, or sending a request and email to Pestec.

**Architecture:** Put the approved fixed and count-dependent microcopy in one small pure TypeScript module, with node tests that pin the wording. `LogActivityForm.tsx` and `ActivityReview.tsx` consume that copy while retaining their existing state, offline, validation, request, and email behavior.

**Tech Stack:** TypeScript, React 19, TanStack Query, Sonner, node:test through Bun, Vite, Playwright browser checks.

**Spec:** `docs/superpowers/specs/2026-12-30-activity-to-pestec-copy-design.md`

## Global Constraints

- Give each stage one consistent verb: **log**, **save**, **review**, then **send to Pestec**.
- Do not use “send” for an internal save or sync; reserve **Send to Pestec** for the external delivery attempt.
- Keep **Log activity** and **Review activity** as the workflow and page names.
- Keep action consequences, privacy, required inputs, and offline behavior visible; do not hide them in tooltips.
- Use **“Pestec will see this if a supervisor sends a baiting request.”** and **“Staff only. Pestec will not see this.”** consistently in this workflow.
- Do not change workflow, permission, validation, database, email, offline-sync, layout, or navigation behavior.
- Keep the internal DPH mosquito-alert exception explicit.
- Preserve the established terms in `CONTEXT.md`: Activity, Rat Activity, Visit, Baiting Request, Supporting Activity, and Treatment Failure.
- Keep all action labels usable in the existing fixed phone action bar at 390px.
- Paths below are under `apps/rat-complaint-reports/src/` unless stated otherwise.
- The installed `vp test` runs these `node:test` files and then exits nonzero with “No test suite found”; use `/home/ohdaveed/.bun/bin/bun test` for this repository’s existing test format.

## Review Focus

1. A technician with one versus several map pins must still see one neutral **Save activity** action, never a Pestec send action. Task 1 pins both counts; Task 2 checks the rendered states.
2. No-signal, weak-signal, restored-draft, partial-save, and photo-storage states must say **save/sync**, while accurately distinguishing durable phone storage from work waiting only in the open tab. Task 1 tests the state copy; Task 2 exercises each branch.
3. Pestec-visible fields must say visibility is conditional on a supervisor sending a request; staff notes must say Pestec will not see them. Task 1 tests both exact strings; Tasks 2 and 3 wire them into the two stages.
4. Saving mosquito activity may email the internal DPH alert list even though it does not contact Pestec. Task 1 pins the exception wording; Task 2 verifies it remains visible when Mosquitoes is selected.
5. The longer directions and plural request buttons must not wrap into an unusable fixed bar or cause sideways overflow at 390px. Task 3 checks phone and desktop layouts and a clean console.

---

### Task 1: Copy contract

**Files:**
- Create: `lib/activity-copy.ts`
- Test: `lib/activity-copy.test.ts`
- Modify: `PLAN.md`

**Interfaces:**
- Consumes: only primitive `number` and `boolean` values; no React or server imports.
- Produces:

```ts
export const LOG_ACTIVITY_COPY: {
  intro: string;
  noSignal: string;
  save: string;
  saving: string;
  saved: string;
  savedOnPhone: string;
  mosquitoAlert: string;
  pestecVisible: string;
  staffOnly: string;
};
export const REVIEW_ACTIVITY_COPY: {
  intro: string;
  preparation: string;
};
export function mapPinsHeading(count: number): string;
export function restoredDraftMessage(count: number): string;
export function reviewLocationsLabel(count: number): string;
export function sendRequestsLabel(count: number): string;
export function partialSaveMessage(done: number, left: number, waitingInTab: boolean): string;
```

- [x] **Step 1: Write the failing copy-contract tests.**

Use `node:assert/strict` and `node:test`. Assert the spec’s exact fixed strings, then assert:

```ts
assert.equal(mapPinsHeading(1), '1 map pin');
assert.equal(mapPinsHeading(2), '2 map pins');
assert.equal(restoredDraftMessage(1), 'Restored 1 unsaved map pin from this phone.');
assert.equal(restoredDraftMessage(2), 'Restored 2 unsaved map pins from this phone.');
assert.equal(reviewLocationsLabel(1), 'Review 1 location');
assert.equal(reviewLocationsLabel(2), 'Review 2 locations');
assert.equal(sendRequestsLabel(1), 'Send 1 request to Pestec');
assert.equal(sendRequestsLabel(2), 'Send 2 requests to Pestec');
assert.equal(partialSaveMessage(1, 1, false), 'Saved 1 map pin; 1 left to save.');
assert.equal(partialSaveMessage(1, 2, true), '1 map pin saved or waiting in this tab; 2 left to save.');
```

- [x] **Step 2: Run the focused test and verify it fails.**

Run: `/home/ohdaveed/.bun/bin/bun test apps/rat-complaint-reports/src/lib/activity-copy.test.ts`

Expected: FAIL because `./activity-copy` does not exist.

- [x] **Step 3: Implement the pure copy module.**

Use these exact fixed values:

```ts
LOG_ACTIVITY_COPY.intro = 'Add one map pin for each place you checked. Saving records the activity in the staff app; it does not send a baiting request to Pestec.';
LOG_ACTIVITY_COPY.noSignal = 'No signal. “Use my location” still works. Activity will be saved on this phone and synced when signal returns.';
LOG_ACTIVITY_COPY.save = 'Save activity';
LOG_ACTIVITY_COPY.saving = 'Saving…';
LOG_ACTIVITY_COPY.saved = 'Activity saved.';
LOG_ACTIVITY_COPY.savedOnPhone = 'Activity saved on this phone. It will sync when signal returns.';
LOG_ACTIVITY_COPY.mosquitoAlert = 'Saving this emails the DPH mosquito alert list.';
LOG_ACTIVITY_COPY.pestecVisible = 'Pestec will see this if a supervisor sends a baiting request.';
LOG_ACTIVITY_COPY.staffOnly = 'Staff only. Pestec will not see this.';
REVIEW_ACTIVITY_COPY.intro = 'Select the locations that may need treatment. You can review each request before anything is sent to Pestec.';
REVIEW_ACTIVITY_COPY.preparation = 'Review what Pestec will receive. Each location becomes a separate request and email. Nothing is sent until you press Send to Pestec.';
```

- [x] **Step 4: Run the focused test and verify it passes.**

Run: `/home/ohdaveed/.bun/bin/bun test apps/rat-complaint-reports/src/lib/activity-copy.test.ts`

Expected: PASS.

- [x] **Step 5: Update the root checklist and commit.**

Mark Task 1 complete in `PLAN.md`.

```bash
git add PLAN.md apps/rat-complaint-reports/src/lib/activity-copy.ts apps/rat-complaint-reports/src/lib/activity-copy.test.ts
git commit -m "test(copy): define activity handoff language"
```

### Task 2: Technician activity-save copy

**Files:**
- Modify: `components/LogActivityForm.tsx`
- Modify: `PLAN.md`
- Test: `lib/activity-copy.test.ts`

**Interfaces:**
- Consumes: every `LOG_ACTIVITY_COPY` value plus `mapPinsHeading`, `restoredDraftMessage`, and `partialSaveMessage` from Task 1.
- Produces: the existing `LogActivityForm` behavior with save/sync language for internal persistence and no use of “send” for activity records.

- [x] **Step 1: Replace the main journey copy.**

Import the Task 1 contract and apply it to the opening direction, no-signal status, draft heading, fixed primary button, saving state, online success toast, phone-queue toast, restored-draft toast, and partial-save error prefix. Keep the complaint number/address prefix before `LOG_ACTIVITY_COPY.intro`.

- [x] **Step 2: Replace secondary send language.**

Use **save/sync** in the unsaved-photo warning, photo-storage warning, nearby-location wait comments shown to users, and “no activity found” confirmation feedback. Change the mosquito note to `LOG_ACTIVITY_COPY.mosquitoAlert`. Internal identifiers such as `send`, `sendNow`, `sending`, and timeout constants may remain because this task changes user-facing copy, not behavior.

- [x] **Step 3: Apply the visibility rules.**

For `Where exactly?`, `Food or garbage sources`, and `Harborage sites`, begin the hint with `LOG_ACTIVITY_COPY.pestecVisible`, followed by the existing field-specific instruction. For Notes, use `LOG_ACTIVITY_COPY.staffOnly`.

- [x] **Step 4: Run focused tests and static checks.**

Run:

```bash
/home/ohdaveed/.bun/bin/bun test apps/rat-complaint-reports/src/lib/activity-copy.test.ts
npm run typecheck --workspace @project/rat-complaint-reports
npm run build --workspace @project/rat-complaint-reports
```

Expected: all commands exit 0.

- [ ] **Step 5: Exercise the technician copy in a browser.**

At 390px and 1440px, use made-up data to check one pin, multiple pins, Rats, Mosquitoes, online save, no signal, and a restored draft. Expected: **Save activity** is the only primary action; Pestec is never described as receiving anything on save; the DPH mosquito alert remains explicit; no sideways overflow; console has no errors. Capture screenshots for the implementation report.

Blocked locally: `/log` redirects to platform sign-in. `ZITE_DEV_USER` alone does not create the local platform context; it also requires a development token and service URLs. Authentication was not changed or bypassed for this copy task.

- [x] **Step 6: Update the root checklist and commit.**

Mark Task 2 complete in `PLAN.md`.

```bash
git add PLAN.md apps/rat-complaint-reports/src/components/LogActivityForm.tsx
git commit -m "fix(copy): distinguish saving logged activity"
```

### Task 3: Supervisor review-and-send copy

**Files:**
- Modify: `components/ActivityReview.tsx`
- Modify: `PLAN.md`
- Test: `lib/activity-copy.test.ts`

**Interfaces:**
- Consumes: `REVIEW_ACTIVITY_COPY`, `reviewLocationsLabel`, and `sendRequestsLabel` from Task 1.
- Produces: the existing supervisor workflow with **Review** for request preparation and **Send to Pestec** only for the external delivery attempt.

- [x] **Step 1: Rewrite the review-board directions and selection action.**

Use `REVIEW_ACTIVITY_COPY.intro`; rename the jump and section **Ready to send** to **Ready to review**; change “before it can be sent” to “before a request can be prepared”; change the batch-limit message to **“Review up to 10 locations at a time.”**; and use `reviewLocationsLabel(chosen.length)` for the fixed action.

- [x] **Step 2: Rewrite the request-preparation directions and final action.**

Use `REVIEW_ACTIVITY_COPY.preparation` for the batch draft. Change the back label from **All activity** to **Back to activity review**. Use `sendRequestsLabel(items.length)` for the final action while retaining **Sending…** during the real delivery attempt.

- [x] **Step 3: Make visibility hints conditional and future-facing.**

Replace “Pestec gets/sees…” directions on the request-preparation screen with **“If you send this request, Pestec will receive…”** wording. Preserve the exact facts about omitted mosquitoes, staff notes, technician names, addresses, and supporting activity. Leave delivery results such as **Sent to Pestec**, **Saved, not sent**, and retry guidance unchanged.

- [x] **Step 4: Run the affected and full verification commands.**

Run:

```bash
/home/ohdaveed/.bun/bin/bun test apps/rat-complaint-reports/src/lib/activity-copy.test.ts
/home/ohdaveed/.bun/bin/bun test apps/rat-complaint-reports/src/lib/*.test.ts
npm run typecheck --workspace @project/rat-complaint-reports
npm run build --workspace @project/rat-complaint-reports
```

Expected: all commands exit 0 and the full staff-app unit suite has no regressions.

- [ ] **Step 5: Exercise the full handoff in a browser.**

At 390px and 1440px, check zero, one, two, and more than ten selected locations; request preparation; Pestec-visible and staff-only hints; no-recipient warning; successful send; test-address send; and failed-send retry. Expected: selection says **Review**; only the final delivery says **Send to Pestec**; singular/plural labels are correct; fixed bars remain usable; no sideways overflow; console has no errors. Capture final screenshots.

Blocked locally: `/review` needs both platform authentication and supervisor-backed application data. The local server redirects to sign-in without the required development token and service URLs, so no live-data send states were exercised or changed.

- [x] **Step 6: Search for workflow regressions.**

Run:

```bash
rg -n 'pins? to send|Send [0-9{].*pins?|Check and send|Ready to send|Pestec sees this|Pestec gets' apps/rat-complaint-reports/src/components/LogActivityForm.tsx apps/rat-complaint-reports/src/components/ActivityReview.tsx
```

Expected: no ambiguous old journey copy; any remaining match is an accurate delivery result or is deliberately documented before proceeding.

- [x] **Step 7: Update the root checklist and commit.**

Mark Task 3 complete in `PLAN.md`.

```bash
git add PLAN.md apps/rat-complaint-reports/src/components/ActivityReview.tsx
git commit -m "fix(copy): clarify review and Pestec delivery"
```

- [ ] **Step 8: Whole-branch review.**

Review the branch against the approved spec, confirm `git status --short` is clean, and report the exact test counts, type-check/build results, screenshots, and any browser states that could not be exercised without live data.
