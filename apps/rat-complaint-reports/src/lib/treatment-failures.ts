import { formatFullDay } from './dates';
import { basinPlace, spotInWords } from './email-map';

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

const stagesFound = (failure: Pick<TreatmentFailure, 'lifeStages'>) => failure.lifeStages.join(' and ').toLowerCase() || 'larvae';

/** The notice is only for Pestec's information. It never asks them to treat again or gives a date. */
export const noticeMessage = (failure: Pick<TreatmentFailure, 'lifeStages' | 'location' | 'zipCode' | 'exactSpot' | 'noticeNumber'>) => ({
  subject: `For your information: mosquito ${stagesFound(failure)} at ${[failure.location, failure.zipCode].filter(Boolean).join(', ')} (${failure.noticeNumber})`,
  heading: 'Mosquito activity in a catch basin',
  paragraphs: [
    'Hello Pestec team,',
    `We would like to let you know that our staff found live mosquito ${stagesFound(failure)} on your monthly treatment route, in ${basinPlace(failure.exactSpot, failure.location)}. The details are below for your reference.`,
    'This notice is for your information only, and no reply is needed. If you have any questions, we would be glad to help.',
  ],
  closing: 'Thank you for your partnership in controlling mosquitoes in San Francisco.',
});

/** Everything Pestec is told. Built from named fields, so staff notes, names and complaints can't slip in. */
export function noticeRows(failure: Omit<TreatmentFailure, 'technicianName'>, repeats: readonly string[] = []): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ['Reference', failure.noticeNumber],
    ['Location', [failure.location, failure.crossStreet && `near ${failure.crossStreet}`, failure.zipCode].filter(Boolean).join(', ')],
    ['Where exactly', spotInWords(failure.exactSpot)],
    ['Seen on', formatFullDay(failure.dateObserved)],
    ['Found', `Mosquito ${stagesFound(failure)} in catch basin water`],
    ['Repeat catch basin', repeats.map(spotInWords).join('. ')],
    ['How many', failure.level],
    ['Pesticide we applied', failure.pesticide || 'None'],
    ['Photos', failure.photos.length ? `${failure.photos.length} attached` : 'None taken'],
  ];
  return rows.filter(([, value]) => Boolean(value));
}
