import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from './db.server';
import { DPH_CONTACT_TYPES, REMOVABLE_CONTACT_TYPES } from './pestec-staff.server';
import { isEmailTestMode } from './outgoing-email.server';
import { requireSupervisor } from './access.server';
import { isRequestOpen } from './locations';
import { settleMissedPlaces } from './request-again.server';
import { visitReviewSchema } from './visit-review';
import { saveVisitReview } from './visit-review.server';

// Staff-side Pestec tools: revoke a link, mark a visit reviewed or flag it, and the Settings lists
// for DPH contacts (mosquito alerts, Pestec replies, the daily summary, technician emails) and bait products.
// Revoke, review and flagging for follow-up are open to every technician; clearing a follow-up flag, closing a request
// and the Settings lists are supervisors only (spec 2, 4.10).

export const revokePestecLink = signedInFn({ method: 'POST', description: 'Revokes the Pestec report link for one baiting request' })
  .validator(z.object({ requestId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const request = await zite.sewerBaitingRequests.findOne({ id: data.requestId });
    if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request');
    // A new version kills the old URL at once. The next send carries a new link with a fresh expiry.
    await zite.sewerBaitingRequests.update({
      id: request.id,
      record: {
        pestecLinkVersion: (Number(request.pestecLinkVersion ?? 1) || 1) + 1,
        pestecLinkExpiresAt: null,
        needsResend: request.status === 'Sent to Pestec' ? true : Boolean(request.needsResend),
      },
    });
  });

// "Could not treat" and part-done requests stay open until a supervisor closes them with a reason.
// Closed is final: later Pestec reports don't reopen it (pestec-status.ts).
export const closeBaitingRequest = signedInFn({ method: 'POST', description: 'Closes an unfinished baiting request with a reason (supervisors only)' })
  .validator(z.object({ requestId: z.string().min(1), reason: z.string().trim().min(1, { error: 'Say why you are closing it.' }).max(1000) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'close baiting requests');
    const request = await zite.sewerBaitingRequests.findOne({ id: data.requestId });
    if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request');
    const open = isRequestOpen({ sentToPestecAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '', pestecStatus: request.pestecStatus ?? '' });
    if (!open) throw new ZiteError('CONFLICT', request.pestecStatus === 'Closed' ? 'This request is already closed.' : 'Only a request Pestec hasn’t finished can be closed.');
    await zite.sewerBaitingRequests.update({ id: request.id, record: { pestecStatus: 'Closed', closeReason: data.reason } });
  });

export const noMoreTreatment = signedInFn({ method: 'POST', description: 'Says the locations Pestec did not bait on a treated request need nothing more, with a reason (supervisors only)' })
  .validator(z.object({ requestId: z.string().min(1), reason: z.string().trim().min(1, { error: 'Say why no more treatment is needed.' }).max(1000) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'settle locations Pestec didn’t bait');
    await settleMissedPlaces(data);
  });

export const markPestecVisitReviewed = signedInFn({ method: 'POST', description: 'Marks a Pestec treatment visit as reviewed, or flags it for follow-up' })
  .validator(visitReviewSchema)
  .handler(async ({ data, context }) => { await saveVisitReview(data, context.user); });

export const getEmailTestMode = signedInFn({ method: 'GET', description: 'Says whether Pestec emails go to the test address instead of real people' })
  .handler(async () => ({ testMode: isEmailTestMode() }));

const contactType = z.enum(DPH_CONTACT_TYPES);

export const listDphContacts = signedInFn({ method: 'GET', description: 'Lists DPH addresses for mosquito alerts, Pestec replies, the daily summary and technician emails' })
  .handler(async () => {
    const { records: all } = await zite.emailRecipients.findAll({ limit: 500, sort: [{ field: 'email', direction: 'asc' }] });
    const records = all.filter(record => (DPH_CONTACT_TYPES as readonly string[]).includes(record.recipientType ?? ''));
    return records.map(({ id, email, name, recipientType }) => ({ id, email: email ?? '', name: name ?? '', type: recipientType ?? '' }));
  });

export const addDphContact = signedInFn({ method: 'POST', description: 'Adds a DPH address for mosquito alerts, Pestec replies, the daily summary or technician emails' })
  .validator(z.object({ type: contactType, email: z.string().trim().email(), name: z.string().trim().max(120).optional() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change DPH contacts');
    const email = data.email.toLowerCase();
    if (!email.endsWith('@sfdph.org')) throw new ZiteError('BAD_REQUEST', 'Use an @sfdph.org address.');
    const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: data.type }, limit: 100 });
    if (records.some(record => record.email?.trim().toLowerCase() === email)) return;
    // Zite allows one reply-to address, so "Pestec replies" holds exactly one: the new one replaces the old.
    if (data.type === 'Pestec replies') await Promise.all(records.map(record => zite.emailRecipients.delete({ id: record.id })));
    await zite.emailRecipients.create({ record: { email, name: data.name?.trim() || null, recipientType: data.type } });
  });

