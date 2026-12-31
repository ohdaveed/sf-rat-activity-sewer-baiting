import { addDays, PESTEC_RESPONSE_TARGET_DAYS } from './pestec-timing';

// How quickly Pestec answers, from the day each request was sent and the day of its first report.

export type SentRequest = { sentDay: string; firstVisitDay: string };
export type ResponsePeriod = {
  /** Requests whose target day was in the period and has passed, answered or not. */
  due: number;
  /** Of those, how many were answered in time. */
  withinTarget: number;
  /** Of those, how many still have no report. */
  unanswered: number;
  /** Median days to respond, for answered requests only. */
  medianDays: number | null;
};
export type ResponseWeek = { week: string; medianDays: number | null; answered: number; waiting: number };

const dayNumber = (day: string) => Date.parse(`${day}T12:00:00Z`) / 86_400_000;
export const daysBetween = (fromDay: string, toDay: string) => Math.round(dayNumber(toDay) - dayNumber(fromDay));

export function mondayOf(day: string) {
  return addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function median(values: readonly number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round(((sorted[middle - 1] + sorted[middle]) / 2) * 10) / 10;
}

const responseDays = (request: SentRequest) => Math.max(0, daysBetween(request.sentDay, request.firstVisitDay));
const sentIn = (requests: readonly SentRequest[], from: string, to: string) => requests.filter(request => request.sentDay >= from && request.sentDay <= to);

/**
 * The target counts requests by the day they were due, not sent. The target is as long as the shortest period,
 * so by the day sent nothing in that period would be due yet. Requests still inside their target days are left out,
 * answered or not: counting only the quick answers would make the newest requests look better than they are.
 */
export function responsePeriod(requests: readonly SentRequest[], from: string, to: string, today: string): ResponsePeriod {
  const sent = sentIn(requests, from, to);
  const due = requests.filter(request => {
    const dueDay = addDays(request.sentDay, PESTEC_RESPONSE_TARGET_DAYS);
    return dueDay >= from && dueDay <= to && dueDay < today;
  });
  return {
    due: due.length,
    withinTarget: due.filter(request => request.firstVisitDay && responseDays(request) <= PESTEC_RESPONSE_TARGET_DAYS).length,
    unanswered: due.filter(request => !request.firstVisitDay).length,
    medianDays: median(sent.filter(request => request.firstVisitDay).map(responseDays)),
  };
}

/**
 * Every week from the first one with data to the end of the period, so a chart shows a quiet week as a gap
 * instead of drawing the weeks around it side by side. `weeks` is oldest first, each one a Monday.
 */
export const withEveryWeek = <T extends { week: string }>(weeks: readonly T[], to: string, empty: (week: string) => T) => fillGaps(weeks, to, empty, week => addDays(week, 7));

/** The same for months. Each `week` is the first day of a month. */
export const withEveryMonth = <T extends { week: string }>(months: readonly T[], to: string, empty: (month: string) => T) => fillGaps(months, to, empty, month => `${addDays(month, 31).slice(0, 7)}-01`);

function fillGaps<T extends { week: string }>(weeks: readonly T[], to: string, empty: (week: string) => T, next: (week: string) => string): T[] {
  if (!weeks.length) return [];
  const found = new Map(weeks.map(entry => [entry.week, entry]));
  const all: T[] = [];
  for (let week = weeks[0].week; week <= to; week = next(week)) all.push(found.get(week) ?? empty(week));
  return all;
}

/** One entry for each week from the first with a request sent, oldest first. A week with none has no median. */
export function responseWeeks(requests: readonly SentRequest[], from: string, to: string): ResponseWeek[] {
  const weeks = new Map<string, SentRequest[]>();
  for (const request of sentIn(requests, from, to)) {
    const week = mondayOf(request.sentDay);
    weeks.set(week, [...(weeks.get(week) ?? []), request]);
  }
  const sentWeeks = [...weeks].sort(([a], [b]) => a.localeCompare(b)).map(([week, sent]): ResponseWeek => {
    const answered = sent.filter(request => request.firstVisitDay);
    return { week, medianDays: median(answered.map(responseDays)), answered: answered.length, waiting: sent.length - answered.length };
  });
  return withEveryWeek(sentWeeks, to, week => ({ week, medianDays: null, answered: 0, waiting: 0 }));
}
