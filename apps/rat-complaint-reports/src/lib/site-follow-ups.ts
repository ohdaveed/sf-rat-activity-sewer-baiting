export const FOLLOW_UP_PRIORITIES = ['Low', 'Normal', 'High'] as const;
export const FOLLOW_UP_STATUSES = ['Open', 'In progress', 'Completed', 'Cancelled'] as const;
export type FollowUpPriority = typeof FOLLOW_UP_PRIORITIES[number];
export type FollowUpAction = 'start' | 'findings' | 'complete' | 'cancel';

export type FollowUpRecord = {
  id: string;
  followUpId?: number | null;
  treatmentSite?: string | string[] | null;
  assignedTechnician?: string | string[] | null;
  reason?: string | null;
  priority?: string | null;
  dueDate?: string | null;
  status?: string | null;
  completionNotes?: string | null;
  createdBy?: string | string[] | null;
  completedBy?: string | string[] | null;
  createdAt?: string | null;
  completedAt?: string | null;
};

export const ids = (value: string | string[] | null | undefined) => [value ?? []].flat().filter(Boolean);
export const activeFollowUp = (status?: string | null) => status === 'Open' || status === 'In progress';
export const overdueFollowUp = (row: Pick<FollowUpRecord,'status'|'dueDate'>, today: string) =>
  activeFollowUp(row.status) && Boolean(row.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate) && row.dueDate < today);
export const readyForReview = (row: Pick<FollowUpRecord,'status'|'completionNotes'>) =>
  row.status === 'In progress' && Boolean(row.completionNotes?.trim());
export const followUpFingerprint = (row: FollowUpRecord) => JSON.stringify([
  row.id, ids(row.treatmentSite), ids(row.assignedTechnician), row.reason ?? '', row.priority ?? '',
  row.dueDate ?? '', row.status ?? '', row.completionNotes ?? '', ids(row.completedBy), row.completedAt ?? '',
]);
export function allowedFollowUpAction(row: FollowUpRecord, action: FollowUpAction, actor: {id:string;supervisor:boolean}) {
  if (!activeFollowUp(row.status)) return false;
  const assigned = ids(row.assignedTechnician).includes(actor.id);
  if (action === 'start') return assigned && row.status === 'Open';
  if (action === 'findings') return assigned && row.status === 'In progress' && !readyForReview(row);
  if (action === 'complete') return actor.supervisor && readyForReview(row);
  return action === 'cancel' && actor.supervisor;
}

export type FollowUpView = {
  id: string; reference: string; siteId: string; siteName: string; siteType: string; structureId: string;
  assigneeId: string; assigneeName: string; reason: string; priority: string; dueDate: string; status: string;
  notes: string; createdAt: string; completedAt: string; completedBy: string; fingerprint: string;
  overdue: boolean; ready: boolean; canStart: boolean; canSubmit: boolean; canComplete: boolean; canCancel: boolean;
};
export type FollowUpDashboard = {
  supervisor: boolean; today: string; rows: FollowUpView[];
  sites: {id:string;name:string;type:string;structureId:string;status:string}[];
  staff: {id:string;name:string}[];
};
