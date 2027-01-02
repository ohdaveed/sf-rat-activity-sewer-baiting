import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { PESTEC_APP_ID } from '@project/components/lib/app-ids';
import { zite } from './db.server';
import { requireSupervisor } from './access.server';
import { MAX_VISIT_LOCATIONS } from './pestec-csv';

const PAGE = 40;
const uploadFields = ['id2', 'uploadAFile', 'submittedBy', 'reviewStatus', 'extractedVisits', 'reviewNotes', 'reviewedBy', 'reviewedAt', 'importResult'] as const;

export const getPestecInvoiceUploads = signedInFn({
  method: 'GET',
  description: 'Lists uploaded Pestec invoices for supervisor review',
}).validator(z.object({ offset: z.number().int().min(0).default(0) })).handler(async ({ data, context }) => {
  await requireSupervisor(context.user, 'review Pestec invoices');
  const { records, hasMore } = await zite.myForm123Submissions.findAll({
    fields: [...uploadFields],
    sort: [{ field: 'id2', direction: 'desc' }],
    offset: data.offset,
    limit: PAGE,
  });
  const ids = [...new Set(records.flatMap(row => [row.submittedBy ?? []].flat()))];
  const byId = new Map<string, string>();
  if (ids.length) {
    const { records: users } = await zite.auth.findAllUsers({ appIds: [PESTEC_APP_ID], limit: 200 });
    for (const user of users) byId.set(user.id, user.email);
  }
  return {
    records: records.map(row => {
      const submittedById = [row.submittedBy ?? []].flat()[0];
      const attachment = row.uploadAFile?.[0];
      return {
        id: row.id, displayId: row.id2 ?? 0,
        fileName: attachment?.filename ?? 'Pestec invoice PDF', fileUrl: attachment?.url ?? '',
        submitter: submittedById ? byId.get(submittedById) ?? 'Former Pestec employee' : 'Unknown submitter',
        status: row.reviewStatus ?? 'Needs review', extractedVisits: row.extractedVisits ?? '',
        reviewNotes: row.reviewNotes ?? '', reviewedAt: row.reviewedAt ?? '', importResult: row.importResult ?? '',
      };
    }),
    hasMore,
  };
});

export const finishPestecInvoiceUploadReview = signedInFn({
  method: 'POST',
  description: 'Marks a Pestec invoice approved after its treatment visits have been saved',
}).validator(z.object({ id: z.string(), notes: z.string().trim().max(2000).default(''), importResult: z.string().trim().max(2000).default(''), orders: z.array(z.object({ orderNumber: z.string().min(1).max(40), locationCount: z.number().int().min(1).max(MAX_VISIT_LOCATIONS) })).min(1).max(100) })).handler(async ({ data, context }) => {
  await requireSupervisor(context.user, 'approve Pestec invoices');
  const row = await zite.myForm123Submissions.findOne({ id: data.id, fields: ['reviewStatus', 'extractedVisits'] });
  if (!row) throw new ZiteError('NOT_FOUND', 'No such invoice upload.');
  if (row.reviewStatus === 'Rejected') throw new ZiteError('CONFLICT', 'This invoice was rejected and cannot be approved.');
  if (row.reviewStatus === 'Approved') return { status: 'Approved' as const };
  let orders: Array<{ orderNumber?: string }> = [];
  try {
    const draft = JSON.parse(row.extractedVisits ?? '{}') as { orders?: Array<{ orderNumber?: string }> };
    orders = Array.isArray(draft.orders) ? draft.orders : [];
  } catch { throw new ZiteError('BAD_REQUEST', 'This invoice has no readable visit draft.'); }
  if (!orders.length || orders.some(order => !order.orderNumber)) throw new ZiteError('BAD_REQUEST', 'The invoice has no complete extracted orders to approve.');
  const extractedNumbers = new Set(orders.map(order => order.orderNumber));
  if (data.orders.length !== extractedNumbers.size || data.orders.some(order => !extractedNumbers.has(order.orderNumber)) || new Set(data.orders.map(order => order.orderNumber)).size !== data.orders.length) {
    throw new ZiteError('BAD_REQUEST', 'The approval order list does not match this invoice.');
  }
  const saved = await Promise.all(data.orders.map(async order => {
    const visit = await zite.pestecTreatmentVisits.findOne({ filters: { submissionKey: `inv-${order.orderNumber}` }, fields: ['submissionKey'] });
    if (!visit) return false;
    const locations = await zite.pestecTreatmentLocations.findAll({ filters: { visit: visit.id }, fields: ['rowKey'], limit: MAX_VISIT_LOCATIONS });
    return locations.records.length >= order.locationCount;
  }));
  if (saved.some(done => !done)) throw new ZiteError('CONFLICT', 'Save every extracted order and its treatment locations before approving this invoice.');
  await zite.myForm123Submissions.update({ id: row.id, record: {
    reviewStatus: 'Approved', reviewNotes: data.notes, reviewedBy: [context.user.id], reviewedAt: new Date().toISOString(), importResult: data.importResult,
  } });
  return { status: 'Approved' as const };
});

export const rejectPestecInvoiceUpload = signedInFn({
  method: 'POST',
  description: 'Rejects a Pestec invoice upload and records the supervisor’s note',
}).validator(z.object({ id: z.string(), notes: z.string().trim().min(1, 'Add a short reason for rejection.').max(2000) })).handler(async ({ data, context }) => {
  await requireSupervisor(context.user, 'reject Pestec invoices');
  const row = await zite.myForm123Submissions.findOne({ id: data.id, fields: ['reviewStatus'] });
  if (!row) throw new ZiteError('NOT_FOUND', 'No such invoice upload.');
  if (row.reviewStatus === 'Approved') throw new ZiteError('CONFLICT', 'This invoice is already approved and its visits have been saved.');
  await zite.myForm123Submissions.update({ id: row.id, record: {
    reviewStatus: 'Rejected', reviewNotes: data.notes, reviewedBy: [context.user.id], reviewedAt: new Date().toISOString(),
  } });
  return { status: 'Rejected' as const };
});
