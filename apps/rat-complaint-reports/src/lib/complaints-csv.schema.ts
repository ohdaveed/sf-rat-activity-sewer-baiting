import { z } from 'zod';

const importNoteSchema = z.object({
  noteDate: z.string().max(20),
  note: z.string().min(1).max(20_000),
});

/** One row as the server takes it. The preview checks rows against it too, so a row it calls ready is never refused. */
export const importRowSchema = z.object({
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
