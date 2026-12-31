// Pestec response targets, shared by the baiting request email and the staff view.
// Days are San Francisco calendar days. Business days skip Saturdays and Sundays only (no holidays).

/** DPH asks Pestec to treat within this many days of the baiting request email: two periods of 15 days. Both apps use it. */
export const PESTEC_RESPONSE_TARGET_DAYS = 2 * 15;
/** A request not confirmed within this many business days of sending is flagged. */
export const PESTEC_ACK_BUSINESS_DAYS = 2;

/** A date-time as its San Francisco calendar day, YYYY-MM-DD. */
export const sfDayOf = (value: string | Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));

const dayToUtc = (day: string) => new Date(`${day}T12:00:00Z`);

/** Adds whole calendar days to a YYYY-MM-DD day. */
export function addDays(day: string, days: number) {
  const date = dayToUtc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Weekdays after `fromDay` up to and including `toDay`. */
export function businessDaysBetween(fromDay: string, toDay: string) {
  let count = 0;
  for (let day = addDays(fromDay, 1); day <= toDay; day = addDays(day, 1)) {
    const weekday = dayToUtc(day).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

/** How long a Pestec link works after the first send: an initial visit plus pulse visits. */
export const PESTEC_LINK_DAYS = 120;
const LINK_MS = PESTEC_LINK_DAYS * 86_400_000;

type SendDates = { sentToPestecAt?: unknown; pestecLinkExpiresAt?: unknown };
const msOf = (value: unknown) => (value ? new Date(value as string | Date).getTime() || 0 : 0);

/**
 * When a request was first sent for real. Sent To Pestec At holds only the last send, but the link's end date is set
 * on the first send and resends keep it. A late resend can add one more PESTEC_LINK_DAYS, which puts the end further
 * off than one send could. With no link to go by, such as after it is revoked, this is the last send.
 */
export function firstSentAt(request: SendDates) {
  const sent = msOf(request.sentToPestecAt);
  if (!sent) return '';
  const expires = msOf(request.pestecLinkExpiresAt);
  const first = expires ? expires - (expires - sent > LINK_MS + 60_000 ? 2 : 1) * LINK_MS : sent;
  return new Date(Math.min(first, sent)).toISOString();
}

/** Whether any of these other requests had gone to Pestec before this one was made. */
export const wasSentBefore = (others: readonly SendDates[], madeAt: unknown) =>
  others.some(other => { const first = msOf(firstSentAt(other)); return first > 0 && first < (msOf(madeAt) || Date.now()); });

export type PestecTiming = {
  sentDay: string; openedDay: string; acknowledgedDay: string; baitedDay: string; dueBy: string;
  /** Sent, not acknowledged, no report yet, and more than PESTEC_ACK_BUSINESS_DAYS business days have passed. */
  acknowledgementLate: boolean;
  /** Sent, no report yet, and the response target has passed. */
  overdue: boolean;
};

/** The one word a list shows for a late request. Overdue is the more serious, so it wins when both apply. */
export const pestecLateWord = (timing: Pick<PestecTiming, 'overdue' | 'acknowledgementLate'>) =>
  timing.overdue ? 'Overdue' : timing.acknowledgementLate ? 'Not confirmed' : null;

export function pestecTiming(
  request: { sentToPestecAt: string; emailFirstOpenedAt: string; acknowledgedAt: string; pestecStatus?: string; pestecVisits: Array<{ dateResponded: string }> },
  now = new Date(),
): PestecTiming {
  const sentDay = request.sentToPestecAt ? sfDayOf(request.sentToPestecAt) : '';
  const today = sfDayOf(now);
  const baitedDays = request.pestecVisits.map(visit => visit.dateResponded).filter(Boolean).sort();
  const baitedDay = baitedDays[0] ?? '';
  // Nobody is waiting on a closed request, so it's never late.
  const waiting = !baitedDay && request.pestecStatus !== 'Closed';
  const dueBy = sentDay ? addDays(sentDay, PESTEC_RESPONSE_TARGET_DAYS) : '';
  return {
    sentDay,
    openedDay: request.emailFirstOpenedAt ? sfDayOf(request.emailFirstOpenedAt) : '',
    acknowledgedDay: request.acknowledgedAt ? sfDayOf(request.acknowledgedAt) : '',
    baitedDay,
    dueBy,
    acknowledgementLate: Boolean(sentDay && !request.acknowledgedAt && waiting && businessDaysBetween(sentDay, today) > PESTEC_ACK_BUSINESS_DAYS),
    overdue: Boolean(dueBy && waiting && today > dueBy),
  };
}
