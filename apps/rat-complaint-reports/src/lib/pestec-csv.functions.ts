import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import {
  MAX_BAIT_AMOUNT,
  MAX_BATCH_VISITS,
  MAX_VISIT_LOCATIONS,
  PESTEC_BAIT_EATEN_VALUES,
  PESTEC_BAIT_UNITS,
  PESTEC_EVIDENCE_VALUES,
  PESTEC_MISSING_HARDWARE_VALUES,
  PESTEC_REASON_NOT_BAITED_VALUES,
  PESTEC_MOSQUITO_LEVELS,
  PESTEC_MOSQUITOES_SEEN_VALUES,
  PESTEC_OBSTRUCTION_TYPES,
  PESTEC_STANDING_WATER_VALUES,
  PESTEC_STRUCTURE_TYPES,
  PESTEC_TREATED_VALUES,
  PESTEC_VISIT_TYPES,
} from './pestec-csv';
import {
  importPestecVisitsBatchServer,
  loadPestecCsvImportContext,
} from './pestec-csv.server';

const pestecLocationImportSchema = z.object({
  rowNumber: z.number().int().min(1),
  location: z.string().trim().max(300),
  structureType: z.enum(PESTEC_STRUCTURE_TYPES),
  structureId: z.string().max(100).default(''),
  pucId: z.string().max(100).default(''),
  treated: z.enum(PESTEC_TREATED_VALUES),
  baitProduct: z.string().max(120).default(''),
  baitPlaced: z.number().finite().min(0).max(MAX_BAIT_AMOUNT).nullable(),
  baitConsumed: z.number().finite().min(0).max(MAX_BAIT_AMOUNT).nullable(),
  baitUnit: z.enum(PESTEC_BAIT_UNITS).nullable(),
  undilutedOz: z.number().finite().min(0).max(MAX_BAIT_AMOUNT).nullable().default(null),
  baitEaten: z.enum(PESTEC_BAIT_EATEN_VALUES).nullable(),
  reasonNotBaited: z.enum(PESTEC_REASON_NOT_BAITED_VALUES).nullable().optional(),
  obstructed: z.boolean(),
  obstructionTypes: z.array(z.enum(PESTEC_OBSTRUCTION_TYPES)).max(PESTEC_OBSTRUCTION_TYPES.length).default([]),
  obstructionNotes: z.string().max(500).default(''),
  evidenceOfActivity: z.array(z.enum(PESTEC_EVIDENCE_VALUES)).max(PESTEC_EVIDENCE_VALUES.length).default([]),
  missingHardware: z.array(z.enum(PESTEC_MISSING_HARDWARE_VALUES)).max(PESTEC_MISSING_HARDWARE_VALUES.length).default([]),
  hardwareReplaced: z.boolean().default(false),
  standingWater: z.enum(PESTEC_STANDING_WATER_VALUES),
  mosquitoesSeen: z.enum(PESTEC_MOSQUITOES_SEEN_VALUES).nullable(),
  mosquitoLevel: z.enum(PESTEC_MOSQUITO_LEVELS).nullable(),
  observedPests: z.array(z.enum(['Mosquitoes', 'Cockroaches'])).max(2).optional(),
  invoiceEvidence: z.string().max(2000).optional(),
  notes: z.string().max(2000).default(''),
  latitude: z.number().finite().nullable(),
  longitude: z.number().finite().nullable(),
}).superRefine((location, context) => {
  if (!location.location && location.reasonNotBaited !== 'Inaccessible') {
    context.addIssue({ code: 'custom', path: ['location'], message: 'A location is required unless Pestec marked the manhole inaccessible.' });
  }
});

const pestecVisitImportSchema = z.object({
  submissionKey: z.string().trim().min(4).max(120),
  /** Blank only for routine service on an invoice. The import checks that. */
  requestNumber: z.string().trim().max(60),
  dateResponded: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  visitType: z.enum(PESTEC_VISIT_TYPES),
  pestecTechnician: z.string().trim().min(1).max(120),
  overallNotes: z.string().max(2000).default(''),
  invoiceBaitTotal: z.number().finite().min(0).max(MAX_BAIT_AMOUNT).nullable().optional(),
  locations: z.array(pestecLocationImportSchema).min(1).max(MAX_VISIT_LOCATIONS),
  rowNumbers: z.array(z.number().int().min(1)).default([]),
});

export const getPestecCsvImportContext = signedInFn({
  method: 'GET',
  description: 'Loads baiting requests and the location rows already saved for each imported visit, for an import by a supervisor',
}).handler(async ({ context }) => loadPestecCsvImportContext(context.user));

export const importPestecVisitsBatch = signedInFn({
  method: 'POST',
  description: 'Imports a validated batch of Pestec treatment visits and locations from a spreadsheet or invoice (Supervisors only)',
})
  .validator(
    z.object({
      visits: z.array(pestecVisitImportSchema).min(1).max(MAX_BATCH_VISITS),
    }),
  )
  .handler(async ({ data, context }) => importPestecVisitsBatchServer(context.user, data.visits));
