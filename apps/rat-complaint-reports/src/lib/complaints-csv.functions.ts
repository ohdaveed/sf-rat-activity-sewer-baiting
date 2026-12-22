import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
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

const importNoteSchema = z.object({
  noteDate: z.string().max(20),
  note: z.string().min(1).max(20_000),
});

const importRowSchema = z.object({
  rowNumber: z.number().int().min(1),
  complaintId: z.string().trim().min(1).max(40),
  caseNumber: z.string().max(120).default(''),
  locationId: z.string().max(80).default(''),
  dateReceived: z.string().max(20).default(''),
  dateAssigned: z.string().max(20).default(''),
  dateClosed: z.string().max(20).default(''),
  status: z.enum(['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed']),
  locationType: z.enum(['Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other']),
  complaintType: z.enum(['Animals and Pests / Rats', 'Animals and Pests / Mice', 'Animals and Pests / Other']),
  isRodentRelated: z.boolean(),
  rawComplaintType: z.string().max(120).default(''),
  methodReceived: z.enum(['311', 'Phone', 'Email', 'Walk-in', 'Referral', '']),
  address: z.string().trim().min(1).max(300),
  crossStreet: z.string().max(200).default(''),
  isIntersection: z.boolean(),
  unitNumber: z.string().max(60).default(''),
  zipCode: z.string().max(20).default(''),
  blockLot: z.string().max(60).default(''),
  latitude: z.number().finite().nullable(),
  longitude: z.number().finite().nullable(),
  assignedInspectorId: z.string().min(1).max(80),
  assignedInspectorLabel: z.string().max(160).default(''),
  facilityName: z.string().max(200).default(''),
  facilityOwnership: z.string().max(200).default(''),
  facilityContactName: z.string().max(200).default(''),
  facilityContactPhone: z.string().max(120).default(''),
  facilityContactEmail: z.string().max(200).default(''),
  complaintDetails: z.string().max(20_000).default(''),
  notes: z.array(importNoteSchema).max(200).default([]),
});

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
      crossStreet: z.string().max(200).optional(),
    })).min(1).max(50),
  }))
  .handler(async ({ data, context }) => saveGeocodedBatchServer(context.user, data.updates));

export const exportFilteredComplaintsCsv = signedInFn({
  method: 'POST',
  description: 'Exports the currently filtered Complaints queue as a privacy-safe CSV with zero complainant PII',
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
  }))
  .handler(async ({ data, context }) => exportFilteredComplaintsServer(context.user, data));
