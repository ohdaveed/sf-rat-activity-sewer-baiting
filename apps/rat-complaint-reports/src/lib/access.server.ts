import { ZiteError } from 'zitejs/start';
import { APP_ID } from './app-id';
import { zite, type ComplaintsRecordType } from './db.server';

// Who may do what (spec section 2). Supervisors are listed by email in the Supervisors table;
// the match ignores case and spaces. Every check runs on the server: hiding a button is not a control.

type Caller = { id: string; email: string };

export async function isSupervisor(email: string | null | undefined) {
  const value = email?.trim().toLowerCase();
  if (!value) return false;
  const { rows } = await zite.sql({
    query: `SELECT 1 FROM "Supervisors" WHERE LOWER(TRIM("email")) = $1 LIMIT 1`,
    params: [value],
  });
  return rows.length > 0;
}

export async function requireSupervisor(user: Caller, action: string) {
  if (!(await isSupervisor(user.email))) throw new ZiteError('FORBIDDEN', `Only supervisors can ${action}.`);
}

export const isAssignedTo = (complaint: Pick<ComplaintsRecordType, 'assignedInspector'>, userId: string) =>
  [complaint.assignedInspector ?? []].flat().includes(userId);

/** Technicians edit status and assignment only on complaints assigned to them; supervisors edit any. */
export async function complaintAccess(user: Caller, complaint: Pick<ComplaintsRecordType, 'assignedInspector' | 'archived'>) {
  const supervisor = await isSupervisor(user.email);
  const canEdit = !complaint.archived && (supervisor || isAssignedTo(complaint, user.id));
  return { isSupervisor: supervisor, canEdit };
}

/** Archived complaints are hidden from technicians; supervisors can still open and restore them. */
export async function loadVisibleComplaint<T extends { archived?: boolean | null }>(user: Caller, complaint: T | undefined | null) {
  if (!complaint) throw new ZiteError('NOT_FOUND', 'No such complaint report');
  if (complaint.archived && !(await isSupervisor(user.email))) throw new ZiteError('NOT_FOUND', 'No such complaint report');
  return complaint;
}

/** The person must be a member of this app, so a complaint is never assigned to a stranger's id. */
export async function requireTeamMember(userId: string) {
  const { records } = await zite.auth.findAllUsers({ appIds: [APP_ID], filters: { id: userId }, limit: 1 });
  if (!records.length) throw new ZiteError('BAD_REQUEST', 'Pick an inspector from the team list.');
}
