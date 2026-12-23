# Mosquito Corrections Implementation Plan

**Goal:** Staff can correct mosquito answers after sending, and every outgoing email reads as professional and polite.

**Architecture:** Pure rules in `lib/mosquito-correction.ts`, the save in `lib/mosquito-correction.server.ts`, and a dialog on the Mosquito reports page. Failures are still worked out from the activity when read.

**Tech Stack:** TypeScript, React, TanStack, Zod, Zite, `bun test`.

**Spec:** `docs/superpowers/specs/2026-12-23-mosquito-corrections-design.md`

## Global Constraints
- Built on PR #81. Paths are under `apps/rat-complaint-reports/src/`.
- Adding the field to the live database, merging and publishing each need a yes from David.
- The field must exist before this is published: the queries read it.

## Review Focus
1. A sent notice whose answers no longer show a failure stays listed and leaves repeat counts.
2. An older record with only the larvae tag, corrected to adults, is not taken for rats.
3. Opening the dialog and changing one answer doesn't record a change to the time, which the form shows without seconds.
4. Two people correcting the same report: the second is refused.
5. The corner of activity on a baiting request is refused; the life stage is not.

## Tasks
- [x] 1. Rules and tests: `lib/mosquito-correction.ts`
- [x] 2. Save and tests: `lib/mosquito-correction.server.ts`, `lib/mosquito-correction.functions.ts`
- [x] 3. Failures and repeats: `lib/treatment-failures*.ts`, `lib/repeat-basins.ts`, `components/TreatmentFailures.tsx`
- [x] 4. Screen: `components/MosquitoCorrection.tsx`, `routes/_app/mosquito-reports.tsx`, `lib/mosquito-reports.functions.ts`
- [x] 5. Email wording in both live apps, with tests
- [ ] 6. Add the database field after David's yes and export the schema
