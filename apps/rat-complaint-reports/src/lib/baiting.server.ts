import { stringList, text } from './row-values';
import { zite } from './db.server';
import { technicianEmails, uniqueEmails } from './staff-recipients.server';
import { mosquitoAlertEmail, type MosquitoAlert } from './mosquito-alert-email';
import { isEmailTestMode, sendOutgoingEmail } from './outgoing-email.server';
export const MOSQUITO_ALERT_FALLBACK = 'david.arrizon@sfdph.org';

type AuthUser = { id: string; email: string; name?: string | null };

const firstId = (value: unknown) => stringList(value)[0] ?? '';

/** Auto-links any orphaned Baiting Requests whose Complaint ID Entered matches a newly created complaint. */
export async function linkOrphanedBaitingRequests(complaintId: string, complaintRecordId: string) {
  const cleaned = complaintId.trim();
  if (!cleaned) return 0;
  const { rows } = await zite.sql({
    query: `
      SELECT r.id::text AS id
      FROM "SewerBaitingRequests" r
      LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
      WHERE cl."sewerBaitingRequestsId" IS NULL
        AND UPPER(TRIM(COALESCE(r."complaintIdEntered", ''))) = UPPER($1)
      LIMIT 100
    `,
    params: [cleaned],
  });
  if (!rows.length) return 0;

  for (const row of rows) {
    await zite.sewerBaitingRequests.update({ id: text(row.id), record: { complaint: [complaintRecordId] } });
  }
  return rows.length;
}

/** `requestId` is the activity's id. Records when it went out. */
export async function sendTechnicianMosquitoAlert(args: MosquitoAlert) {
  try {
    const [{ records }, supervisors, technicians] = await Promise.all([
      zite.emailRecipients.findAll({ filters: { recipientType: 'Mosquito alerts' }, limit: 100 }),
      // No supervisor has sent anything yet, so every supervisor is told.
      zite.supervisors.findAll({ limit: 200 }).then(found => found.records).catch(error => { console.error('Could not look up supervisors.', error); return []; }),
      technicianEmails(),
    ]);
    const to = uniqueEmails([...records, ...supervisors].map(item => item.email).concat(technicians));
    const recipients = to.length ? to : [MOSQUITO_ALERT_FALLBACK];
    const result = await sendOutgoingEmail({
      to: recipients,
      ...mosquitoAlertEmail(args, to.length > 0),
      attachments: args.photos.map(file => ({ filename: file.filename, url: file.url })),
      idempotencyKey: isEmailTestMode()
        ? `tech-mosquito-test-${args.requestId}-${Date.now()}`
        : `tech-mosquito-${args.requestId}`,
    });
    if (result.success) {
      // The email is out either way. Without this mark, the PUR Log offers to send it again.
      await zite.activityAreas.update({ id: args.requestId, record: { mosquitoAlertSentAt: new Date().toISOString() } })
        .catch(error => console.error('The mosquito alert went out, but that was not recorded.', error));
    }
    return result.success;
  } catch (error) {
    console.error('Could not send technician mosquito alert.', error);
    return false;
  }
}

export async function getMyWorkPhoneRecord(userId: string) {
  const { records } = await zite.technicianProfiles.findAll({ filters: { technician: userId }, limit: 1 });
  return { workPhone: records[0]?.workPhone?.trim() ?? '', profileId: records[0]?.id ?? '' };
}

export async function saveMyWorkPhoneRecord(userId: string, workPhone: string) {
  const cleaned = workPhone.trim();
  const { records } = await zite.technicianProfiles.findAll({ filters: { technician: userId }, limit: 1 });
  if (records[0]) {
    await zite.technicianProfiles.update({ id: records[0].id, record: { workPhone: cleaned || null } });
  } else if (cleaned) {
    await zite.technicianProfiles.create({ record: { technician: [userId], workPhone: cleaned } });
  }
  return { workPhone: cleaned };
}
