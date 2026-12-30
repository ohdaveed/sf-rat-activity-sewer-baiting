# Current Work: Activity-to-Pestec UX Copy

Implementation plan: `docs/superpowers/plans/2026-12-30-activity-to-pestec-copy.md`

- [x] Approve the end-to-end copy design.
- [x] Write and self-review the implementation plan.
- [x] Task 1: Define and test the copy contract.
- [x] Task 2: Apply technician activity-save copy and verify it (browser states require an authenticated platform session).
- [x] Task 3: Apply supervisor review-and-send copy and verify the full handoff (browser states require authenticated supervisor data).
- [x] Complete the whole-branch review.

---

# Archived Plan: Source Baiting Requests

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A supervisor can send Pestec one baiting request for one source or a small area, backed by activity from nearby locations, and technicians' reports carry everything Pestec needs.

**Architecture:** Supporting activity gets its own Request Support table (request, activity, covered). It can't be a link between activity and requests: Zite keeps every link between the same two tables in one join table, and that table is what marks activity as sent and takes it out of Review. A source nobody has logged is stored as a Source Type on the request, not as a made-up activity record. Whether activity is covered is worked out when it is read, so a failed request puts it back in Review by itself. Pure rules go in one new tested file, and the server and screens call them.

**Tech Stack:** TypeScript, React, TanStack Router and Query, Zod, Zite database, Google Maps, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-22-source-baiting-requests-design.md`

Branch `feat/source-baiting-requests`, from `main` at `1b0d49b`. The go-live plan this replaces is finished and is in git history.

## Global Constraints

- Zite is the source of truth. Its current database is staging, and a separate one for live data will be built before go-live (`docs/adr/0002-live-data-gets-its-own-database.md`). Finished steps below that say "live database" mean the one now called staging. Adding fields, copying unmerged code to Zite (including for a preview), creating test records, merging and publishing each need a separate yes from David. Merged code is copied to Zite by hand, not automatically.
- Use the words in `CONTEXT.md`: Activity, Visit, Baiting Request. Never "inspection" for a visit.
- Stored `Burrow` is always shown with `treatmentPointLabel` ("Tree well burrow").
- Only supervisors can create these requests. The server reads activity from the database and never trusts signs or levels from the browser.
- Pestec never sees complaints, technician names, notes, or addresses and photos of supporting activity.
- Defaults: 300 feet and 90 days for supporting activity, 150 feet for an area. Nothing ticked in advance.
- Go-live is Tuesday 2027-01-12. The only fallback is Tuesday 2027-01-19. David confirmed this on 2026-12-24. It replaces "mid-January" and the earlier date of 2026-12-29.
- Paths below are under `apps/rat-complaint-reports/src/` unless they start with `apps/` or are at the repo root.
- Unit tests: `cd apps/rat-complaint-reports/src/lib && bun test ./*.test.ts` (179 pass at the start). Pestec app: the same in `apps/pestec-treatment-report/src/lib`. Types: `npm run typecheck` at the repo root.

## Review Focus

1. Activity that supports a request but was never sent or marked covered: it must stay in Review. (Tasks 4 and 7)
2. The connection drops after sending and the supervisor taps Send again: one request, one email. (Task 4)
3. A report queued offline by the older version, without the new required details: it must still sync. (Task 3)
4. A source or area with no logged activity: Pestec's form must work, and reporting it as baited must finish the request. (Task 5)
5. A catch basin filed under a property down the block: the map link must point at the catch basin. (Task 4)

---

### Task 1: Rules for sources and supporting activity

**Files:**
- Create: `lib/source-request.ts`
- Test: `lib/source-request.test.ts`

**Interfaces:**
- Consumes: `haversineFeet` (`baiting-logic`), `highestLevel` (`activity-groups`), `needsTreatment`, `TreatmentPoint`, `LocationSummary` (`locations`), `cutoffDayForRange` (`map-filters`), `MapActivityAreaItem`, `MapPestecLocationItem`, `MapRange` (`activity-map.types`).
- Produces:
```ts
export const SOURCE_TYPES = ['Catch basin', 'Sewer manhole', 'Burrow', 'Area'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];
export const SUPPORT_FEET = [150, 300, 500, 1320] as const;
export const DEFAULT_SUPPORT_FEET = 300;
export const DEFAULT_SUPPORT_RANGE: MapRange = '90';
export const MAX_SUPPORT_FEET = 1320;
export const MAX_SUPPORTING = 100;
export const SAME_SPOT_FEET = 25;
export const AREA_FEET = [100, 150, 250, 500] as const;
export const DEFAULT_AREA_REQUEST_FEET = 150;
export const RECENT_BAIT_DAYS = 30;
export type SourcePoint = { latitude: number; longitude: number };
export type Nearby = MapActivityAreaItem & { feet: number };
export function suggestedSources(areas: readonly MapActivityAreaItem[], center: SourcePoint, feet: number): Nearby[];
export function supportingCandidates(areas: readonly MapActivityAreaItem[], center: SourcePoint, options: { feet: number; range: MapRange; today: string; sourceId?: string }): Nearby[];
export function supportSummary(items: ReadonlyArray<{ locationRecordId: string; location: string; activityLevel: string }>): string;
export function streetSpotAt(point: SourcePoint, locations: readonly LocationSummary[]): LocationSummary | null;
/** The latest day anything was baited within `feet` of the point in the last 30 days, or ''. */
export function recentlyBaited(treatments: readonly MapPestecLocationItem[], center: SourcePoint, feet: number, today: string): string;
export function sourceProblem(input: { source: { activityId: string } | { type: string; latitude: number | null; longitude: number | null; address: string; crossStreet: string; exactSpot: string } | null; supportingIds: readonly string[] }): string;
```

- [x] **Step 1: Add `treatmentPoint: string` to `MapActivityAreaItem`** in `lib/activity-map.types.ts`. In `lib/activity-map.server.ts`, select `a."treatmentPoint"` in the areas query and map it with `text()`. Add `treatmentPoint: ''` to existing test fixtures.
- [x] **Step 2: Write the failing tests.** An `area(id, over)` fixture sits at 37.79, -122.39, dated `2026-12-20`. 0.0005 degrees of latitude is about 182 feet.
```ts
// suggestedSources: catch basins and manholes only, nearest first
assert.deepEqual(suggestedSources([area('far', { treatmentPoint: 'Sewer manhole', latitude: 37.7905 }), area('near', { treatmentPoint: 'Catch basin' }), area('b', { treatmentPoint: 'Burrow' }), area('n', { treatmentPoint: 'None' })], center, 300).map(a => a.id), ['near', 'far']);
// supportingCandidates: drops the source, "none found", no pin, too far, too old
const options = { feet: 300, range: '90' as const, today: '2026-12-22', sourceId: 'source' };
assert.deepEqual(supportingCandidates([area('source'), area('ok'), area('none', { noActivityObserved: true }), area('nopin', { latitude: null }), area('far', { latitude: 37.792 }), area('old', { dateDay: '2026-01-01' })], center, options).map(a => a.id), ['ok']);
// activity already sent still counts as evidence
assert.equal(supportingCandidates([area('sent', { state: 'sent' })], center, options).length, 1);
// supportSummary: distinct locations; falls back to the address when unfiled; singular; empty
assert.equal(supportSummary([item('L1', 'Low'), item('L1', 'High'), item('L2', 'Moderate')]), 'Supported by 3 activities at 2 locations, highest level High');
assert.equal(supportSummary([item('L1', '')]), 'Supported by 1 activity at 1 location');
assert.equal(supportSummary([]), '');
// streetSpotAt: nearest street spot within 25 feet, never a property
assert.equal(streetSpotAt(center, [place('p', { kind: 'Property' }), place('s', { kind: 'Street spot' })])?.id, 's');
assert.equal(streetSpotAt(center, [place('s', { kind: 'Street spot', latitude: 37.7905 })]), null);
// sourceProblem
const pin = { type: 'Catch basin', latitude: 37.79, longitude: -122.39, address: '100 Main St', crossStreet: '', exactSpot: 'NW corner' };
assert.equal(sourceProblem({ source: null, supportingIds: [] }), 'Choose what Pestec should treat.');
assert.equal(sourceProblem({ source: { ...pin, type: 'None' }, supportingIds: ['a'] }), 'Say whether this is a catch basin, manhole, tree well burrow or area.');
assert.equal(sourceProblem({ source: { ...pin, latitude: null }, supportingIds: ['a'] }), 'Drop a pin on the source.');
assert.equal(sourceProblem({ source: { ...pin, address: ' ' }, supportingIds: ['a'] }), 'Enter the nearest address.');
assert.equal(sourceProblem({ source: pin, supportingIds: [] }), 'Tick at least one activity that supports this request.');
assert.equal(sourceProblem({ source: { activityId: 'x' }, supportingIds: [] }), '');
assert.equal(sourceProblem({ source: { ...pin, exactSpot: '' }, supportingIds: ['a'] }), 'Say where exactly, such as "NW corner".');
assert.equal(sourceProblem({ source: { ...pin, type: 'Area', exactSpot: '' }, supportingIds: ['a'] }), 'Enter the nearest intersection.');
assert.equal(sourceProblem({ source: { ...pin, type: 'Area', exactSpot: '', crossStreet: '16th St & Mission St' }, supportingIds: ['a'] }), '');
// recentlyBaited: 25 feet for a single source, the area's own distance for an area
assert.equal(recentlyBaited([bait('2026-12-03'), bait('2026-11-30')], center, 25, '2026-12-22'), '2026-12-03');
assert.equal(recentlyBaited([bait('2026-11-01'), bait('2026-12-10', { treated: 'Not baited' })], center, 25, '2026-12-22'), '');
```
- [x] **Step 3: Run the tests.** Expected: FAIL, module not found.
- [x] **Step 4: Implement the file** to the signatures above. Sort both lists by feet, then id. Range `all` has no cutoff.
- [x] **Step 5: Run the tests and type check.** Expected: all pass.
- [x] **Step 6: Commit** `feat(requests): rules for a treated source and its supporting activity`

### Task 2: Database fields

**Files:** Modify `zite.schema.json` (exported from Zite, not typed by hand)

**Interfaces — produces:**

| Table | Field | Type |
|---|---|---|
| Request Support (new) | `supportKey` | text, `<request id>:<activity id>`, so a retry never adds a row twice |
| Request Support | `request`, `activity` | one link each |
| Request Support | `covered` | checkbox |
| Sewer Baiting Requests | `sourceType` | single select: Catch basin, Sewer manhole, Burrow, Area |
| Sewer Baiting Requests | `areaFeet` | whole number, set only for Area |
| Sewer Baiting Requests | `exactSpot` | text |
| Activity Areas | `exactSpot` | text |
| Activity Areas | `photoSkipped` | checkbox |

`sourceType` is empty when the source is logged activity.

- [x] **Step 1: Yes from David,** given twice: for the first design, then for the Request Support table after the first link had to be removed.
- [x] **Step 2: Add the table first** and check that `Activity Areas__Sewer Baiting Requests` is still a separate link table. It is.
- [x] **Step 3: Add the other fields** and copy the live field definitions into `zite.schema.json`.
- [x] **Step 4: Run the type check** (pass) and **commit** `feat(db): request support table and fields for source requests`

### Task 3: Complete technician reports

**Files:**
- Modify: `lib/locations.ts`, `lib/activity-draft.ts`, `lib/offline-queue.ts`, `lib/activity.server.ts`, `lib/reports.functions.ts`, `lib/activity-spots.server.ts`, `lib/activity-groups.ts`
- Modify: `components/LogActivityForm.tsx`, `components/ActivityAreaDialog.tsx`, `components/ActivityTable.tsx`, `components/ActivityReview.tsx`
- Test: `lib/activity-draft.test.ts`, `lib/locations.test.ts`

**Interfaces — produces:** `DraftPin.treatmentPoint` can also be `'Not sure'`, which `pinPayload` sends as nothing: blank already means nobody has said, and Review already asks the supervisor. No new database choice. `DraftPin`, the offline payload and `ReviewSpot` gain `exactSpot: string` and `photoSkipped: boolean`; `pinProblem(pin: DraftPin, waitingPhotos?: number): string`.

- [x] **Step 1: Write the failing tests.** Replace "needs nothing but the pin" and keep its payload checks.
```ts
const basin = { ...pin(), treatmentPoint: 'Catch basin' as const, signs: ['Droppings' as const], signLevels: { Droppings: 'High' as const }, exactSpot: 'NW corner', photoSkipped: true };
assert.equal(pinProblem(pin()), 'Choose what Pestec should treat here, or "Not sure".');
assert.equal(pinProblem({ ...pin(), treatmentPoint: 'None' }), '');
assert.equal(pinProblem({ ...pin(), treatmentPoint: 'Not sure' }), '');
assert.equal(pinProblem(basin), '');
assert.equal(pinProblem({ ...basin, signs: [], signLevels: {} }), 'Add at least one sign or pest.');
assert.equal(pinProblem({ ...basin, signs: [], signLevels: {}, pests: ['Rats'] }), '');
assert.equal(pinProblem({ ...basin, exactSpot: ' ' }), 'Say where exactly, such as "NW corner".');
assert.equal(pinProblem({ ...basin, photoSkipped: false }), 'Add a photo, or tick "Couldn\'t take a photo".');
assert.equal(pinProblem({ ...basin, photoSkipped: false }, 1), ''); // photo waiting on the phone
assert.equal(pinPayload({ ...pin(), treatmentPoint: 'Not sure' }, 'group-0001').treatmentPoint, undefined);
```
- [x] **Step 2: Run them (FAIL), implement, run again (PASS).** Keep the existing level and whole-number checks. A draft saved before this change opens with both new fields empty.
- [x] **Step 3: Update the form.** Under the treatment choice add "Where exactly?" (200 characters, hint "Pestec sees this. Example: NW corner, in front of the bus stop.") and, under Photos, a "Couldn't take a photo" box that shows only while there is no photo. "Not sure" stays in Review for a supervisor to settle.
- [x] **Step 4: Don't enforce the new rules on the server.** Reports queued offline by the older version must still sync. In Review, show "No photo: couldn't take one" or "Missing: photo, exact spot" on activity that lacks them.
- [x] **Step 5: Run the tests, type check and a 390px browser check. Commit** `feat(activity): ask for what Pestec needs before a pin is sent`

### Task 4: Save and send a source request

**Files:**
- Create: `lib/source-request.server.ts`, `lib/source-request.functions.ts`
- Modify: `lib/activity-review.server.ts`, `lib/activity-review.functions.ts`
- Test: `lib/source-request.test.ts`

**Interfaces:**
- Consumes: Task 1; `createLocation`, `loadLocations`, `resolveLocation` (`locations.server`); `loadReviewSpots`; `ensureRequestNumber`, `sendRequestsToPestec`.
- Produces:
```ts
export type SourceRequestInput = {
  submissionKey: string;
  source: { activityId: string } | { type: SourceType; latitude: number; longitude: number; address: string; crossStreet?: string; zipCode?: string; exactSpot?: string; areaFeet?: number };
  supportingIds: string[]; confirmOpen: boolean; additionalInformation?: string; photoUrls: string[];
};
export async function sendSourceRequest(input: SourceRequestInput, user: User): Promise<{ id: string; requestNumber: string; sent: boolean; deliveryReason: string }>;
export const sendSourceBaitingRequest; // signedInFn POST, requireSupervisor(context.user, 'send baiting requests')
// in source-request.ts
export function supportProblem(requestedIds: readonly string[], found: ReadonlyArray<{ id: string; latitude: number | null; longitude: number | null; noActivity: boolean }>, source: SourcePoint): string;
export function mainPoint(location: SourcePoint | null, newSpots: ReadonlyArray<{ treatmentPoint: string; latitude: number | null; longitude: number | null }>): SourcePoint | null;
// BatchItemInput gains: supportingIds?: string[]
```

- [x] **Step 1: Write the failing tests.** `supportProblem`: all within 1,320 feet returns `''`; a missing id or a `noActivity` record returns `'Some of the supporting activity was moved or removed. Go back and check it again.'`; one farther away returns `'Some of the supporting activity is too far from the source.'`; more than 100 ids returns `'Choose up to 100 supporting activities.'` `mainPoint`: exactly one treatable spot with a pin returns that pin; none or several return the location's point.
- [x] **Step 2: Run them (FAIL), implement, run again (PASS).**
- [x] **Step 3: Extend `saveRequest`.** `RequestPlan` gains `supporting: ReviewSpot[]` and `placed: { type: SourceType; exactSpot: string; areaFeet: number | null } | null`, plus `place: { latitude: number; longitude: number; address: string; crossStreet: string; zipCode: string }`, which supplies the request's coordinates and address. `locationRecord` still links the location. After saving the request, add one `requestSupport` row per supporting activity with `bulkCreate` matched on `supportKey`; if that fails, delete the request. Deleting a request also deletes its rows. `sendBatch` passes the location's own address with `mainPoint(...)` as the coordinates, which fixes the map link for Review requests too. When `newSpots` is empty, take only signs, sign levels, activity level and date from `mergeSpots(supporting)`. Complaints, photos, pests and catch basin notes always come from `newSpots`, so nothing about supporting locations reaches Pestec. Export `saveRequest`, `requestsAt`, `reviewLocation` and `takenEarlier`.
- [x] **Step 4: Implement `sendSourceRequest`** in this order:
  1. If a request already has this `submissionKey`, skip to step 7.
  2. Load the source. Logged: `loadReviewSpots({ ids: [activityId] })`; it must be unsent, need treatment, and have a pin and a location, or throw `CONFLICT` asking the supervisor to refresh or choose its location in Review. Placed: use the point sent.
  3. Load the supporting spots with `loadReviewSpots({ ids })`. Run `sourceProblem`, then `supportProblem` measured from the source's own point.
  4. Find the location. Logged: the one it is filed under. Placed: `streetSpotAt`, or none yet.
  5. If there is a location, block when it has an unsent request. If it has an open one and `confirmOpen` is false, throw the same message `sendBatch` uses.
  6. Only now create a missing location, with `createLocation`, kind `Street spot` and key `source:${submissionKey}`. Save with `place` set to the source's own point and address, `newSpots` holding only the logged source (or empty), and `sentSpots: []`, so Pestec gets one source and no older activity. Other activity at that location stays in Review. For a logged source, run `takenEarlier` and delete the new request if it returns true.
  7. Number it and call `sendRequestsToPestec([id], user.id)`. Treat `already_sent` as sent.
- [x] **Step 5: List unsent placed-source requests in Review.** `loadReviewBoard` builds `saved` from activity on a request, and these have none. Also add requests that have a `sourceType` and no `sentToPestecAt`, with `pins: 0`, and have the row read "Source placed on the map" when `pins` is 0.
- [x] **Step 6: Add `supportingIds` (max 100, optional) to the batch validator and `sendBatch`,** with the same `supportProblem` check measured from the request's point.
- [x] **Step 7: Run the tests and type check. Then ask David for a yes to copy this branch to Zite for a preview and to create and delete test records.** Say whether the preview uses the live database. That yes covers the preview checks in Tasks 4 to 7 only.
- [x] **Step 8: Test in the preview** in test-email mode. Expected results:
  - Same key sent twice: one request, one email, supporting activity still in Review, test send listed under "Requests not sent yet".
  - Catch basin filed under a location with a different pin: the request has the catch basin's coordinates.
  - Deleted supporting activity: the "moved or removed" message and no new request.
  - **Result (2026-12-22, Zite commit `57589fe`, server code run against the live database, test records deleted):** all as expected. One request held three supporting activities, and one activity supported two requests. After Pestec reported "Could not treat", covered activity went back to Review. A repeated send in test mode makes a second test email, so "one email" can only be seen on a real send.
- [x] **Step 9: Commit** `feat(requests): send Pestec one request for a source or area`

### Task 5: What Pestec sees

**Files:**
- Create: `lib/attachments.ts` (move `cleanAttachments` here from `reports.server.ts`, so that file can import `loadReviewSpots` without a circular import)
- Modify: `lib/reports.server.ts`
- Modify: `apps/pestec-treatment-report/src/lib/pestec.server.ts`, `lib/pestec-form.ts`, `components/TreatmentForm.tsx` in that app
- Test: `apps/pestec-treatment-report/src/lib/pestec-form.test.ts`, `lib/pestec-status.test.ts`

**Interfaces — produces, in `pestec-form.ts`:** `placedSource(request)` returns one spot in the shape `listRequestSpots` returns, or `null`. `areaInstruction(request): string`. Both take the request's `sourceType`, `areaFeet`, `crossStreet`, address, ZIP code, coordinates, `exactSpot` and `dateActivityObserved`, all nullable. The shape gains `exactSpot: string`.

- [x] **Step 1: Write the failing tests.** `placedSource` is `null` for no `sourceType` and for `Area`. For `Catch basin`, `structuresToTreat([placedSource(request)!])` has one `Catch basin` entry, `activity` is `'Activity nearby'`, `sentBefore` is `false`, and `time` and `severity` are `''`. `areaInstruction` for 150 feet and cross street `16th St & Mission St` is `'Check catch basins and manholes within 150 feet of 16th St & Mission St. Add a card for each one you check.'`, and `''` for other types. In the status test: no requested points and one baited row is `Treated`; one unbaited row is `Could not treat`.
- [x] **Step 2: Run them (FAIL where new), implement, append `placedSource` in `listRequestSpots`, and show `areaInstruction` above the cards. Run again (PASS).**
- [x] **Step 3: Update the staff app to match.** `loadRequestedPoints` adds a placed source, but nothing for an area. `prepareRequest` accepts a request with a `sourceType` and no activity. The email gains "Where exactly" (per activity and for a placed source), the area instruction under "Apply pesticide at", and a "Supporting activity" row with `supportSummary(...)`. Leave out the activity table when it has no rows. Complaint notes and staff Notes stay out.
- [ ] **Step 4: Run both test suites and the type check. In the preview, open the test email and Pestec link** for a placed catch basin and an area. Expected: no supporting addresses, names, notes or complaint numbers, and each request reads Treated once one point is reported as baited.
  - **Result (2026-12-22):** the email and the data behind Pestec's form were checked for a placed source, an area and a logged source, and none of the supporting details were in them. Treated and Could not treat came out right. Still open: nobody has looked at the form in a browser, because the email link opens the published form. The trial covers that.
- [x] **Step 5: Commit** `feat(pestec): placed sources, areas and exact spots`

### Task 6: Request screen, opened from the map

**Files:**
- Create: `components/SupportingActivityPicker.tsx`, `components/SourceRequest.tsx`, `components/StaffNotes.tsx`, `routes/_app/map_.request.tsx`
- Modify: `components/ActivityMap.tsx`, `lib/source-request.functions.ts`

**Interfaces:**
- Consumes: Tasks 1 and 4, `LocationPicker`, `getActivityMapData`, `NoteTimeline`.
- Produces: `SupportingActivityPicker({ areas, center, today, sourceId, value, onChange }: { areas: MapActivityAreaItem[]; center: SourcePoint; today: string; sourceId?: string; value: string[]; onChange: (ids: string[]) => void })`. `StaffNotes({ complaintIds }: { complaintIds: string[] })`. `listNotesForComplaints` (GET, supervisors only, up to 20 complaints). Route `/map/request` with search `{ area?: string; lat?: number; lng?: number }`.

- [x] **Step 1: Build the picker.** Distance and date selects, then a checkbox row per activity: address, signs, level, date, feet away, and "Already sent" where true. Changing distance or dates keeps what is ticked and shows ticked rows even when they fall outside the filter. Empty text: "No other activity within {feet} feet."
- [x] **Step 2: Build the screen as one page:** What to treat, Supporting activity, Check and send.
  - Suggested sources are radio options. "Somewhere else" opens `LocationPicker` with the type, address and "Where exactly?" fields.
  - "Area around this pin" asks for the nearest intersection and a distance (starts at 150).
  - Show nearby complaints for context, marked as not usable as evidence.
  - Show `sourceProblem` beside Send, `recentlyBaited` as a warning that doesn't block, and the open-request tick box after the server reports a conflict.
  - Include "Message to Pestec".
  - Keep one `crypto.randomUUID()` key while the page is open. Afterward, link to the request and refresh the same queries `BatchDraft` does. If map data was truncated, say that older activity may be missing.
- [x] **Step 3: Add `StaffNotes`** here and in Review's batch draft, for complaints linked to the source only. Heading: "Staff only, not sent to Pestec". No copy button.
- [x] **Step 4: Add "Request sewer baiting here"** for supervisors to the map sheet, both for one activity (passing `area`, `lat`, `lng`) and for a stack of pins at one spot (passing `lat`, `lng`). A wider cluster still zooms in when tapped, so also add the button beside **Area history**, passing the map's center. Keep "Check and send". Non-supervisors opening the route see the message Review shows them.
- [x] **Step 5: Run the type check, then check at 390px and 1280px** with a clean console: a logged source, a placed pin, an area, no nearby activity, a recently baited source, and an open request at the source.
- [x] **Step 6: Commit** `feat(map): request sewer baiting for a source or area`

### Task 7: Show the connection and clear covered activity

**Files:**
- Modify: `lib/activity-map.types.ts`, `lib/activity-map.server.ts`, `lib/activity-groups.ts`, `lib/activity-spots.server.ts`, `lib/activity-review.server.ts`, `lib/source-request.ts`, `lib/source-request.server.ts`, `lib/source-request.functions.ts`, `lib/baiting.types.ts`, `lib/baiting.server.ts`
- Modify: `components/ActivityMap.tsx`, `components/BaitingRequestDetail.tsx`, `components/ActivityReview.tsx`
- Test: `lib/source-request.test.ts`, `lib/activity-groups.test.ts`

**Interfaces — produces:**
```ts
export type SupportLink = { id: string; requestNumber: string; supportingIds: string[]; coveredIds: string[]; sent: boolean; pestecStatus: string; baited: boolean };
export type ActivitySupport = { supports: Array<{ id: string; requestNumber: string }>; coveredBy: { id: string; requestNumber: string } | null };
export function supportByActivity(requests: readonly SupportLink[]): Map<string, ActivitySupport>;
export function canCoverTogether(spots: ReadonlyArray<{ id: string; treatmentPoint: string }>): string[]; // ids, without tree well burrows
export async function setCovered(input: { requestId: string; activityIds: string[]; covered: boolean }): Promise<void>; // supervisors only
// ReviewSpot gains: supports, coveredBy. waitsForReview is false when coveredBy is set.
```

- [x] **Step 1: Write the failing tests:**
  - Two requests sharing activity `a` give it both `supports` entries.
  - `coveredBy` is set for `Awaiting Pestec`, `Responded` and `Treated`. It is `null` for `Could not treat`, and for `Closed` with `baited: false`. `Closed` with `baited: true` still covers.
  - Covered by one failed and one treated request: still covered.
  - `canCoverTogether` leaves out `Burrow`.
  - `waitsForReview` is false for covered activity and true again when its request fails.
- [x] **Step 2: Run them (FAIL), implement, run again (PASS).** Coverage is worked out when it is read, so failed or deleted requests put activity back in Review with no extra step.
- [x] **Step 3: Load `requestSupport` rows with raw SQL** through their own join tables (`RequestSupportSewerBaitingRequests`, `ActivityAreasRequestSupport`; check the names `zitejs sync` prints). Read every page. Ignore rows whose request or activity is gone.
- [x] **Step 4: `setCovered`** updates `covered` on that request's `requestSupport` rows only, on a request that was sent (`sentToPestecAt`, or `demoSentAt` during the demo).
- [x] **Step 5: Map:** selecting a request outlines its supporting pins. Activity details show "Supports SBR-…" and "Covered by SBR-…" with links.
- [x] **Step 6: Request page:** source type or area, `supportSummary`, the supporting list, and **Mark as covered** for the ticked ones, with tree well burrows listed separately and never ticked together. When Pestec reports the source as treated, show "7 activities still in Review. Mark them as covered?" Covered activity has **Put back in Review**.
- [x] **Step 7: Review:** show "Supports SBR-…" on waiting activity. Add **Add nearby activity** to each location in the batch draft, using the picker centered on that location, and `recentlyBaited` as a warning.
- [x] **Step 8: Run the tests, type check and browser checks** at 390px and 1280px, including a location with no supporting activity, which must look as it does today.
- [x] **Step 9: Commit** `feat(requests): show supporting activity and clear what is covered`

### Task 8: Docs, trial and release

**Files:** Modify `CONTEXT.md`, `README.md`, `CHANGELOG.md`, `context/app-specification.md`, both apps' `OVERVIEW.md`

- [x] **Step 1: Add to `CONTEXT.md`:** **Source**: the catch basin, manhole, tree well burrow or area a baiting request asks Pestec to treat. **Supporting Activity**: activity near a source that shows why it needs treatment; the request does not treat it. **Covered**: supporting activity a supervisor has cleared from Review because a baiting request deals with it. Change **Baiting Request** to "A request for Pestec to treat one location, source or area".
- [x] **Step 2: Update the other docs,** then run both test suites and the type check, review the branch, push and open a pull request.
- [ ] **Step 3: Trial, with emails going to a test address:** one technician logs the activity, one supervisor sends an area request, and David fills in Pestec's form from the email.
- [ ] **Step 3a: Before the trial and go-live, save Pestec's email address and the bait products in Zite.** On 2026-12-22 there was no Pestec recipient, so nothing can be sent, and "Other" was the only bait product. Use a test address for the trial in staging. Save Pestec's real one only in the live database, at go-live.
- [ ] **Step 3b: Before go-live, build the live database.** Follow `docs/superpowers/plans/2026-12-29-live-database.md`. This replaces deleting the demo records: they stay in staging. Each part that changes Zite needs David's yes.
- [x] **Step 4: Ask David before merging, before the final copy to Zite, and before publishing.** Done 2026-12-22: PR #64 merged (`8973e15`), both apps published from Zite commit `043425b` with email test mode on. The trial checks the live map and one test request.

## Decided

- Go-live is Tuesday 2027-01-12, with Tuesday 2027-01-19 as the only fallback. Everything here goes in before it. The earlier dates, publish by 2026-12-26 and go-live on 2026-12-29, no longer apply.
- Only logged activity counts as evidence. Complaints are shown for context.
- Only supervisors make these requests.
- Supporting activity can be up to a quarter mile away. Activity already sent can still be used.
- One activity can support several requests.
- An area request is done once one point is baited.
- A placed source within 25 feet of an existing street spot uses that location.
- A placed source or area needs at least one supporting activity. A logged source needs none.
- "Baited recently" means the last 30 days. It warns and never blocks.
- Pestec never gets complaint notes. Supervisors see them while writing the message.
- Requests from Review can still list several points at one location. The main map link then uses the location's pin, and each point keeps its own GPS link.

## Log activity by pest (branch `feat/log-activity-by-pest`)

David approved this on 2026-12-22, including the database changes in step 1. The trial above waits for it. Merging, copying to Zite and publishing each need a new yes.

**Decisions**
- The technician picks what they saw: Rats, Mosquitoes, Cockroaches, Other. Each pick opens only its own questions. Unpicking hides them, keeps the answers on the phone, and leaves them out of what is saved.
- Rats: signs (at least one), how many for Live Rodent and Burrows (1, 2 to 4, 5 or more, saved as Low, Moderate, High), what to treat, then a corner or side of the street plus a note.
- Mosquitoes: where the water is, life stage, level, and pesticide the technician applied (product, amount, unit). Every mosquito report emails the alert list.
- Cockroaches: where. Other: what it was. Mice go under Other. Old records and phones that still send "Mice" keep working.
- Only rats can wait in Review. Without rats the pin is saved with nothing to treat, and it can't support a baiting request.
- "Sewer manhole" is shown as "PG&E vault" in both apps and in emails. The saved value stays "Sewer manhole".
- Water source and cockroach location are text, because they can hold several choices and a description. The "Other" pest goes in the existing Other Activity field.

**Steps**
- [x] 1. Live database, Activity Areas: add Standing Water Source, Mosquito Life Stage, Mosquito Level, Pesticide Product, Pesticide Amount, Pesticide Unit, Cockroach Location, and the "Mosquitoes" choice in Pests Observed. Copy the new schema into the repo.
- [x] 2. Draft, checks and payload per pest, with tests, including drafts and queued pins from the old form.
- [x] 3. Save, mosquito alert email, and the summary supervisors see.
- [x] 4. The form.
- [x] 5. "PG&E vault" wording in both apps.
- [x] 6. Tests, types, browser check on phone and desktop, docs, fresh review, PR.
- [x] 7. Preview in Zite with labelled test records. Zite draft `34de00b` replaced the mosquito draft on 2026-12-22; both apps match this branch. Saving, retry, Review, map, location page and the reports list passed against the live database, one test alert went to Mailtrap, and the nine test records were deleted. The draft's Fillout connection in Zite's root `zite.config.json` was left alone.
- [ ] 8. David looks at the preview and the test alert, then ask before merging and publishing.

### Combining the Zite draft (issue #66)

David approved this on 2026-12-22: one form, one set of fields, on this branch only. His Zite draft and the live database stay as they are until he says otherwise.

- The form stays pest first. From his draft it takes: field visit or backdated report, the standing water question, the BTI products, the Mosquito reports page and the name "SF Vector Activity and Treatment Tracker".
- Fields kept from his draft: Mosquito Report Type, Mosquito Observed At, Mosquito Standing Water. Not used: Mosquitoes Seen, Mosquito Activity Level, Mosquito Source Type, Mosquito Treatment Applied, Mosquito Product, Mosquito Amount Used, Other Mosquito Product, Mosquito Notes. David approved deleting those eight on 2026-12-25; all were empty.
- The app suggests field visit or backdated from GPS (100 feet), and the technician can change it.
- On phones the reports page opens from the map, so the bottom bar keeps five items.

- [x] 6a. Form, saving, alert, staff summary and reports page, with tests.
- [x] 6b. Browser check, docs, fresh review, CI.

## Pesticide records and treatment failures (branch `feat/pesticide-records`)

David approved this design on 2026-12-22, for go-live (now mid-January 2027). Changing the live database, copying to Zite, creating test records, merging and publishing each need a new yes. Terms are in `CONTEXT.md`.

**Decisions**
- The form starts with the pests seen. Pesticide is asked only under Mosquitoes, for any water source. Technicians commonly use FourStar and CocoBear together, and sometimes only one, so they tap one or both and each has its own amount. One missing product never blocks sending.
- The technician who applied it logs it. There is no "applied by" question.
- Each product used is its own record in a new Pesticide Applications table: product, registration number, amount, unit, when, where, who. Archiving a complaint never hides it. The three pesticide fields on Activity Areas are no longer written.
- Products are a list in the code: FourStar Briquets (83362-3-AA, briquets) and CocoBear (8329-93-AA, fl oz). "Other" needs a name, the registration number from the label, and a unit. Supervisors' instruction is one briquet per catch basin, so the amount starts at 1 there and can be changed. The FourStar version is the 45 day briquet (David, 2026-12-23). Its label shows EPA Reg. No. 83362-3, the same as the 90 day label, so the saved number is right.
- The technician who logged a record, or a supervisor, can correct it at any age. Old value, reason, who and when are kept. Records are never deleted, only marked as entered by mistake.
- Egg raft is a life stage. Alone, or with adults only, it is a mosquito report, not a failure.
- Any activity logged on a complaint, rats or another pest, makes it Inspected, shown as "Activity logged" (David, 2026-12-26). Before, no rats picked meant "No Activity", after a warning.
- Larvae or pupae in a public catch basin wait in Review. A supervisor sends Pestec a Treatment Failure Notice, due in 7 days, and marks it resolved. It is not a baiting request. Pestec sees place, corner, map pin, date, life stage, level, photos and pesticide applied; never names, staff notes or complaint details.
- State report (3 CCR 6627, form DPR-PML-060, use code 50): monthly, due by the 10th. Nader files it. Its units are lb, oz, pt, qt and gal, so briquets are converted at 0.48 oz each (David, 2026-12-22).

**Watch for**
- The activity saves but its pesticide records don't: the retry must add them, and must not be treated as already done.
- Several pins on one complaint, some with rats and some without, in any order, or synced later from a phone.
- Drafts and queued pins from the current form, which hold one product, and "BTI Dunk" or "BTI Granules".
- A backdated report near midnight: the application's day is San Francisco's.
- A correction to a record whose complaint is archived or closed.

**Steps**
- [x] 1. Rules without database changes, tests first: egg raft, one or both products with old drafts carried over, complaint status, and what counts as a treatment failure.
- [x] 2. Ask David, then change the live database: "Egg raft" in Mosquito Life Stage, and the Pesticide Applications and Treatment Failures tables. Copy the schema into the repo.
- [x] 3. Save pesticide records with the activity, safe to retry. Show them in the alert, map, location page and Mosquito reports.
- [x] 4. The form: both products, egg raft, corner and photo for a catch basin with larvae or pupae, and the "No Activity" warning.
- [x] 5. Correct a pesticide record.
- [x] 6. Treatment failures in Review, the notice to Pestec, and marking it resolved. This slips first if time runs short; supervisors then phone or email Pestec.
- [x] 7. Tests, types, browser check on phone and desktop, docs, fresh review, PR.
  - Known limits: two corrections saved at the same instant can lose one, because Zite has no conditional update. If a sent notice can't be saved, sending it again may give Pestec a second copy.
  - In the preview, note which address serves uploaded photos, then allow only that one in outgoing emails.
  - Answered 2026-12-23: technicians use the 45 day FourStar briquet. The form keeps the name FourStar Briquet; nothing to change.
- [ ] 8. Ask David, then preview in Zite with labelled test records.
  - 2026-12-23: copied to the Zite draft (Zite commit 83ba8d5, all 33 files match) and built. Not published.
  - Passed on the live database: two products saved as two records, a retry added none, an older phone's product was saved, both treatment failures were found, and one was marked "Not a failure".
  - The notice for TEST 1 (TF-261223-76F961) was accepted by Mailtrap and still shows as waiting, as a test send should.
  - At go-live: save Pestec's real address in the live database's Settings, never in staging's. As of 2026-12-23 it is David's own @sfdph.org address, as a test recipient. While it is saved, nothing reaches Pestec.
  - Still to test: David reads the notice in Mailtrap, correcting a record on screen, and a photo upload with its storage address.
  - Mailtrap refused one mosquito alert when two were sent within about a second (its limit). Leave a few seconds between tests.
  - 2026-12-23: products renamed to FourStar Briquet and CocoBear Oil. Staff app published at David's request (Zite commit a088436). Pull request #68 is not merged yet.
  - 2026-12-23: pull requests #68 to #71 merged and published (pest icons with counts, queue map, navigation links). Live Zite commit: 0d919c7.
  - To delete after testing, with David's yes: activities a6762777-09ed-408f-a403-cdb2a576f961 (TEST 1) and 61950ed9-15ee-4821-9355-6b5ff317b92a (TEST 2), their three pesticide records (keys start TEST-pesticide-20261223), and treatment failure TF-261223-17B92A.
- [x] 9. Ask David, then merge and publish.
  - 2026-12-23: published at Zite commit 8c04981 and merged as pull request #68, both with David's yes. It adds several corners, mosquito and cockroach pins, repeat catch basins and directions links.
  - Not tested yet: an alert or notice for a real repeat catch basin, and directions on a phone.

**Tables for step 2**
- Pesticide Applications: Application Key (primary, also stops duplicates), Activity (link), Product, Registration Number, Amount, Unit, Applied At, Applied By (user), Location, Cross Street, ZIP Code, Latitude, Longitude, Entered By Mistake, Corrections. The place is copied so the record stands alone.
- Treatment Failures: Notice Number (primary), Activity (link), Status (Waiting, Sent, Resolved, Not a failure), Sent At, Sent By, Due Date, Resolved At, Resolved By, Resolution Note.

**After go-live:** Nader's monthly report page (before 2027-02-10), Pestec's online reply, mosquito checks that found none, correcting other mosquito answers, and Pestec's findings on the Mosquito reports page.

## Pestec page: stop losing reports (branch `fix/pestec-report-safety`)

David approved starting on 2026-12-23, after a review of the Pestec page. Merging, copying to Zite and publishing each need a new yes. No database change.

**Decisions**
- Answers to questions that are no longer on screen are never checked or sent.
- Pestec's page says a request is closed, but not why. A report for work already done can still be sent.
- A visit can't be dated before the day DPH made the request. The sent date moves when a request is sent again, so it isn't used.
- DPH's exact spot shows on each card and is saved as the first line of that place's notes, because there is no field for it. The address stays as DPH sent it, since finished requests are matched on it.
- A saved visit is never replaced by surprise. If the answers differ, nothing is saved and the page asks.
- The hidden "website" field is removed. The signed link already keeps strangers out, and autofill could have thrown a report away.

- [x] 1. Rules and saving: hidden answers, dates, edits that tell staff, retries that save changes, with tests.
- [x] 2. The page: separate drafts, latest version before an edit, photos that can't go missing, closed notice, spot on each card.
- [x] 3. Browser check on a phone-sized screen, independent review, docs, CI.

## Added to PUR button (branch `feat/added-to-pur`)

David asked for this on 2026-12-23: staff use the Mosquito reports page to enter pesticide in the state's Pesticide Use Report (PUR), so each report needs a button that marks it as added. The live database change, merging, copying to Zite and publishing each need a new yes.

**Decisions**
- One button for each report. It marks every pesticide record on it. Reports without pesticide don't show it.
- Any signed-in staff member can mark or undo. The name and time are kept.
- Each mark saves the values entered in PUR (not the wording). A later correction is compared with it, so the page lists what to add, change or remove, and Undo goes back one mark.
- Marking is refused if the record was corrected after the page loaded.

- [x] 1. Rules, saving, button, tests.
- [x] 2. Browser check at phone size, independent review, CI.
- [x] 3. (Done 2026-12-23 with David's yes, field id `frY1ZxfYKXF`.) Ask David, then add one long text field, "PUR History", to Pesticide Applications in the live database. Copy its id into `zite.schema.json`. The list won't load without it, so this comes before publishing.
- [x] 4. (Done 2026-12-23 with David's yes: PR #95, Zite commit `188d3d5`.) Ask David, then merge, copy to Zite and publish.

## PUR filter and undo record (branch `feat/pur-filter`)

David approved building this on 2026-12-23. Merging, copying to Zite and publishing each need a new yes. No database change.

**Decisions**
- The filter includes reports corrected after they were added to PUR, because PUR needs changing. That's why it says "To do in PUR" and not "Not added" (David renamed it from "Still to enter in PUR" on 2026-12-25).
- The filter uses the button's own rule (`purTask`), not a second copy in SQL.
- An undone mark stays in PUR History with who undid it and when. Marks saved before this still work.
- Any signed-in staff member can still mark and undo, because whoever files in PUR may not be a supervisor.

- [x] 1. Rules, filter, undo record, tests.
- [x] 2. Browser check at phone size, independent review, CI.
- [x] 3. (Done 2026-12-23 with David's yes: PR #102, live at Zite commit `af46bd3`.) Ask David, then merge, copy to Zite and publish.

## Dec 29 design critique: what is left (branches `fix/phone-list-start`, `fix/treatment-failures-paging`, `fix/map-request-button`)

David approved building this on 2026-12-30. Merging, copying to Zite and publishing each need a new yes. No database change. Findings 1 to 4 were already fixed in #250, #252, #254 and #256.

- [x] 1. Phone lists: Locations filters behind a Filters button, intro lines hidden on phones (Locations, PUR Log). Closes `records-4` in #232.
- [x] 2. (#274) Treatment failures: 25 rows at a time with Show more, reports that can be sent listed first.
- [x] 3. (#275) Activity map: a plain Request baiting button instead of the map center one (`field-14` in #232). Send to Pestec says what is missing. "1 activity" on the complaint map. "SF Vector Tracker" in the phone header.
