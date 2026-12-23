# Pestec Activity Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A map page Pestec opens with one shared link, showing larvae catch basins and baiting sites.

**Architecture:** The Pestec app gets a pure module (`activity-map.ts`), a server loader that returns only named public fields, and a `/map` route. The staff app signs the link and manages it in Settings. Treatment failure and repeat rules are reused from the staff app, never copied.

**Tech Stack:** TanStack Start, zitejs, Zod, Google Maps JS, bun test.

**Spec:** `docs/superpowers/specs/2026-12-23-pestec-activity-map-design.md`

## Global Constraints
- `pestec-link.server.ts` stays identical in both apps.
- Check the signature before reading anything.
- Tap targets 44px; status is text plus color; tokens from `DESIGN.md`.
- Words from `CONTEXT.md`.

## Review Focus
- A request link's signature used on `/map` is refused, and the reverse (Task 1).
- Two supervisors create the link at once: turning it off turns off every row (Task 1).
- Staff-only text in a record never reaches the page's data (Task 2).
- Records with no coordinates stay in the list (Task 2).
- The Google key is refused on this app's address: the list still works (Task 3).

### Task 1: Signed map link and Settings card
**Files:** both `src/lib/pestec-link.server.ts`; create staff `src/lib/pestec-map-link.server.ts`, `.functions.ts`, `.server.test.ts`, `src/components/MapLinkSettings.tsx`; modify `PestecSettings.tsx`.

**Produces:** `MAP_LINK_LABEL`, `signMapLink(secret, version)`, `verifyMapSignature(secret, { v, sig })`, `buildMapLinkUrl(baseUrl, { v, sig })`; `loadMapLink()`, `renewMapLink()`, `turnOffMapLink()`, each returning `{ ready: boolean; url: string }`.

- [ ] Failing tests: none, create, replace, off, on again, duplicate rows, no secret, signatures don't cross over
- [ ] Implement, run, commit

### Task 2: Public data
**Files:** create Pestec `src/lib/activity-map.ts`, `activity-map.server.ts`, `activity-map.functions.ts`, `activity-map.server.test.ts`.

**Produces:** `MapSites = { today, mosquito: MosquitoSite[], baiting: BaitingSite[], capped }`, `visibleSites(sites, filters)`, `pinsFor(visible)`, `loadMapSites()`, `checkMapLink(link)`, `getPestecMap`.

- [ ] Failing tests: field allow-list, "Not a failure", closed, unsent and test sends, a pin for each place, range keeps waiting baiting, no coordinates
- [ ] Implement, run, commit

### Task 3: The page
**Files:** create Pestec `src/routes/map.tsx`, `src/components/SiteMap.tsx`, `src/vite-env.d.ts`; modify `PageShell.tsx`; docs.

- [ ] Build the page, then check it in a browser at phone and desktop width, with the map working and failing
- [ ] Update `CHANGELOG.md`, both `OVERVIEW.md` files and `CONTEXT.md`, run everything, commit
