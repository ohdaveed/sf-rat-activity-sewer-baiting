# Source Baiting Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A supervisor can send Pestec one baiting request for one catch basin, manhole or tree well burrow, backed by activity from any number of nearby locations.

**Architecture:** Supporting activity gets its own link on Sewer Baiting Requests. The existing Activity Area link can't be reused: it is what marks activity as sent and takes it out of Review. A source nobody has logged is stored as a Source Type on the request, not as a made-up activity record. Pure rules go in one new tested file, and the server and screens call them.

**Tech Stack:** TypeScript, React, TanStack Router and Query, Zod, Zite database, Google Maps, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-22-source-baiting-requests-design.md`

Branch `feat/source-baiting-requests`, from `main` at `1b0d49b`. The go-live plan this replaces is finished and is in git history.

## Global Constraints

- Zite is the source of truth and its database is live. Adding fields, copying code to Zite (including for a preview), creating test records, merging and publishing each need a separate yes from David.
- Use the words in `CONTEXT.md`: Activity, Visit, Baiting Request. Never "inspection" for a visit.
- Stored `Burrow` is always shown with `treatmentPointLabel` ("Tree well burrow").
- Only supervisors can create these requests. The server reads activity from the database and never trusts signs or levels from the browser.
- Pestec never sees complaints, technician names, notes, or addresses and photos of supporting activity.
- Defaults: 300 feet, 90 days. Nothing ticked in advance.
- Paths below are under `apps/rat-complaint-reports/src/` unless they start with `apps/` or are at the repo root.
- Unit tests: `cd apps/rat-complaint-reports/src/lib && bun test ./*.test.ts` (179 pass at the start). Pestec app: the same in `apps/pestec-treatment-report/src/lib`. Types: `npm run typecheck` at the repo root.

## Review Focus

1. Activity that supports a request but was never sent itself: it must stay in Review. (Task 3)
2. The connection drops after sending and the supervisor taps Send again: one request, one email. (Task 3)
3. A pin dropped where a street spot already exists: reuse that location instead of adding a second one. (Task 1)
4. A source with no logged activity: Pestec's form must list it, and reporting it as baited must finish the request. (Task 4)
5. Supporting activity deleted or archived while the supervisor is choosing: a clear message, with nothing saved. (Task 3)
6. A logged catch basin filed under a property down the block: the map link and marker must point at the catch basin. (Task 3)
7. A dropped-pin request that was saved but not emailed: it must be listed in Review under "Requests not sent yet", or it blocks that location with no visible reason. (Task 3)

---

### Task 1: Rules for sources and supporting activity

**Files:**
- Create: `lib/source-request.ts`
- Test: `lib/source-request.test.ts`

**Interfaces:**
- Consumes: `haversineFeet` (`baiting-logic`), `highestLevel` (`activity-groups`), `needsTreatment`, `TreatmentPoint`, `LocationSummary` (`locations`), `cutoffDayForRange` (`map-filters`), `MapActivityAreaItem`, `MapRange` (`activity-map.types`).
- Produces:
```ts
export const SOURCE_TYPES = ['Catch basin', 'Sewer manhole', 'Burrow'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];
export const SUPPORT_FEET = [150, 300, 500, 1320] as const;
export const DEFAULT_SUPPORT_FEET = 300;
export const DEFAULT_SUPPORT_RANGE: MapRange = '90';
export const MAX_SUPPORT_FEET = 1320;
export const MAX_SUPPORTING = 100;
export const SAME_SPOT_FEET = 25;
export type SourcePoint = { latitude: number; longitude: number };
export type Nearby = MapActivityAreaItem & { feet: number };
export function suggestedSources(areas: readonly MapActivityAreaItem[], center: SourcePoint, feet: number): Nearby[];
export function supportingCandidates(areas: readonly MapActivityAreaItem[], center: SourcePoint, options: { feet: number; range: MapRange; today: string; sourceId?: string }): Nearby[];
export function supportSummary(items: ReadonlyArray<{ locationRecordId: string; location: string; activityLevel: string }>): string;
export function streetSpotAt(point: SourcePoint, locations: readonly LocationSummary[]): LocationSummary | null;
export function sourceProblem(input: { source: { activityId: string } | { type: string; latitude: number | null; longitude: number | null; address: string } | null; supportingIds: readonly string[] }): string;
```

- [ ] **Step 1: Add `treatmentPoint: string` to `MapActivityAreaItem`** in `lib/activity-map.types.ts`. In `lib/activity-map.server.ts`, select `a."treatmentPoint"` in the areas query and map it with `text()`. Add `treatmentPoint: ''` to existing test fixtures.
- [ ] **Step 2: Write the failing tests.** An `area(id, over)` fixture sits at 37.79, -122.39, dated `2026-12-20`. 0.0005 degrees of latitude is about 182 feet.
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
const pin = { type: 'Catch basin', latitude: 37.79, longitude: -122.39, address: '100 Main St' };
assert.equal(sourceProblem({ source: null, supportingIds: [] }), 'Choose what Pestec should treat.');
assert.equal(sourceProblem({ source: { ...pin, type: 'None' }, supportingIds: ['a'] }), 'Say whether this is a catch basin, manhole or tree well burrow.');
assert.equal(sourceProblem({ source: { ...pin, latitude: null }, supportingIds: ['a'] }), 'Drop a pin on the source.');
assert.equal(sourceProblem({ source: { ...pin, address: ' ' }, supportingIds: ['a'] }), 'Enter the nearest address.');
assert.equal(sourceProblem({ source: pin, supportingIds: [] }), 'Tick at least one activity that supports this request.');
assert.equal(sourceProblem({ source: { activityId: 'x' }, supportingIds: [] }), '');
```
- [ ] **Step 3: Run the tests.** Expected: FAIL, module not found.
- [ ] **Step 4: Implement the file** to the signatures above. Sort both lists by feet, then id. Range `all` has no cutoff.
- [ ] **Step 5: Run the tests and type check.** Expected: all pass.
- [ ] **Step 6: Commit** `feat(requests): rules for a treated source and its supporting activity`

### Task 2: Database fields

**Files:**
- Modify: `zite.schema.json` (exported from Zite, not typed by hand)

**Interfaces:**
- Produces: `sewerBaitingRequests.supportingActivity: string[]` (link to Activity Areas, several allowed, inverse "Supports Requests") and `sewerBaitingRequests.sourceType` (single select: `Catch basin`, `Sewer manhole`, `Burrow`). Source Type is empty when the source is logged activity.

- [ ] **Step 1: Ask David for a yes** to add these two fields to the live database. Stop here without it.
- [ ] **Step 2: Before the change,** record the row count of the `ActivityAreasSewerBaitingRequests` join table. Raw SQL in `activity-spots.server.ts` and `activity-map.server.ts` depends on that name.
- [ ] **Step 3: Add both fields in Zite** and export the schema.
- [ ] **Step 4: Check that the join table still has the same name and count.** If either changed, remove the new link field, stop and tell David.
- [ ] **Step 5: Run the type check.** Expected: pass, with both fields on `SewerBaitingRequestsRecordType`.
- [ ] **Step 6: Commit** `feat(db): supporting activity and source type on baiting requests`

### Task 3: Save and send a source request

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
  source: { activityId: string } | { type: SourceType; latitude: number; longitude: number; address: string; crossStreet?: string; zipCode?: string };
  supportingIds: string[]; confirmOpen: boolean; additionalInformation?: string; photoUrls: string[];
};
export async function sendSourceRequest(input: SourceRequestInput, user: User): Promise<{ id: string; requestNumber: string; sent: boolean; deliveryReason: string }>;
export const sendSourceBaitingRequest; // signedInFn POST, requireSupervisor(context.user, 'send baiting requests')
// in source-request.ts
export function supportProblem(requestedIds: readonly string[], found: ReadonlyArray<{ id: string; latitude: number | null; longitude: number | null; noActivity: boolean }>, source: SourcePoint): string;
// BatchItemInput gains: supportingIds?: string[]
```

- [ ] **Step 1: Write the failing tests for `supportProblem`:** all found within 1,320 feet returns `''`; a missing id or a `noActivity` record returns `'Some of the supporting activity was moved or removed. Go back and check it again.'`; one farther away returns `'Some of the supporting activity is too far from the source.'`; more than 100 ids returns `'Choose up to 100 supporting activities.'`
- [ ] **Step 2: Run them (FAIL), implement `supportProblem`, run again (PASS).**
- [ ] **Step 3: Extend `saveRequest`.** `RequestPlan` gains `supporting: ReviewSpot[]`, `sourceType: SourceType | null` and `place: { latitude: number; longitude: number; address: string; crossStreet: string; zipCode: string } | null`. Save the first two as `supportingActivity` and `sourceType`. When `place` is set, it replaces the location's coordinates, address, cross street and ZIP code on the request; `locationRecord` still links the location. `sendBatch` passes `null`, so Review requests don't change. When `newSpots` is empty, take only signs, sign levels, activity level and date from `mergeSpots(supporting)`. Complaints, photos, pests and catch basin notes always come from `newSpots`, so nothing about supporting properties reaches Pestec. Export `saveRequest`, `requestsAt`, `reviewLocation` and `takenEarlier`.
- [ ] **Step 4: Implement `sendSourceRequest`** in this order:
  1. If a request already has this `submissionKey`, skip to step 7.
  2. Load the source. Logged: `loadReviewSpots({ ids: [activityId] })`; it must be unsent, need treatment, and have a pin and a location, or throw `CONFLICT` asking the supervisor to refresh or choose its location in Review. Dropped: use the point sent.
  3. Load the supporting spots with `loadReviewSpots({ ids })`. Run `sourceProblem`, then `supportProblem` measured from the source's own point.
  4. Find the location. Logged: the one it is filed under. Dropped: `streetSpotAt`, or none yet.
  5. If there is a location, block when it has an unsent request. If it has an open one and `confirmOpen` is false, throw the same message `sendBatch` uses.
  6. Only now create a missing location, with `createLocation`, kind `Street spot` and key `source:${submissionKey}`. Save the request with `place` set to the source's own point and address, `newSpots` holding only the logged source (or empty), and `sentSpots: []`, so Pestec gets one source and no older activity. Other activity at that location stays in Review. For a logged source, run `takenEarlier` and delete the new request if it returns true.
  7. Number it and call `sendRequestsToPestec([id], user.id)`. Treat `already_sent` as sent.
- [ ] **Step 5: List unsent dropped-pin requests in Review.** `loadReviewBoard` builds `saved` from activity on a request, and these have none. Also add requests that have a `sourceType` and no `sentToPestecAt`, with `pins: 0`, and have the row read "Source placed on the map" when `pins` is 0.
- [ ] **Step 6: Add `supportingIds` (max 100, optional) to the batch validator and `sendBatch`,** with the same `supportProblem` check measured from the location's pin.
- [ ] **Step 7: Run the unit tests and type check. Then ask David for a yes to copy this branch to Zite for a preview and to create and delete test records.** Tell them whether the preview uses the live database. That yes covers the preview checks in Tasks 3 to 6 only.
- [ ] **Step 8: Test in the preview** in test-email mode: send one dropped-pin request, then repeat the call with the same key. Expected: one request, one email, the supporting activity still in Review, and the test send listed under "Requests not sent yet". Send one for a catch basin filed under a location with a different pin. Expected: the request has the catch basin's coordinates. Repeat with a deleted supporting activity. Expected: the "moved or removed" message and no new request. Delete the test records.
- [ ] **Step 9: Commit** `feat(requests): send Pestec one request for a source`

### Task 4: What Pestec sees

**Files:**
- Modify: `lib/reports.server.ts` (`prepareRequest`, `loadRequestedPoints`)
- Modify: `apps/pestec-treatment-report/src/lib/pestec.server.ts` (`listRequestSpots`), `apps/pestec-treatment-report/src/lib/pestec-form.ts`
- Test: `apps/pestec-treatment-report/src/lib/pestec-form.test.ts`

**Interfaces:**
- Produces: `placedSource(request: { sourceType?: string | null; latitude?: number | null; longitude?: number | null; locationOfSewer?: string | null; crossStreet?: string | null; zipCode?: string | null; dateActivityObserved?: string | null })` in `pestec-form.ts`, returning one spot in the shape `listRequestSpots` returns, or `null`.

- [ ] **Step 1: Write the failing tests:** `placedSource({ sourceType: null })` is `null`. With `sourceType: 'Catch basin'` and an address and pin, `structuresToTreat([placedSource(request)!])` has one entry with `structureType` `'Catch basin'`. Its `activity` reads `'Activity nearby'`, `sentBefore` is `false`, and `time` and `severity` are `''`.
- [ ] **Step 2: Run them (FAIL), implement `placedSource`, and append it in `listRequestSpots`. Run again (PASS).** Both places that work out Pestec's status already read that list.
- [ ] **Step 3: Update the staff app to match.** `loadRequestedPoints` adds the same source point, so CSV imports reach the same status. `prepareRequest` accepts a request with a `sourceType` and no activity, counts the source in "Apply pesticide at", and adds a `Supporting activity` row holding `supportSummary(...)`. It shows no activity table when there are no rows. Get the summary's locations from `loadReviewSpots({ ids })`. That file already imports `cleanAttachments` from `reports.server.ts`, so first move `cleanAttachments` to `lib/attachments.ts` to avoid a circular import.
- [ ] **Step 4: Run both test suites and the type check. In preview, open the test email and Pestec link for a dropped-pin source.** Expected: one catch basin card, no supporting addresses, and the request reads Treated after it is reported as baited.
- [ ] **Step 5: Commit** `feat(pestec): include sources with no logged activity`

### Task 5: Request screen, opened from the map

**Files:**
- Create: `components/SupportingActivityPicker.tsx`, `components/SourceRequest.tsx`, `routes/_app/map_.request.tsx`
- Modify: `components/ActivityMap.tsx`

**Interfaces:**
- Consumes: Tasks 1 and 3, `LocationPicker`, `getActivityMapData`.
- Produces: `SupportingActivityPicker({ areas, center, today, sourceId, value, onChange }: { areas: MapActivityAreaItem[]; center: SourcePoint; today: string; sourceId?: string; value: string[]; onChange: (ids: string[]) => void })`. Route `/map/request` with search `{ area?: string; lat?: number; lng?: number }`.

- [ ] **Step 1: Build the picker.** Distance and date selects, then a checkbox row per activity: address, signs, level, date, feet away, and "Already sent" where true. Changing distance or dates keeps what is ticked and shows ticked rows even when they fall outside the filter. Empty text: "No other activity within {feet} feet."
- [ ] **Step 2: Build the screen as one page:** What to treat, Supporting activity, Check and send. Suggested sources are radio options, with "Somewhere else" opening `LocationPicker`, the type choice and an address field. Show `sourceProblem` beside Send. Show the open-request tick box after the server reports a conflict. Keep one `crypto.randomUUID()` key while the page is open. Afterward, link to the request and refresh the same queries `BatchDraft` does. If map data was truncated, say that older activity may be missing.
- [ ] **Step 3: Add "Request sewer baiting here"** for supervisors to the map sheet, both for one activity (passing `area`, `lat`, `lng`) and for a stack of pins at one spot (passing `lat`, `lng`). A wider cluster still zooms in when tapped, so also add the button beside **Area history**, passing the map's center. Keep "Check and send". Non-supervisors opening the route see the same message Review shows them.
- [ ] **Step 4: Run the type check, then check at 390px and 1280px** with a clean console: a logged source, a dropped pin, no nearby activity, and an open request at the source.
- [ ] **Step 5: Commit** `feat(map): request sewer baiting for one source`

### Task 6: Show the connection on the map, the request page and Review

**Files:**
- Modify: `lib/activity-map.types.ts`, `lib/activity-map.server.ts`, `lib/source-request.ts`, `lib/baiting.types.ts`, `lib/baiting.server.ts`
- Modify: `components/ActivityMap.tsx`, `components/BaitingRequestDetail.tsx`, `components/ActivityReview.tsx`
- Test: `lib/source-request.test.ts`

**Interfaces:**
- Produces: `MapBaitingRequestItem.supportingIds: string[]`, `BaitingRequestDetail.supporting` (same row shape as `activity`) and `BaitingRequestDetail.sourceType: string`, plus `supportsByActivity(requests: ReadonlyArray<Pick<MapBaitingRequestItem, 'id' | 'requestNumber' | 'supportingIds'>>): Map<string, Array<{ id: string; requestNumber: string }>>`.

- [ ] **Step 1: Write the failing test:** two requests that share activity `a` give `a` both entries in order, and an activity on neither has no entry. Run it (FAIL), implement, run again (PASS).
- [ ] **Step 2: Load `supportingIds` through the Zite client,** `findAll` with `id in` and `fields: ['supportingActivity']`, not raw SQL, because the new join table's name is Zite's choice.
- [ ] **Step 3: Map:** selecting a request outlines its supporting pins with the selected stroke. Activity details show "Supports SBR-…" linking to each request.
- [ ] **Step 4: Request page:** show the source type, `supportSummary`, and the supporting activity list with links.
- [ ] **Step 5: Review:** add **Add nearby activity** to each location in the batch draft. It opens the picker centered on that location, leaves out activity already on the item, and sends `supportingIds`.
- [ ] **Step 6: Run the tests, type check and browser checks** at 390px and 1280px, including a location with no supporting activity, which must look as it does today.
- [ ] **Step 7: Commit** `feat(requests): show supporting activity on the map, requests and Review`

### Task 7: Docs and pull request

**Files:**
- Modify: `CONTEXT.md`, `README.md`, `CHANGELOG.md`, `context/app-specification.md`, `apps/rat-complaint-reports/OVERVIEW.md`

- [ ] **Step 1: Add to `CONTEXT.md`:** **Source**: the catch basin, manhole or tree well burrow a baiting request asks Pestec to treat. **Supporting Activity**: activity near a source that shows why it needs treatment; it is not treated by that request.
- [ ] **Step 2: Update the other docs** with the map flow and the two new fields.
- [ ] **Step 3: Run both test suites and the type check, review the branch, push and open a pull request.**
- [ ] **Step 4: Ask David before merging, before copying to Zite, and before publishing.** After publishing, check the live map and one test request.

## Decided

- Supporting activity can be up to a quarter mile away. Activity already sent can still be used as evidence.
- A dropped source pin within 25 feet of an existing street spot uses that location.
- A dropped source needs at least one supporting activity. A logged source needs none.
- Requests sent from Review can still list several points at one location, as they do today. The one-source rule applies to requests made from the map.
