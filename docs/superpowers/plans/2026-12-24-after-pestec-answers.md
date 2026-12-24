# After Pestec Answers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supervisors can ask Pestec again about places that weren't baited, and technicians see what happened to activity they logged (#122, #123).

**Architecture:** A repeat is a new request saved through `saveRequest`, with the old one's id in `previousRequestId`. Its fixed submission key, `again:<old id>`, means each request can be asked again only once. Which places were missed is worked out from Pestec's reports each time. "Sent before" rules skip repeats in both apps.

**Tech Stack:** TypeScript, React, TanStack Query, Zod, Zite, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-24-go-live-gaps-design.md`, section 3

## Global Constraints
- `staff/` means `apps/rat-complaint-reports/src/`. `pestec/` means `apps/pestec-treatment-report/src/`.
- Start after the waiting work plan. Task 6 adds to its email.
- Never send Pestec the close reason, staff names other than the sender, staff notes or complaint details.
- `activityState` and the checks that stop double sends stay as they are.
- `pestec-status.ts` stays the same file in both apps.
- The new fields must be live before either app is published. Publish both apps together.
- Changing the live database, merging and publishing each need David's yes.

## Review Focus
1. Pestec opens a repeat and has a card for every place sent again, and none for places already baited (Tasks 1 and 3).
2. Pestec retyped an address: the app doesn't guess which place was missed (Task 2).
3. Two taps, or two supervisors at once, make one request and send one email (Task 3).
4. A test send, or a failed one, leaves the old request and the morning email as they were (Tasks 3 and 6).
5. A technician who logged three pins on a request gets one copy of the report (Task 8).

---

### Task 1: A repeat asks for the same pins

**Files:** Modify `zite.schema.json`, `staff/lib/reports.server.ts` (`earlierActivityIds`, now exported), `pestec/lib/pestec.server.ts` (`listRequestSpots`), `pestec/lib/activity-map.server.ts` (`sentBefore`). Test `staff/lib/pestec-request.server.test.ts`, `pestec/lib/pestec.server.test.ts`.

**Interfaces:**
- Produces: `previousRequestId` and `whatsDifferent` on Sewer Baiting Requests; `earlierActivityIds(request, areas): Promise<Set<string>>`, empty when `request.previousRequestId` is set.

- [ ] **Step 1:** With David's yes, add **Previous Request ID** and **What's Different** to Sewer Baiting Requests in Zite and export the schema.
- [ ] **Step 2: Write the failing tests.** Both use an activity linked to `r1` (sent 2026-12-01) and `r2` (made 2026-12-20). In the Pestec app:
```ts
it('gives a repeat request a card for the same pin', async () => {
  expect((await listRequestSpots(repeat({ previousRequestId: 'r1' })))[0]!.sentBefore).toBe(false);
  expect((await listRequestSpots(repeat({ previousRequestId: null })))[0]!.sentBefore).toBe(true);
});
```
  In the staff app, for a catch basin pin:
```ts
it('asks Pestec to treat the same pin again', async () => {
  expect(await loadRequestedPoints(repeat({ previousRequestId: 'r1' }))).toHaveLength(1);
  expect(await loadRequestedPoints(repeat({ previousRequestId: null }))).toHaveLength(0);
});
```
- [ ] **Step 3:** Run both files. Expected: the `previousRequestId: 'r1'` lines FAIL.
- [ ] **Step 4: Implement.** Nothing counts as sent before on a repeat, because Task 3 links only the pins to treat. In the map query, add `COALESCE(q."previousRequestId", '') = ''` to the `sentBefore` condition.
- [ ] **Step 5:** Run both files. Expected: PASS. Commit: `Treat repeat requests as new work for Pestec`.

### Task 2: Work out which places were missed

**Files:** Create `staff/lib/request-again.ts`. Modify `staff/lib/pestec-status.ts` and `pestec/lib/pestec-status.ts` (export `pointKey`), `staff/lib/reports.server.ts` (`loadRequestedPoints`). Test `staff/lib/request-again.test.ts`.

**Interfaces:**
- Consumes: `pointsNotReported`, `pointKey`, `RequestedPoint`, `ReportedVisit`.
- Produces:
```ts
export const SOURCE_PLACE = 'source'; // a source placed on the map, which has no activity id
export type Place = RequestedPoint & { id: string };
/** `count` places weren't baited. `sure` are certain; `unsure` could be the missed ones or not. */
export type MissedPlaces = { count: number; sure: string[]; unsure: string[] };
export function missedPlaces(places: readonly Place[], visits: readonly ReportedVisit[]): MissedPlaces;
export const canAskAgain: (request: { sent: boolean; pestecStatus: string; baited: boolean; missed: number }) => boolean;
```
- `loadRequestedPoints` returns `Place[]`, with the activity id or `SOURCE_PLACE`.

- [ ] **Step 1: Write the failing tests**
```ts
const place = (id: string, location: string, structureType = 'Catch basin') => ({ id, location, structureType });
const visit = (...rows: Array<[string, string]>) => ({ visitType: 'Pulse baiting', locations: rows.map(([location, treated]) => ({ structureType: 'Catch basin', location, treated })) });
const three = [place('a', '1 Main St'), place('b', '2 Main St'), place('c', '3 Main St')];
it('finds the places not baited', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Not baited'])])).toEqual({ count: 2, sure: ['b', 'c'], unsure: [] }));
it('counts a place baited on a later visit as done', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Baited']), visit(['2 Main St', 'Baited'])])).toEqual({ count: 0, sure: [], unsure: [] }));
it('does not guess when an address was retyped', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['Corner of Main', 'Baited'], ['3 Main St', 'Not baited'])])).toEqual({ count: 1, sure: [], unsure: ['b', 'c'] }));
it('does not guess between two at one address', () => expect(missedPlaces([place('a', '1 Main St'), place('b', '1 Main St')], [visit(['1 Main St', 'Baited'], ['1 Main St', 'Not baited'])])).toEqual({ count: 1, sure: [], unsure: ['a', 'b'] }));
it('is offered when every place was reported and one was missed', () => {
  const ask = (pestecStatus: string, missed: number, baited = false, sent = true) => canAskAgain({ sent, pestecStatus, baited, missed });
  expect([ask('Could not treat', 1), ask('Treated', 1, true), ask('Closed', 2), ask('Could not treat', 0)]).toEqual([true, true, true, true]);
  expect([ask('Treated', 0, true), ask('Closed', 0, true), ask('Responded', 1, true), ask('Awaiting Pestec', 1), ask('Could not treat', 1, false, false)]).toEqual([false, false, false, false, false]);
});
```
  `Could not treat` with 0 missed is an area request, which names no single place.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** `count` is `pointsNotReported` over the baited rows only. A place is sure when no baited row has its key and no baited row of its type is left unmatched. When `count` is 0, both lists are empty.
- [ ] **Step 4:** Run it, then `cmp` the two `pestec-status.ts` files. Expected: PASS, no difference. Commit: `Work out which places Pestec did not bait`.

### Task 3: Make and send the repeat

**Files:** Create `staff/lib/request-again.server.ts`. Modify `staff/lib/request-again.ts`, `staff/lib/activity-review.server.ts` (`RequestPlan`, `saveRequest`), `staff/lib/source-request.functions.ts`, `staff/lib/reports.server.ts` (`recordSend`). Test `staff/lib/request-again.test.ts`, `staff/lib/request-again.server.test.ts`.

**Interfaces:**
- Consumes: Task 2, `loadReviewSpots({ ids })`, `loadSupport`, `loadPestecResponses`, `requestsAt`, `reviewLocation`, `ensureRequestNumber`, `sendRequestToPestec`.
- Produces:
```ts
// request-again.ts
export const WHATS_DIFFERENT = ['The problem was fixed', 'Pestec should bring different equipment', 'Try again, nothing has changed', 'Other'] as const;
export const requestAgainSchema; // Zod: { requestId, placeIds: string[], different: one of WHATS_DIFFERENT, differentNote?, confirmOpen: boolean, additionalInformation }
export type RequestAgainInput = z.infer<typeof requestAgainSchema>;
export const differentText: (different: string, note?: string) => string; // "Other: Tree removed", or the choice
export function lastTimeText(requestNumber: string, visits: readonly PestecVisitView[]): string;
// request-again.server.ts
export function requestAgain(input: RequestAgainInput, user: { id: string }): Promise<{ id: string; requestNumber: string; sent: boolean; deliveryReason: string }>;
```
- `RequestPlan` gains `repeat?: { previousRequestId: string; whatsDifferent: string }`, which `saveRequest` stores.
- `sendRequestAgain` (POST) in `source-request.functions.ts` calls `requireSupervisor(context.user, 'ask Pestec again')`, then `requestAgain`.

- [ ] **Step 1: Write the failing pure tests**
```ts
const input = { requestId: 'r1', placeIds: ['a1'], confirmOpen: false, additionalInformation: '' };
const ok = (extra: object) => requestAgainSchema.safeParse({ ...input, ...extra }).success;
it('needs an answer to what is different, and a description for Other', () => {
  expect([ok({}), ok({ different: 'Other', differentNote: ' ' })]).toEqual([false, false]);
  expect([ok({ different: 'The problem was fixed' }), ok({ different: 'Other', differentNote: 'Tree removed' })]).toEqual([true, true]);
  expect(differentText('Other', 'Tree removed')).toBe('Other: Tree removed');
});
it('tells Pestec what they said last time', () => {
  expect(lastTimeText('SBR-1', [visit])).toBe('This is a second request for SBR-1. On Dec 10, 2026, Pestec reported: Catch basin, 100 Main St: Roots, lid stuck. Will return with a crew.');
  expect(lastTimeText('SBR-1', [])).toBe('This is a second request for SBR-1. We have no treatment report for it.');
});
```
  `visit` has one unbaited catch basin at 100 Main St with obstruction type Roots and notes "lid stuck", one baited basin at 200 Main St that is left out, and overall notes "Will return with a crew."
- [ ] **Step 2: Write the failing server tests** with the pretend database from `pestec-request.server.test.ts`. Make its `bulkCreate` honor `matchOn`, make `sql` return the activity rows, and set test mode through the Mailtrap variables. `r1` is a "Could not treat" request with `a1`. `r3` is Treated: `a3` was baited and `a4` wasn't.
```ts
it('makes a linked request for the same place and closes the old one', async () => {
  const result = await requestAgain({ ...input, different: 'The problem was fixed', additionalInformation: 'Bring a crew' }, user);
  expect(result.sent).toBe(true);
  expect(find(result.id)).toMatchObject({ previousRequestId: 'r1', whatsDifferent: 'The problem was fixed', submissionKey: 'again:r1', activityArea: ['a1'], complaint: ['c1'], locationOfSewer: '100 Main St', additionalInformation: 'Bring a crew' });
  expect(find('r1')).toMatchObject({ pestecStatus: 'Closed', closeReason: `Asked again on ${result.requestNumber}.` });
  expect(sent).toHaveLength(1);
});
it('sends only the missed place of a partly treated request, which stays Treated', async () => {
  const result = await again({ requestId: 'r3', placeIds: ['a4'] });
  expect(find(result.id)!.activityArea).toEqual(['a4']);
  expect(find('r3').pestecStatus).toBe('Treated');
});
it('refuses a place that was baited', async () => { await expect(again({ requestId: 'r3', placeIds: ['a3'] })).rejects.toThrow('Pestec already baited one of these places.'); });
it('needs at least one place', async () => { await expect(again({ placeIds: [] })).rejects.toThrow('Choose at least one place.'); });
it('sends once when tapped twice', async () => {
  const [first, second] = [await again(), await again()];
  expect(second.id).toBe(first.id);
  expect(second.sent).toBe(true);
  expect(sent).toHaveLength(1);
});
it('keeps the reason on a request a supervisor already closed', async () => {
  Object.assign(find('r1'), { pestecStatus: 'Closed', closeReason: 'Paved over' });
  await again();
  expect(find('r1').closeReason).toBe('Paved over');
  expect(sent[0]!.html).not.toContain('Paved over');
});
it('leaves the old request open after a test send', async () => { testMode(); await again(); expect(find('r1').pestecStatus).toBe('Could not treat'); });
it('closes the old request when a failed send goes out later', async () => {
  mailDown = true;
  const saved = await again();
  expect(saved.sent).toBe(false);
  expect(find('r1').pestecStatus).toBe('Could not treat');
  mailDown = false;
  await sendRequestToPestec(saved.id, 'u1');
  expect(find('r1').pestecStatus).toBe('Closed');
});
```
- [ ] **Step 3:** Run both files. Expected: FAIL.
- [ ] **Step 4: Implement `requestAgain`** in this order:
  1. Look for a request with key `again:<id>`. If there is one, number it and send it. `sendRequestToPestec` already refuses a second real send.
  2. Reread the old request, its places and its visits, and check `canAskAgain`. A test send counts as sent here. Refuse with "Pestec can only be asked again about places that weren't baited."
  3. Check that every `placeIds` entry is in `sure` or `unsure`. An area request has no places: ignore the list and copy the area.
  4. Check the location the way `createRequest` in `source-request.server.ts` does. Refuse if another request there is saved but not sent. Ask for `confirmOpen` if another one is open. The old request itself doesn't count. `takenEarlier` isn't used, because the old request holds the same pins on purpose.
  5. Call `saveRequest` with the chosen pins as `newSpots`, the old request's place, complaints and supporting activity, and `placed` only when `SOURCE_PLACE` was chosen or it is an area. Food sources, harborage and the tree well and catch basin counts come from the old request. Photos are the chosen pins' first three.
  6. Number it and send it.
- [ ] **Step 5: Close the old request in `recordSend`,** on real sends only, when `previousRequestId` is set and the old status is `Could not treat`. This also covers sending a saved repeat later from its own page.
- [ ] **Step 6:** Run both files. Expected: PASS. Commit: `Let supervisors ask Pestec again`.

### Task 4: Show Pestec what's different

**Files:** Modify `staff/lib/baiting-request-email.ts` (`requestRows`), `staff/lib/email-samples.ts`, `pestec/lib/pestec.server.ts` (`toPublicRequest`), `pestec/components/TreatmentForm.tsx`. Test `staff/lib/pestec-request.server.test.ts`, `pestec/lib/pestec.server.test.ts`.

**Interfaces:**
- Produces: `whatsDifferent: string` on the public request.

- [ ] **Step 1: Write the failing tests.** In the staff app, the sent email contains "What's Different This Time" and "Other: Tree removed" for a repeat, and neither for a first request. In the Pestec app:
```ts
it('shows what is different, and never the message or the close reason', () => {
  const shown = toPublicRequest(repeat({ previousRequestId: 'r1', whatsDifferent: 'Other: Tree removed', additionalInformation: 'STAFF NOTE', closeReason: 'CLOSE REASON' }));
  expect(shown.whatsDifferent).toBe('Other: Tree removed');
  expect(JSON.stringify(shown)).not.toMatch(/STAFF NOTE|CLOSE REASON/);
});
```
- [ ] **Step 2:** Run both files. Expected: FAIL.
- [ ] **Step 3: Implement.** On the form, show it above the places, beside where `areaInstruction` shows, as "Second request. What's different this time: …". Add a sample of a repeat email to `SAMPLE_IDS` as `baiting-repeat`.
- [ ] **Step 4:** Run both files. Expected: PASS. Commit: `Tell Pestec what changed since last time`.

### Task 5: Request again and No more treatment needed

**Files:** Create `staff/components/RequestAgain.tsx`. Modify `staff/lib/pestec-staff.functions.ts`, `staff/lib/request-again.server.ts`, `staff/lib/baiting.server.ts` (`loadBaitingRequestDetail`), `staff/lib/baiting.types.ts`, `staff/components/BaitingRequestDetail.tsx`, `staff/components/PestecResponses.tsx`, `staff/components/complaint-attention.tsx`, `CONTEXT.md`, `CHANGELOG.md`. Test `staff/lib/request-again.server.test.ts`.

**Interfaces:**
- Consumes: `sendRequestAgain`, `missedPlaces`, `canAskAgain`, `lastTimeText`, `WHATS_DIFFERENT`.
- Produces: `settleMissedPlaces(input: { requestId: string; reason: string }): Promise<void>`, wrapped by `noMoreTreatment` (POST, supervisors only). On `BaitingRequestDetail`: `askAgain: { message: string; places: Array<{ id: string; label: string; sure: boolean }> } | null`, `canSettle: boolean`, `previousRequest: SupportRef | null`, `nextRequest: SupportRef | null`. `askAgain` is null for technicians and when `nextRequest` exists.

- [ ] **Step 1: Write the failing test**
```ts
it('settles missed places with a reason and keeps the request Treated', async () => {
  await settleMissedPlaces({ requestId: 'r3', reason: 'Paved over' });
  expect(find('r3')).toMatchObject({ pestecStatus: 'Treated', closeReason: 'Paved over' });
  await expect(settleMissedPlaces({ requestId: 'r1', reason: 'Paved over' })).rejects.toThrow('Close this request instead.');
});
```
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement the server side.** Reasons are trimmed, 1 to 1000 characters. It applies only to a Treated request with a missed place. Find `nextRequest` by `previousRequestId`. `canSettle` is true for supervisors when there is a missed place, no close reason and no `nextRequest`.
- [ ] **Step 4: Build the Request again dialog.** Title "Ask Pestec again?". Text: "This makes a new request for the places you choose." Add "SBR-… closes when the new one is sent." only for "Could not treat".
  - **Places to treat again:** checkboxes. Sure ones start ticked. Unsure ones start unticked, with "Pestec's report doesn't clearly match this place. Check before you send it again."
  - **What's different this time?** Radio buttons with nothing chosen. **Other** shows a required description.
  - **Message to Pestec:** filled with `lastTimeText`, up to 5000 characters.
  - If the server says another request is open, show the message and a "Send another anyway" checkbox. Show the same results as `sendMutation` in `BaitingRequestDetail.tsx` for test sends, a missing recipient and failed sends, then open the new request.
- [ ] **Step 5: Build No more treatment needed** beside it, shown when `canSettle` is true. One required field, "Why is no more treatment needed?", with "Pestec doesn't see this." Afterward show "No more treatment needed: …" where the close reason shows.
- [ ] **Step 6: Link the two requests** on both pages: "Asked again on SBR-…" and "Second request for SBR-…". On the complaint, make "Pestec couldn't treat this" link to the request page, where the buttons are.
- [ ] **Step 7: Add to `CONTEXT.md`:**
  - "**Repeat Request**: A new baiting request for places Pestec did not bait, linked to the one before it. _Avoid_: Resend, which emails the same request again"
  - "**Missed Place**: A place on a baiting request that Pestec reported on but did not bait. It stays on the list until a supervisor asks again or says no more treatment is needed. _Avoid_: Failed treatment, which can mean a treatment failure"
- [ ] **Step 8:** Run all tests, the type check and both app builds in parallel. Expected: pass.
- [ ] **Step 9:** In test mode, with test data: report one basin baited and one not, ask again, and open the new link. Pestec's form shows one card and what's different. Check both dialogs with the keyboard at 390 px and 1280 px.
- [ ] **Step 10:** Commit: `Add Request again and No more treatment needed`.

### Task 6: Put missed places where people look

**Files:** Modify `staff/lib/attention.ts`, `staff/lib/attention.server.ts`, `staff/lib/waiting-email.ts`, `staff/lib/pestec-dashboard.server.ts`, `staff/lib/pestec-dashboard.types.ts`, `staff/components/PestecDashboard.tsx`, `staff/lib/request-again.server.ts`. Test `staff/lib/request-again.test.ts`, `staff/lib/waiting-email.test.ts`.

**Interfaces:**
- Produces: `stillMissed(request: { pestecStatus: string; missed: number; closeReason: string; askedAgain: boolean }): boolean` in `request-again.ts`; `loadStillMissed(): Promise<Array<{ requestId: string; missed: number }>>` in `request-again.server.ts`. `WaitingCounts` gains `missedPlaces: number`, the number of requests. `UnfinishedRow` gains `missed: number`.

- [ ] **Step 1: Write the failing tests**
```ts
it('stays until someone asks again or settles it', () => {
  const open = { pestecStatus: 'Treated', missed: 1, closeReason: '', askedAgain: false };
  expect(stillMissed(open)).toBe(true);
  expect([{ missed: 0 }, { closeReason: 'Paved over' }, { askedAgain: true }, { pestecStatus: 'Could not treat' }].map(change => stillMissed({ ...open, ...change }))).toEqual([false, false, false, false]);
});
it('adds missed places to the email', () => {
  const email = waitingEmail({ ...none, missedPlaces: 1 }, '2026-12-24')!;
  expect(email.html).toContain('Partly treated: places not baited');
  expect(email.html).toContain(`${APP_URL}/pestec?tab=unfinished`);
});
```
- [ ] **Step 2:** Run both files. Expected: FAIL.
- [ ] **Step 3: Implement.** `askedAgain` means the repeat was really sent, so a test or failed send doesn't clear the line. "Could not treat" requests already have their own line. `loadStillMissed` reads Treated requests with no close reason, then their places and visits in one query each, not one per request.
- [ ] **Step 4: List them on Pestec results,** in the tab for unfinished requests, as "Treated, 1 place not baited".
- [ ] **Step 5:** Run all tests, the type check and both app builds in parallel. Expected: pass. The email count matches the new rows in that tab.
- [ ] **Step 6:** Commit: `Show places Pestec did not bait`.

### Task 7: Mine includes activity I logged

**Files:** Modify `staff/lib/baiting.types.ts`, `staff/lib/baiting.server.ts` (`loadAllBaitingRows`), `staff/lib/baiting-logic.ts`, `staff/components/BaitingRequestsList.tsx`. Test `staff/lib/baiting-logic.test.ts`.

**Interfaces:**
- Produces: `loggedByIds: string[]` on `BaitingRequestListRow`.

- [ ] **Step 1: Write the failing test,** with `row()` and `filters()` building complete values:
```ts
it('counts requests I sent or logged activity for as mine', () => {
  const rows = [row({ id: 'sent', requestedById: 'u1' }), row({ id: 'logged', requestedById: 'u2', loggedByIds: ['u1'] }), row({ id: 'other', requestedById: 'u2', loggedByIds: ['u3'] })];
  assert.deepEqual(filterAndSortBaitingRows(rows, filters({ who: 'mine' }), 'u1', '2026-12-24').map(item => item.id).sort(), ['logged', 'sent']);
});
```
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Read `loggedByIds` in a subquery so it can't repeat rows: distinct `"addedBy"->>0` from `ActivityAreas` linked through `ActivityAreasSewerBaitingRequests`, or through `ActivityAreasRequestSupport` and `RequestSupportSewerBaitingRequests`. The technician filter still means who sent it. Under **Mine**, say "Requests you sent, or with activity you logged".
- [ ] **Step 4:** Run the test and `npm run typecheck`. Expected: pass. Compare the row count for **All** before and after on test data. Expected: the same.
- [ ] **Step 5:** Commit: `Show technicians requests with their activity`.

### Task 8: Copy the technician on Pestec's report

**Files:** Modify `pestec/lib/pestec.server.ts` (`requesterEmail`, `sendSummaryEmail`), `staff/components/PestecSettings.tsx`, `CHANGELOG.md`. Test `pestec/lib/pestec.server.test.ts`.

**Interfaces:**
- Produces: `reportCopies(request: SewerBaitingRequestsRecordType): Promise<string[]>`, replacing `requesterEmail`.

- [ ] **Step 1: Write the failing test.** Let the pretend `findAllUsers` answer by id, and record `cc`. `r1` was sent by `boss`. `tech` logged two of its pins, and `earlier` logged one that went out on an older request:
```ts
it('copies the sender and each technician once', async () => {
  await send(report());
  expect(summary().cc?.sort()).toEqual(['boss@sfdph.org', 'tech@sfdph.org']);
});
it('still sends the report when staff cannot be looked up', async () => {
  usersDown = true;
  await send(report());
  expect(summary().to).toEqual(['replies@sfdph.org']);
  expect(summary().cc).toBeUndefined();
});
```
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Pull the part of `listRequestSpots` that loads the areas and works out `sentBefore` into one shared function, and copy only technicians whose activity is new on this request. Leave out anyone already in `to`. A failed lookup is logged and never stops the report.
- [ ] **Step 4:** Change the Settings text to "The supervisor who sent the request and the technicians who logged the activity are copied too."
- [ ] **Step 5:** Run all tests, the type check and both app builds in parallel. Expected: pass.
- [ ] **Step 6:** Commit: `Copy technicians on Pestec's reports`.
