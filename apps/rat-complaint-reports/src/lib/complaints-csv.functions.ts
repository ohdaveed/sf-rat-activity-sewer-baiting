import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { importRowSchema } from './complaints-csv.schema';
import { QUEUE_STATUS_OPTIONS } from './complaint-list.server';
import {
  QUEUE_DATE_RANGES,
  QUEUE_LEGACY_SORTS,
  QUEUE_SORT_DIRS,
  QUEUE_SORT_FIELDS,
} from './queue-triage';
import {
  exportFilteredComplaintsServer,
  geocodeComplaintsBatchServer,
  importComplaintsBatchServer,
  loadCsvImportContext,
  saveGeocodedBatchServer,
} from './complaints-csv.server';

export const getCsvImportContext = signedInFn({
  method: 'GET',
  description: 'Loads signed-in role, staff directory, and existing complaint IDs for CSV import validation',
}).handler(async ({ context }) => loadCsvImportContext(context.user));

export const importComplaintsBatch = signedInFn({
  method: 'POST',
  description: 'Imports a validated batch of complaints, split dated notes, and links matching orphaned baiting requests',
})
  .validator(z.object({
    rows: z.array(importRowSchema).min(1).max(50),
  }))
  .handler(async ({ data, context }) => importComplaintsBatchServer(context.user, data.rows));

export const geocodeComplaintsBatch = signedInFn({
  method: 'POST',
  description: 'Geocodes a batch of imported SF complaints via DataSF addresses and intersections',
})
  .validator(z.object({
    items: z.array(z.object({
      id: z.string().min(1),
      complaintId: z.string().min(1),
      address: z.string().min(1),
      crossStreet: z.string().default(''),
      isIntersection: z.boolean().default(false),
    })).min(1).max(25),
  }))
  .handler(async ({ data, context }) => geocodeComplaintsBatchServer(context.user, data.items));

export const saveGeocodedBatch = signedInFn({
  method: 'POST',
  description: 'Saves browser Google Geocoder fallback coordinates for imported complaints still needing pins',
})
  .validator(z.object({
    updates: z.array(z.object({
      id: z.string().min(1),
      latitude: z.number().finite(),
      longitude: z.number().finite(),
      zipCode: z.string().max(20).optional(),
    })).min(1).max(25),
  }))
  .handler(async ({ data, context }) => saveGeocodedBatchServer(context.user, data.updates));

export const exportFilteredComplaintsCsv = signedInFn({
  method: 'POST',
  description: 'Exports the currently filtered (or explicitly selected) Complaints queue as a privacy-safe CSV with zero complainant PII',
})
  .validator(z.object({
    who: z.enum(['mine', 'all']).default('mine'),
    q: z.string().max(100).default(''),
    status: z.enum(QUEUE_STATUS_OPTIONS).default('Active'),
    sort: z.enum(QUEUE_LEGACY_SORTS).default('newest'),
    sortBy: z.enum(QUEUE_SORT_FIELDS).optional(),
    sortDir: z.enum(QUEUE_SORT_DIRS).optional(),
    inspectorId: z.string().trim().max(80).optional(),
    dateRange: z.enum(QUEUE_DATE_RANGES).optional(),
    needsPinOnly: z.boolean().optional(),
    complaintIds: z.array(z.string().trim().min(1)).min(1).max(500).optional(),
  }))
  .handler(async ({ data, context }) => exportFilteredComplaintsServer(context.user, data));
