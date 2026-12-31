import { formatFullDay } from './dates';
import { basinPlace, spotInWords } from './email-map';

/** Larvae or pupae in a public catch basin, which Pestec treats every month. */
export type TreatmentFailure = {
  activityId: string;
  /** '' until a supervisor acts on it. */
  recordId: string;
  /** The location it is filed under. '' while it still needs one. */
  locationRecordId: string;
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
  /** The technician entered it after the visit, with the time it was seen. */
  backdated: boolean;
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

/** Still a failure that Pestec hasn't been told about. The number beside Review and on the Review page. */
export const stillToSend = (item: Pick<TreatmentFailure, 'status' | 'stillFailure'>) => item.status === 'Waiting' && item.stillFailure;

/** Waiting first, then sent with the oldest first, then the settled ones. */
export function sortFailures(failures: readonly TreatmentFailure[]) {
  const pick = (status: FailureStatus) => failures.filter(item => item.status === status);
  return {
    // The ones that can be sent come first, so "Select first 25" never ticks a row that isn't on screen yet.
    waiting: pick('Waiting').sort((a, b) => Number(b.stillFailure) - Number(a.stillFailure) || a.dateObserved.localeCompare(b.dateObserved)),
    sent: pick('Sent').sort((a, b) => a.sentDay.localeCompare(b.sentDay)),
    settled: failures.filter(item => item.status === 'Resolved' || item.status === 'Not a failure').sort((a, b) => b.dateObserved.localeCompare(a.dateObserved)),
  };
}

export const stagesFound = (failure: Pick<TreatmentFailure, 'lifeStages'>) => failure.lifeStages.join(' and ').toLowerCase() || 'larvae';

/** The notice is only for Pestec's information. It never asks them to treat again or gives a date. */
export function noticeMessage(failure: Pick<TreatmentFailure, 'lifeStages' | 'location' | 'exactSpot' | 'dateObserved'>) {
  const place = basinPlace(failure.exactSpot, failure.location);
  const day = formatFullDay(failure.dateObserved);
  const corner = spotInWords(failure.exactSpot);
  const several = place.startsWith('catch basins');
  const name = 'Mosquito activity notice';
  const at = (where: string) => (where ? `${name}: ${where}` : name);
  return {
    // The plainer wording David approved on Dec 26, 2026. The subject names the corner too, as the title does.
    subject: at([failure.location.trim(), corner].filter(Boolean).join(', ')),
    heading: at([failure.location.trim(), corner].filter(Boolean).join(', ')),
    summary: `${day ? `On ${day}, our` : 'Our'} staff found live mosquito ${stagesFound(failure)} in the catch ${several ? 'basins below. They are' : 'basin below. It is'} on your monthly treatment route.`,
    note: 'This is for your records. You don’t need to reply.',
  };
}

/** The repeat strip: one line for each repeat catch basin, corners and dates only. */
export const repeatBanner = (repeats: readonly string[]) => repeats.map(line =>
  `Repeat detection — ${spotInWords(line).replace(': found ', ' catch basin: Live mosquitoes found ').replace(' in 12 months', ' in the past 12 months')}.`);
