import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from './db.server';
import { DPH_CONTACT_TYPES, REMOVABLE_CONTACT_TYPES } from './pestec-staff.server';
import { isEmailTestMode } from './outgoing-email.server';
import { requireSupervisor } from './access.server';
import { isRequestOpen } from './locations';
import { visitReviewSchema } from './visit-review';
import { saveVisitReview } from './visit-review.server';

// Staff-side Pestec tools: revoke a link, mark a visit reviewed or flag it, and the Settings lists
// for DPH contacts (mosquito alerts, Pestec replies, technician emails) and bait products.
// Revoke, review and flagging for follow-up are open to every technician; clearing a follow-up flag, closing a request
// and the Settings lists are supervisors only (spec 2, 4.10).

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

export const markPestecVisitReviewed = signedInFn({ method: 'POST', description: 'Marks a Pestec treatment visit as reviewed, or flags it for follow-up' })
  .validator(visitReviewSchema)
  .handler(async ({ data, context }) => { await saveVisitReview(data, context.user); });

export const getEmailTestMode = signedInFn({ method: 'GET', description: 'Says whether Pestec emails go to the test address instead of real people' })
  .handler(async () => ({ testMode: isEmailTestMode() }));

const contactType = z.enum(DPH_CONTACT_TYPES);

export const listDphContacts = signedInFn({ method: 'GET', description: 'Lists DPH addresses for mosquito alerts, Pestec replies and technician emails' })
  .handler(async () => {
    const { records: all } = await zite.emailRecipients.findAll({ limit: 500, sort: [{ field: 'email', direction: 'asc' }] });
    const records = all.filter(record => (DPH_CONTACT_TYPES as readonly string[]).includes(record.recipientType ?? ''));
    return records.map(({ id, email, name, recipientType }) => ({ id, email: email ?? '', name: name ?? '', type: recipientType ?? '' }));
  });

export const addDphContact = signedInFn({ method: 'POST', description: 'Adds a DPH address for mosquito alerts, Pestec replies or technician emails' })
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

export const removeDphContact = signedInFn({ method: 'POST', description: 'Removes a DPH mosquito-alert or technician address' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'change DPH contacts');
    const recipient = await zite.emailRecipients.findOne({ id: data.id });
    if (!recipient || !REMOVABLE_CONTACT_TYPES.includes(recipient.recipientType ?? '')) throw new ZiteError('NOT_FOUND', 'No such mosquito alert or technician address');
    await zite.emailRecipients.delete({ id: data.id });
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
