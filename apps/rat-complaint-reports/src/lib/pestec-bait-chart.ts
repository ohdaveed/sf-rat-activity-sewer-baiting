// The Bait eaten chart on Pestec results: its bands, and the numbers behind each bar.
// Colors and the answer-to-band rule come from the badge registry in status.ts, so the chart, its key and
// a bait-eaten badge on any page always agree.

import { ACTIVITY_BADGES, BAIT_EATEN_CHART_SERIES, baitEatenLevel, type ActivityLevel } from './status';
import type { PestecDashboard } from './pestec-dashboard.types';

export type BaitBand = {
  key: ActivityLevel;
  label: string;
  /** Over half the bait gone. These bands are the "heavy take" share. */
  heavy: boolean;
  fill: string;
  stroke: string;
};

// 76-100% and "All gone" share the top band, so the chart names both. A badge on one location keeps its own words.
const CHART_LABELS: Record<ActivityLevel, string> = {
  none: 'None eaten', low: '1–25%', moderate: '26–50%', high: '51–75%', all_gone: '76–100% or all gone', unrated: 'Couldn’t rate',
};
/** The bands the Heavy bait take number counts (HEAVY_TAKE in pestec-dashboard.types.ts). */
const HEAVY_LEVELS: readonly ActivityLevel[] = ['high', 'all_gone'];

/** Bands from the bottom of the bar to the top. */
export const BAIT_BANDS: readonly BaitBand[] = BAIT_EATEN_CHART_SERIES.map(key => ({
  key, label: CHART_LABELS[key], heavy: HEAVY_LEVELS.includes(key), fill: ACTIVITY_BADGES[key].fillHex, stroke: ACTIVITY_BADGES[key].strokeHex,
}));

export type BaitChartRow = Record<ActivityLevel, number> & {
  week: string;
  total: number;
  /** Locations with an answer that says how much was eaten. */
  rated: number;
  /** Rated locations with over half the bait gone. */
  heavy: number;
};

/** Each week's answers, one count for each band. An answer the registry doesn't know counts as "Couldn't rate". */
export function baitChartRows(weeks: PestecDashboard['baitWeeks']): BaitChartRow[] {
  return weeks.map(week => {
    const row: BaitChartRow = { week: week.week, total: week.total, rated: 0, heavy: 0, none: 0, low: 0, moderate: 0, high: 0, all_gone: 0, unrated: 0 };
    for (const [answer, count] of Object.entries(week.counts)) row[baitEatenLevel(answer)] += count;
    row.rated = row.total - row.unrated;
    row.heavy = HEAVY_LEVELS.reduce((sum, level) => sum + row[level], 0);
    return row;
  });
}

export type ResponseGap = 'none-sent' | 'waiting' | 'not-sent' | 'sent-earlier';

/**
 * Why Days to respond has nothing to draw. It times a request from the day it really went to Pestec.
 * So a report on a test send or an unsent request, or on a request sent before the period, shows under
 * Bait eaten but not here.
 */
export function responseGap(input: { waiting: number; visits: number; unsentVisits: number }): ResponseGap {
  if (input.waiting > 0) return 'waiting';
  if (input.unsentVisits > 0) return 'not-sent';
  if (input.visits > 0) return 'sent-earlier';
  return 'none-sent';
}
