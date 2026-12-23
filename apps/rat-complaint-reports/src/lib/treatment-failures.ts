import { formatDay } from './dates';

/** Larvae or pupae in a public catch basin, which Pestec treats every month. */
export type TreatmentFailure = {
  activityId: string;
  /** '' until a supervisor acts on it. */
  recordId: string;
  noticeNumber: string;
  status: FailureStatus;
  location: string;
  crossStreet: string;
  zipCode: string;
  exactSpot: string;
  latitude: number | null;
  longitude: number | null;
  /** YYYY-MM-DD */
  dateObserved: string;
  lifeStages: string[];
  level: string;
  pesticide: string;
  photos: Array<{ url: string; filename: string }>;
  photoSkipped: boolean;
  /** Staff only. */
  technicianName: string;
  sentDay: string;
  dueDate: string;
  resolutionNote: string;
};

export const FAILURE_STATUSES = ['Waiting', 'Sent', 'Resolved', 'Not a failure'] as const;
export type FailureStatus = (typeof FAILURE_STATUSES)[number];
export const FAILURE_DUE_DAYS = 7;

/** A date field comes back as midnight UTC, so its day is read as written. Converting it to San Francisco time gives the day before. */
export const calendarDay = (value: unknown) => (typeof value === 'string' ? value.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? '' : '');

export const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** The same activity always gets the same number, so a repeated tap can't make a second notice. */
export const noticeNumberFor = (activityId: string, dateObserved: string) =>
  `TF-${dateObserved.replace(/\D/g, '').slice(2) || '000000'}-${activityId.replace(/-/g, '').slice(-6).toUpperCase()}`;

export const isOverdue = (failure: Pick<TreatmentFailure, 'status' | 'dueDate'>, today: string) =>
  failure.status === 'Sent' && Boolean(failure.dueDate) && failure.dueDate < today;

/** Waiting first, then sent with the earliest due date first, then the settled ones. */
export function sortFailures(failures: readonly TreatmentFailure[]) {
  const pick = (status: FailureStatus) => failures.filter(item => item.status === status);
  return {
    waiting: pick('Waiting').sort((a, b) => a.dateObserved.localeCompare(b.dateObserved)),
    sent: pick('Sent').sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    settled: failures.filter(item => item.status === 'Resolved' || item.status === 'Not a failure').sort((a, b) => b.dateObserved.localeCompare(a.dateObserved)),
  };
}

/** Everything Pestec is told. Built from named fields, so staff notes, names and complaints can't slip in. */
export function noticeRows(failure: Omit<TreatmentFailure, 'technicianName'>, dueDate: string, repeats: readonly string[] = []): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ['Notice', failure.noticeNumber],
    ['Location', [failure.location, failure.crossStreet && `near ${failure.crossStreet}`, failure.zipCode].filter(Boolean).join(', ')],
    ['Where exactly', failure.exactSpot],
    ['Seen on', formatDay(failure.dateObserved)],
    ['Found', `Mosquito ${failure.lifeStages.join(', ').toLowerCase() || 'larvae'} in catch basin water`],
    ['Repeat catch basin', repeats.join('. ')],
    ['How many', failure.level],
    ['Pesticide we applied', failure.pesticide || 'None'],
    ['Photos', failure.photos.length ? `${failure.photos.length} attached` : 'None taken'],
    ['Please re-treat by', formatDay(dueDate)],
  ];
  return rows.filter(([, value]) => Boolean(value));
}
