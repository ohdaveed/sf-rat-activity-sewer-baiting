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
  resolutionNote: string;
  /** False when a correction means the answers no longer show a failure. Only a failure someone already acted on is kept after that. */
  stillFailure: boolean;
  /** Pestec was told something that has since been corrected. */
  correctedAfterSending: boolean;
};

export const FAILURE_STATUSES = ['Waiting', 'Sent', 'Resolved', 'Not a failure'] as const;
export type FailureStatus = (typeof FAILURE_STATUSES)[number];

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

/** Waiting first, then sent with the oldest first, then the settled ones. */
export function sortFailures(failures: readonly TreatmentFailure[]) {
  const pick = (status: FailureStatus) => failures.filter(item => item.status === status);
  return {
    waiting: pick('Waiting').sort((a, b) => a.dateObserved.localeCompare(b.dateObserved)),
    sent: pick('Sent').sort((a, b) => a.sentDay.localeCompare(b.sentDay)),
    settled: failures.filter(item => item.status === 'Resolved' || item.status === 'Not a failure').sort((a, b) => b.dateObserved.localeCompare(a.dateObserved)),
  };
}

export const stagesFound = (failure: Pick<TreatmentFailure, 'lifeStages'>) => failure.lifeStages.join(' and ').toLowerCase() || 'larvae';
