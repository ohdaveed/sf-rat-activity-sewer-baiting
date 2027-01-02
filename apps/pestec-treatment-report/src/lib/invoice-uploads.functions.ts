import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from '../../../rat-complaint-reports/src/lib/db.server';
import { INVOICE_FIELDS } from '../../../rat-complaint-reports/src/lib/pestec-invoice';
import { MAX_VISIT_LOCATIONS, PESTEC_VISIT_TYPES } from '../../../rat-complaint-reports/src/lib/pestec-csv';

const rowSchema = z.object({
  id: z.string().max(100),
  number: z.number().int().min(1).max(999).nullable(),
  nodeId: z.string().max(100),
  pucId: z.string().max(100),
  address: z.string().max(500),
  applied: z.string().max(100),
  consumed: z.string().max(100),
  evidence: z.string().max(1000),
  unsure: z.array(z.enum(INVOICE_FIELDS)).max(INVOICE_FIELDS.length),
  mosquitoesSeen: z.string().max(50),
  mosquitoLevel: z.string().max(50),
});
const orderSchema = z.object({
  orderNumber: z.string().max(40), day: z.string().max(20), otherDay: z.string().max(20),
  units: z.number().finite().nullable(), place: z.string().max(500), rows: z.array(rowSchema).max(MAX_VISIT_LOCATIONS),
  // Read from the invoice, so the supervisor's review starts with them. A field left out here is dropped.
  ounces: z.number().finite().min(0).nullable().optional(),
  suggestedVisitType: z.enum(PESTEC_VISIT_TYPES).nullable().optional(),
});
export const submitInvoiceUpload = signedInFn({
  method: 'POST',
  description: 'Saves an invited Pestec employee’s invoice and Tesseract draft for supervisor review',
}).validator(z.object({
  fileUrl: z.string().url(),
  fileName: z.string().trim().min(1).max(200).refine(name => name.toLowerCase().endsWith('.pdf'), 'Choose a PDF invoice.'),
  orders: z.array(orderSchema).max(100),
  extractionError: z.string().max(500).optional(),
})).handler(async ({ data, context }) => {
  const fileUrl = new URL(data.fileUrl);
  if (fileUrl.protocol !== 'https:' || !['uploads.zite.com', 'eu-uploads.zite.com'].includes(fileUrl.hostname)) {
    throw new ZiteError('BAD_REQUEST', 'Upload the PDF through the portal and try again.');
  }

  const draft = JSON.stringify({ orders: data.orders });
  const created = await zite.myForm123Submissions.create({ record: {
    uploadAFile: [{ url: data.fileUrl, filename: data.fileName }],
    submittedBy: [context.user.id],
    reviewStatus: 'Needs review',
    extractedVisits: draft,
    reviewNotes: '',
    reviewedBy: null,
    reviewedAt: null,
    importResult: data.extractionError ? `Tesseract could not read the PDF: ${data.extractionError}` : '',
  } });
  return { id: created.id, displayId: created.id2 ?? null, orderCount: data.orders.length, extractionError: data.extractionError ?? '' };
});

export const listMyInvoiceUploads = signedInFn({
  method: 'GET',
  description: 'Lists invoices submitted by the signed-in Pestec employee',
}).handler(async ({ context }) => {
  const { records } = await zite.myForm123Submissions.findAll({
    filters: { submittedBy: context.user.id },
    fields: ['id2', 'uploadAFile', 'reviewStatus', 'reviewNotes', 'reviewedAt', 'importResult'],
    sort: [{ field: 'id2', direction: 'desc' }],
    limit: 100,
  });
  return records.map(row => ({
    id: row.id,
    displayId: row.id2 ?? 0,
    fileName: row.uploadAFile?.[0]?.filename ?? 'Pestec invoice PDF',
    status: row.reviewStatus ?? 'Needs review',
    reviewNotes: row.reviewNotes ?? '',
    reviewedAt: row.reviewedAt ?? '',
    importResult: row.importResult ?? '',
  }));
});

export const confirmInvoiceUploadOwner = async (row: { submittedBy?: string | string[] }, userId: string) =>
  [row.submittedBy ?? []].flat().includes(userId);
