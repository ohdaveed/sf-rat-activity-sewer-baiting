import { idText } from './structure-ids';
import { siteLabel } from './treatment-site-dashboard';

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

const flat = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const ALSO_SENT = 'Also sent at the same time:';
/** Whether these findings are saved whole, alone or beside others. "larvae" is not saved by "No larvae". Spacing is ignored. */
export const hasFindings = (saved: string | null | undefined, notes: string) =>
  `${ALSO_SENT} ${flat(saved)} ${ALSO_SENT}`.includes(`${ALSO_SENT} ${flat(notes)} ${ALSO_SENT}`);
export const joinFindings = (saved: string | null | undefined, notes: string) =>
  saved?.trim() ? saved.trim() + '\n\n' + ALSO_SENT + '\n' + notes : notes;

type SiteChoice = {id:string;name:string;type:string;structureId:string;latitude:number|null;longitude:number|null};
/** The words for each site in a list. Sites that would read the same also get their GPS pin. */
export function siteOptionLabels(sites: SiteChoice[]) {
  const plain = (s: SiteChoice) => [s.name.trim(), siteLabel(s.type), idText(s)].filter(Boolean).join(' · ');
  const same = (s: SiteChoice) => flat(plain(s)).toLowerCase();
  const counts = new Map<string, number>();
  for (const s of sites) counts.set(same(s), (counts.get(same(s)) ?? 0) + 1);
  return new Map(sites.map(s => [s.id, plain(s) + (counts.get(same(s))! < 2 ? ''
    : s.latitude !== null && s.longitude !== null ? ' · GPS pin ' + s.latitude.toFixed(6) + ', ' + s.longitude.toFixed(6) : ' · No GPS pin')]));
}

export type FollowUpView = {
  id: string; reference: string; siteId: string; siteName: string; siteType: string; structureId: string;
  latitude: number | null; longitude: number | null;
  assigneeId: string; assigneeName: string; reason: string; priority: string; dueDate: string; status: string;
  notes: string; createdAt: string; completedAt: string; completedBy: string; fingerprint: string;
  overdue: boolean; ready: boolean; canStart: boolean; canSubmit: boolean; canComplete: boolean; canCancel: boolean;
};
export type FollowUpDashboard = {
  supervisor: boolean; today: string; rows: FollowUpView[];
  sites: (SiteChoice & {status:string})[];
  staff: {id:string;name:string}[];
};
