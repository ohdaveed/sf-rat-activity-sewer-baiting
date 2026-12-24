# After Pestec Answers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supervisors can ask Pestec again after a failed request, and technicians see what happened to activity they logged (#122, #123).

**Architecture:** A repeat is a new request that stores the old one's id in `previousRequestId`. Its fixed submission key, `again:<old id>`, means each request can be asked again only once. "Sent before" rules skip repeats in both apps.

**Tech Stack:** TypeScript, React, TanStack Query, Zod, Zite, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-24-go-live-gaps-design.md`, section 3

## Global Constraints
- `staff/` means `apps/rat-complaint-reports/src/`. `pestec/` means `apps/pestec-treatment-report/src/`.
- Never send Pestec the close reason, staff names other than the sender, staff notes or complaint details.
- `activityState` and the checks that stop double sends stay as they are.
- The new field must be live before either app is published. Publish both apps together.
- Changing the live database, merging and publishing each need David's yes.
- #117 changes `pestec.server.ts` and `baiting-logic.ts`. Merge it first.

## Review Focus
1. Pestec opens a repeat and has a card for every place to treat (Task 1).
2. Two taps, or two supervisors at once, make one request and send one email (Task 2).
3. A test send doesn't close the old request (Task 2).
4. A saved repeat whose email failed closes the old request when it is sent later from its own page (Task 2).
5. A technician who logged three pins on a request gets one copy of the report (Task 5).

---

### Task 1: A repeat asks for the same pins

**Files:** Modify `zite.schema.json`, `staff/lib/reports.server.ts` (`earlierActivityIds`, now exported), `pestec/lib/pestec.server.ts` (`listRequestSpots`), `pestec/lib/activity-map.server.ts` (`sentBefore`). Test `staff/lib/pestec-request.server.test.ts`, `pestec/lib/pestec.server.test.ts`.

**Interfaces:**
- Produces: `previousRequestId` on Sewer Baiting Requests; `earlierActivityIds(request, areas): Promise<Set<string>>`, empty when `request.previousRequestId` is set.

- [ ] **Step 1:** With David's yes, add **Previous Request ID** to Sewer Baiting Requests in Zite and export the schema.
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
- [ ] **Step 4: Implement.** Nothing counts as sent before on a repeat, because Task 2 links only the pins to treat. In the map query, add `COALESCE(q."previousRequestId", '') = ''` to the `sentBefore` condition.
- [ ] **Step 5:** Run both files. Expected: PASS. Commit: `Treat repeat requests as new work for Pestec`.

### Task 2: Make and send the repeat

**Files:** Create `staff/lib/request-again.ts`, `staff/lib/request-again.server.ts`. Modify `staff/lib/source-request.functions.ts`, `staff/lib/reports.server.ts` (`recordSend`). Test `staff/lib/request-again.test.ts`, `staff/lib/request-again.server.test.ts`.

**Interfaces:**
- Consumes: `canCover` (`source-request.ts`), `earlierActivityIds`, `loadRequestAreas`, `loadPestecResponses`, `requestsAt` and `reviewLocation`, `addSupport`, `deleteRequestWithSupport`, `ensureRequestNumber`, `sendRequestToPestec`.
- Produces:
```ts
// request-again.ts
export const canAskAgain: (request: Pick<SupportLink, 'sent' | 'pestecStatus' | 'baited'>) => boolean; // request.sent && !canCover(request)
export function lastTimeText(requestNumber: string, visits: readonly PestecVisitView[]): string;
// request-again.server.ts
export function requestAgain(input: { requestId: string; confirmOpen: boolean; additionalInformation: string }, user: { id: string }): Promise<{ id: string; requestNumber: string; sent: boolean; deliveryReason: string }>;
```
- `sendRequestAgain` (POST) in `source-request.functions.ts` calls `requireSupervisor(context.user, 'ask Pestec again')`, then `requestAgain`.

- [ ] **Step 1: Write the failing pure tests**
```ts
it('is offered only when nothing was treated', () => {
  const ask = (pestecStatus: string, baited = false, sent = true) => canAskAgain({ sent, pestecStatus, baited });
  expect([ask('Could not treat'), ask('Closed'), ask('Closed', true), ask('Treated', true), ask('Responded'), ask('Awaiting Pestec'), ask('Could not treat', false, false)]).toEqual([true, true, false, false, false, false, false]);
});
it('tells Pestec what they said last time', () => {
  expect(lastTimeText('SBR-1', [visit])).toBe('This is a second request for SBR-1. On Dec 10, 2026, Pestec reported: Catch basin, 100 Main St: Roots, lid stuck. Will return with a crew.');
  expect(lastTimeText('SBR-1', [])).toBe('This is a second request for SBR-1. We have no treatment report for it.');
});
```
  `visit` has one unbaited catch basin at 100 Main St with obstruction type Roots and notes "lid stuck", and overall notes "Will return with a crew."
- [ ] **Step 2: Write the failing server tests** with the pretend database from `pestec-request.server.test.ts`. Make its `bulkCreate` honor `matchOn`, and set `isEmailTestMode` through the Mailtrap variables:
```ts
it('copies the place, pins, complaints and support, and closes the old request', async () => {
  const result = await requestAgain({ requestId: 'r1', confirmOpen: false, additionalInformation: 'Bring a crew' }, user);
  expect(result.sent).toBe(true);
  expect(find(result.id)).toMatchObject({ previousRequestId: 'r1', submissionKey: 'again:r1', activityArea: ['a1'], complaint: ['c1'], locationOfSewer: '100 Main St', additionalInformation: 'Bring a crew' });
  expect(find('r1')).toMatchObject({ pestecStatus: 'Closed', closeReason: `Asked again on ${result.requestNumber}.` });
  expect(sent).toHaveLength(1);
});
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
it('refuses a treated request', async () => { find('r1').pestecStatus = 'Treated'; await expect(again()).rejects.toThrow('Pestec can only be asked again when nothing was treated.'); });
```
- [ ] **Step 3:** Run both files. Expected: FAIL.
- [ ] **Step 4: Implement `requestAgain`** in this order:
  1. Look for a request with key `again:<id>`. If there is one, number it and send it. `sendRequestToPestec` already refuses a second real send.
  2. Reread the old request and its visits, and check `canAskAgain`. A test send counts as sent here.
  3. Check the location the way `createRequest` in `source-request.server.ts` does. Refuse if another request there is saved but not sent. Ask for `confirmOpen` if another one is open. The old request itself doesn't count.
  4. Copy only these fields: `locationRecord`, `locationOfSewer`, `crossStreet`, `zipCode`, `latitude`, `longitude`, `sourceType`, `exactSpot`, `areaFeet`, `dateActivityObserved`, `complaint`, `complaintIdEntered`, `observedRodentActivity`, `signLevels`, `activityLevel`, `pestsObserved`, `otherActivity`, `treeWellsWithActivity`, `catchBasinsWithActivity`, `foodAndGarbageSources`, `harborageSitesObserved`, `photosOrMaps`. Set status, sender and dates as `saveRequest` does. Link the old request's activity except what was already sent before it. If nothing is left and there is no `sourceType`, refuse.
  5. Create it with `bulkCreate` and `matchOn: ['submissionKey']`, then `addSupport`. If that fails, delete the new request, as `saveRequest` does.
  6. Send it.
- [ ] **Step 5: Close the old request in `recordSend`,** on real sends only, when `previousRequestId` is set and the old status is `Could not treat`. This also covers sending a saved repeat later from its own page.
- [ ] **Step 6:** Run both files. Expected: PASS. Commit: `Let supervisors ask Pestec again`.

### Task 3: The Request again button

**Files:** Create `staff/components/RequestAgain.tsx`. Modify `staff/lib/baiting.server.ts` (`loadBaitingRequestDetail`), `staff/lib/baiting.types.ts`, `staff/components/BaitingRequestDetail.tsx`, `staff/components/complaint-attention.tsx`, `CONTEXT.md`, `CHANGELOG.md`.

**Interfaces:**
- Consumes: `sendRequestAgain`, `canAskAgain`, `lastTimeText`.
- Produces on `BaitingRequestDetail`: `askAgain: { message: string } | null`, `previousRequest: SupportRef | null`, `nextRequest: SupportRef | null`. `askAgain` is null for technicians and when `nextRequest` exists.

- [ ] **Step 1: Load the three fields.** Find `nextRequest` by `previousRequestId`.
- [ ] **Step 2: Build the button and dialog.** Title "Ask Pestec again?". Text: "This makes a new request for the same place. SBR-… closes when the new one is sent." One field, "Message to Pestec", filled with `lastTimeText`, up to 5000 characters. If the server says another request is open, show the message and a "Send another anyway" checkbox. Show the same results as `sendMutation` in `BaitingRequestDetail.tsx` for test sends, a missing recipient and failed sends, then open the new request.
- [ ] **Step 3: Link the two requests** on both pages: "Asked again on SBR-…" and "Second request for SBR-…". On the complaint, make "Pestec couldn't treat this" link to the request page, where the button is.
- [ ] **Step 4: Add "Repeat Request" to `CONTEXT.md`:** "A new baiting request for a place Pestec could not treat, linked to the one before it. _Avoid_: Resend, which emails the same request again".
- [ ] **Step 5:** Run all tests, the type check and both app builds in parallel. Expected: pass.
- [ ] **Step 6:** In test mode, with test data: report "Could not treat", ask again, and open the new link. Pestec's form shows one card per pin, and the email shows the message.
- [ ] **Step 7:** Commit: `Add the Request again button`.

### Task 4: Mine includes activity I logged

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

### Task 5: Copy the technician on Pestec's report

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