export const removeDphContact = signedInFn({ method: 'POST', description: 'Removes a DPH mosquito-alert, daily-summary or technician address' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change DPH contacts');
    const recipient = await zite.emailRecipients.findOne({ id: data.id });
    if (!recipient || !REMOVABLE_CONTACT_TYPES.includes(recipient.recipientType ?? '')) throw new ZiteError('NOT_FOUND', 'No such mosquito alert, daily summary or technician address');
    await zite.emailRecipients.delete({ id: data.id });
  });

export const listBaitProducts = signedInFn({ method: 'GET', description: 'Lists the bait products Pestec can pick on the treatment form' })
  .handler(async () => {
    const { records } = await zite.pestecOptions.findAll({ filters: { list: 'Bait product' }, sort: [{ field: 'sortOrder', direction: 'asc' }, { field: 'label', direction: 'asc' }], limit: 200 });
    return records.map(record => ({ id: record.id, label: record.label ?? '', active: Boolean(record.active) }));
  });

export const addBaitProduct = signedInFn({ method: 'POST', description: 'Adds a bait product to the Pestec treatment form' })
  .validator(z.object({ label: z.string().trim().min(1).max(120) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change bait products');
    const { records } = await zite.pestecOptions.findAll({ filters: { list: 'Bait product' }, limit: 200 });
    const existing = records.find(record => record.label?.trim().toLowerCase() === data.label.toLowerCase());
    if (existing) { await zite.pestecOptions.update({ id: existing.id, record: { active: true } }); return; }
    await zite.pestecOptions.create({ record: { label: data.label, list: 'Bait product', active: true, sortOrder: 100 } });
  });

export const setBaitProductActive = signedInFn({ method: 'POST', description: 'Shows or hides a bait product on the Pestec treatment form' })
  .validator(z.object({ id: z.string().min(1), active: z.boolean() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change bait products');
    const option = await zite.pestecOptions.findOne({ id: data.id });
    if (!option || option.list !== 'Bait product') throw new ZiteError('NOT_FOUND', 'No such bait product');
    if (option.label === 'Other' && !data.active) throw new ZiteError('BAD_REQUEST', '“Other” stays on the form so Pestec can type a product that isn’t listed.');
    await zite.pestecOptions.update({ id: option.id, record: { active: data.active } });
  });

// Supervisors list (spec 4.10): anyone can see who the supervisors are; only supervisors change it,
// and the last one can't be removed. The first supervisor is added in the database by a workspace editor.

export const listSupervisors = signedInFn({ method: 'GET', description: 'Lists the supervisors who can archive complaints and change Settings' })
  .handler(async () => {
    const { records } = await zite.supervisors.findAll({ sort: [{ field: 'email', direction: 'asc' }], limit: 200 });
    return records.map(record => ({ id: record.id, email: record.email ?? '', name: record.name ?? '' }));
  });

export const addSupervisor = signedInFn({ method: 'POST', description: 'Adds a supervisor (supervisors only)' })
  .validator(z.object({ email: z.string().trim().email(), name: z.string().trim().max(120).optional() }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'add supervisors');
    const email = data.email.toLowerCase();
    if (!email.endsWith('@sfdph.org')) throw new ZiteError('BAD_REQUEST', 'Use an @sfdph.org address.');
    const { records } = await zite.supervisors.findAll({ limit: 200 });
    if (records.some(record => record.email?.trim().toLowerCase() === email)) return;
    await zite.supervisors.create({ record: { email, name: data.name?.trim() || null } });
  });

export const removeSupervisor = signedInFn({ method: 'POST', description: 'Removes a supervisor, never the last one (supervisors only)' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'remove supervisors');
    const { records } = await zite.supervisors.findAll({ limit: 200 });
    if (!records.some(record => record.id === data.id)) throw new ZiteError('NOT_FOUND', 'No such supervisor');
    if (records.length <= 1) throw new ZiteError('BAD_REQUEST', 'Add another supervisor before removing the last one.');
    await zite.supervisors.delete({ id: data.id });
  });
