# Edit Logged Activity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can correct activity logged without a complaint until it is on a baiting request (#125).

**Architecture:** One permission rule beside `canChangeTreatment`, one server save that rereads the activity, and one dialog used on the location page and in Review. Edits are kept on the activity in one text field, in the format mosquito corrections use.

**Tech Stack:** TypeScript, React, TanStack Query, Zod, Zite, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-24-go-live-gaps-design.md`, section 2

## Global Constraints
- Paths are under `apps/rat-complaint-reports/src/`.
- One database change, **Activity Edits**. It needs David's yes and must be live before this is published, because the queries read it.
- Pestec never sees the history.
- The server decides who may edit and whether the activity is on a request.
- Merging and publishing each need David's yes.

## Review Focus
1. The activity goes onto a request, or someone else edits it, while the dialog is open: the save is refused (Task 1).
2. Older activity with no pest and no group would vanish if its last sign were removed: the save is refused (Task 1).
3. Rat signs added to a mosquito report also mark it as rats (Task 1).
4. Changing the corner of a mosquito report here would skip its history: the save is refused (Task 1).
5. Editing from a complaint keeps the history too (Task 2).

---

### Task 1: The rule and the save

**Files:** Modify `lib/activity-groups.ts`, `lib/locations.functions.ts`. Create `lib/activity-edits.ts`, `lib/logged-activity.server.ts`. Modify `lib/activity-spots.server.ts`, `zite.schema.json`. Test `lib/activity-groups.test.ts`, `lib/activity-edits.test.ts`, `lib/logged-activity.server.test.ts`.

**Interfaces:**
- Consumes: `loadReviewSpots({ ids })`, `isSupervisor`, `signLevelFields`, `signsMissingLevel`, `highestSignLevel`, `PesticideCorrection` and `readCorrections` (`pesticide.ts`).
- Produces:
```ts
// lib/activity-groups.ts
export const canEditActivity: (spot: Pick<ReviewSpot, 'state' | 'technicianId' | 'noActivity'>, user: { id: string; isSupervisor: boolean }) => boolean;
// lib/activity-edits.ts
export type ActivityAnswers = { signs: readonly string[]; signLevels: SignLevelMap; exactSpot: string; details: string; photos: ReadonlyArray<{ url: string; filename: string }>; address?: string; pin?: string };
/** The history with this edit added, or null when nothing changed. Lists only what changed. */
export function recordEdit(saved: ActivityAnswers, next: ActivityAnswers, history: readonly PesticideCorrection[], by: { name: string; at: string }): PesticideCorrection[] | null;
// lib/logged-activity.server.ts
/** `seen` is how many edits the person saw. */
export type ActivityEdit = { activityId: string; seen: number; signs: ActivitySign[]; signLevels: SignLevelMap; exactSpot: string; details: string; photos: Array<{ url: string; filename: string }> };
export function saveLoggedActivity(edit: ActivityEdit, user: { id: string; email: string; name?: string | null }): Promise<void>;
```
- `editLoggedActivity` (POST) in `lib/locations.functions.ts` wraps it. Limits match `saveActivityAreaSchema`: exact spot 320, details 10,000, 10 photos.

- `ReviewSpot` gains `edits: PesticideCorrection[]`.

- [ ] **Step 1:** With David's yes, add **Activity Edits** to Activity Areas in Zite and export the schema.
- [ ] **Step 2: Write the failing tests.** In `activity-groups.test.ts`:
```ts
const mine = { state: 'unsent' as const, technicianId: 'u1', noActivity: false };
it('lets the technician who logged it, or a supervisor, edit until it is on a request', () => {
  expect(canEditActivity(mine, { id: 'u1', isSupervisor: false })).toBe(true);
  expect(canEditActivity(mine, { id: 'u2', isSupervisor: false })).toBe(false);
  expect(canEditActivity(mine, { id: 'u2', isSupervisor: true })).toBe(true);
  expect(canEditActivity({ ...mine, state: 'in_request' }, { id: 'u2', isSupervisor: true })).toBe(false);
  expect(canEditActivity({ ...mine, state: 'sent' }, { id: 'u2', isSupervisor: true })).toBe(false);
});
```
  In `activity-edits.test.ts`:
```ts
const saved = { signs: ['Burrows'], signLevels: { Burrows: 'High' as const }, exactSpot: 'NW corner', details: '', photos: [{ url: 'u1', filename: 'a.jpg' }] };
const by = { name: 'Test Technician', at: '2026-12-24T18:00:00.000Z' };
it('keeps only what changed', () => expect(recordEdit(saved, { ...saved, signLevels: { Burrows: 'Low' }, details: 'Fresh' }, [], by)).toEqual([
  { was: 'Signs: Burrows (High) · Staff note: none', now: 'Signs: Burrows (Low) · Staff note: Fresh', by: by.name, at: by.at },
]));
it('names removed and added photos', () => expect(recordEdit(saved, { ...saved, photos: [{ url: 'u2', filename: 'b.jpg' }] }, [], by)![0]).toMatchObject({ was: 'Photos: a.jpg', now: 'Photos: b.jpg' }));
it('adds nothing when nothing changed', () => expect(recordEdit(saved, { ...saved }, [], by)).toBeNull());
```
  In `logged-activity.server.test.ts`, use a pretend database as `mosquito-correction.server.test.ts` does. `row` is the record `zite.activityAreas.update` changes, `save(change)` calls `saveLoggedActivity` as its technician with `seen: 0`, and `sql` returns the matching query row:
```ts
it('saves signs, levels, spot, note and photos', async () => {
  await save({ signs: ['Burrows'], signLevels: { Burrows: 'High' }, exactSpot: 'NW corner', details: 'Fresh', photos: [photo] });
  expect(row).toMatchObject({ signsObserved: ['Burrows'], activityLevel: 'High', exactSpot: 'NW corner', details: 'Fresh', photos: [photo], photoSkipped: false });
  expect(JSON.parse(String(row.activityEdits))).toHaveLength(1);
});
it('refuses a stale page and an edit that changes nothing', async () => {
  await save({ details: 'Fresh' });
  await expect(save({ details: 'Old' })).rejects.toThrow('Someone else just changed this');
  await expect(save({ details: 'Fresh', seen: 1 })).rejects.toThrow('Nothing was changed');
});
it('refuses activity on a request, a stranger, and a sign with no level', async () => {
  await expect(save({ signs: ['Burrows'], signLevels: {} })).rejects.toThrow('Choose Low, Moderate or High for: Burrows.');
  onRequest = true;
  await expect(save()).rejects.toThrow('already on a baiting request');
  onRequest = false;
  await expect(save({}, 'u2')).rejects.toThrow('Only the technician who logged this activity, or a supervisor, can change it.');
});
it('never makes older activity disappear', async () => {
  Object.assign(row, { groupKey: '', pestsObserved: [] });
  await expect(save({ signs: [], signLevels: {} })).rejects.toThrow('Choose at least one sign.');
});
it('marks a mosquito report as rats too when a sign is added, and leaves its corner alone', async () => {
  Object.assign(row, { pestsObserved: ['Mosquitoes'], signsObserved: [], exactSpot: 'NW corner' });
  await save({ signs: ['Droppings'], signLevels: { Droppings: 'Low' }, exactSpot: 'NW corner' });
  expect(row.pestsObserved).toEqual(['Mosquitoes', 'Rats']);
  await expect(save({ exactSpot: 'SE corner', seen: 1 })).rejects.toThrow('Correct this report');
});
```
- [ ] **Step 3:** Run the three files. Expected: FAIL.
- [ ] **Step 4: Implement.** Load the spot by id with `loadReviewSpots`, never from the browser. Check in this order: exists, not on a request, permission, `seen`, corner, levels, signs, something changed. Add `Rats` when there are signs and the pests listed include neither Rats nor Mice; leave an empty pest list as it is. Set `photoSkipped` to false when there are photos, and leave it alone when there are none.
- [ ] **Step 5:** Run the three files. Expected: PASS.
- [ ] **Step 6:** Commit: `Let staff correct activity logged without a complaint`.

### Task 2: Keep history when editing from a complaint

**Files:** Modify `lib/case-file.functions.ts` (`saveActivityArea`). Create `lib/activity-area-save.server.ts`. Test `lib/activity-area-save.server.test.ts`.

**Interfaces:**
- Consumes: `recordEdit`, `readCorrections`.
- Produces: `withEditHistory(area: ActivityAreasRecordType, record: T, by: { name: string; at: string }): T & { activityEdits?: string }`, where `T` is the record `saveActivityArea` builds.

- [ ] **Step 1: Write the failing test.** `area` is a saved activity at 100 Main St with a pin, and `record` is the same values:
```ts
it('keeps the old address, and adds nothing when nothing changed', () => {
  expect(JSON.parse(withEditHistory(area, { ...record, location: '200 Main St' }, by).activityEdits!)[0]).toMatchObject({ was: 'Address: 100 Main St', now: 'Address: 200 Main St' });
  expect(withEditHistory(area, record, by)).not.toHaveProperty('activityEdits');
});
```
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** `address` joins the street, cross street and ZIP. `pin` is the coordinates to 5 decimals, listed as "Pin". Use it in `saveActivityArea` just before the update. Saving with no change still works there, as it does today.
- [ ] **Step 4:** Run the test and `npm run typecheck`. Expected: pass.
- [ ] **Step 5:** Commit: `Keep the old answers when activity is edited from a complaint`.

### Task 3: The dialog

**Files:** Create `components/LoggedActivityDialog.tsx`. Modify `components/LocationDetail.tsx` (`Inspection`), `components/ActivityReview.tsx` (`LocationCard` and Needs a location), `CHANGELOG.md`.

**Interfaces:**
- Consumes: `editLoggedActivity`, `canEditActivity`, `SignLevelList` (used the same way as in `ActivityAreaDialog.tsx`), `useUpload`.
- Produces: `<LoggedActivityDialog spot={ReviewSpot} open onOpenChange />`.

- [ ] **Step 1: Build the dialog.** Title "Edit activity". Fields: signs and levels, exact spot, "Staff note (Pestec doesn't see this)", photos. Hide the exact spot when the pests include Mosquitoes, and say it is changed under **Correct this report** on Mosquito reports. Turn **Save** off while photos upload or a save is running. Keep what was typed when a save fails, and show the error with `role="alert"`.
- [ ] **Step 2: Add Edit buttons** (`h-11`, named after the activity, such as "Edit rats: burrows, 100 Main St") wherever `canEditActivity` is true. After saving, refresh `['locations']`, `['review']`, `['activityMap']` and `['complaints']`.
- [ ] **Step 3: Show the history** under the activity on the location page and in Review with `CorrectionHistory`, the way Mosquito reports does. Show it after the activity is on a request too.
- [ ] **Step 4:** Run `bun test apps automations packages`, `npm run typecheck`, and `npx vite build` in the staff app, in parallel. Expected: all pass.
- [ ] **Step 5:** With Playwright, at 390 px and 1280 px: open, change a sign and save using only the keyboard. Focus returns to the Edit button. A technician sees no Edit button on someone else's activity.
- [ ] **Step 6:** Add the changelog line and commit: `Add an edit form for logged activity`.
