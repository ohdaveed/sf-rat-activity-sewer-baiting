// The Bait eaten chart on Pestec results: which stored answers make up each band, and the numbers behind each bar.

import { UNRATED } from './pestec-dashboard.types';
import type { PestecDashboard } from './pestec-dashboard.types';

export type BaitBandKey = 'none' | 'low' | 'moderate' | 'high' | 'all_gone' | 'unrated';

export type BaitBand = {
  key: BaitBandKey;
  label: string;
  /** Stored Bait Eaten answers counted in this band. */
  answers: readonly string[];
  /** Over half the bait gone. These bands are the "heavy take" share. */
  heavy: boolean;
  fill: string;
  stroke: string;
};

/**
 * Bands from the bottom of the bar to the top. Colors are the Bait eaten fills David set on 2026-12-24
 * (grey, blue, yellow, orange, red), with a darker outline so pale bands don't fade into the card.
 * Two fills are a step darker than his list, because the pale pairs failed a color-difference check:
 * 1–25% (sky-200 beside the grey) and 51–75% (orange-300 beside the yellow).
 * 76–100% and "All gone" share the top band, as in his table.
 */
export const BAIT_BANDS: readonly BaitBand[] = [
  { key: 'none', label: 'None eaten', answers: ['None eaten'], heavy: false, fill: '#E2E8F0', stroke: '#94A3B8' },
  { key: 'low', label: '1–25%', answers: ['1-25%'], heavy: false, fill: '#38BDF8', stroke: '#0284C7' },
  { key: 'moderate', label: '26–50%', answers: ['26-50%'], heavy: false, fill: '#FCD34D', stroke: '#D97706' },
  { key: 'high', label: '51–75%', answers: ['51-75%'], heavy: true, fill: '#FB923C', stroke: '#EA580C' },
  { key: 'all_gone', label: '76–100% or all gone', answers: ['76-100%', 'All gone - station empty'], heavy: true, fill: '#E11D48', stroke: '#9F1239' },
  // Spoiled, missing or unchecked bait says nothing about feeding. Drawn hatched, not as a color.
  { key: 'unrated', label: 'Couldn’t rate', answers: UNRATED, heavy: false, fill: '#FFFFFF', stroke: '#64748B' },
];

const bandOf = new Map<string, BaitBandKey>(BAIT_BANDS.flatMap(band => band.answers.map(answer => [answer, band.key] as const)));

export type BaitChartRow = Record<BaitBandKey, number> & {
  week: string;
  total: number;
  /** Locations with an answer that says how much was eaten. */
  rated: number;
  /** Rated locations with over half the bait gone. */
  heavy: number;
};

/** Each week's answers, one count for each band. An answer the chart doesn't know counts as "Couldn't rate". */
export function baitChartRows(weeks: PestecDashboard['baitWeeks']): BaitChartRow[] {
  return weeks.map(week => {
    const row: BaitChartRow = { week: week.week, total: week.total, rated: 0, heavy: 0, none: 0, low: 0, moderate: 0, high: 0, all_gone: 0, unrated: 0 };
    for (const [answer, count] of Object.entries(week.counts)) {
      row[bandOf.get(answer) ?? 'unrated'] += count;
    }
    row.rated = row.total - row.unrated;
    row.heavy = BAIT_BANDS.filter(band => band.heavy).reduce((sum, band) => sum + row[band.key], 0);
    return row;
  });
}

export type ResponseGap = 'none-sent' | 'waiting' | 'test-sends' | 'sent-earlier';

/**
 * Why Days to respond has nothing to draw. It times a request from the day it was really sent to Pestec,
 * so a report on a test send, or on a request sent before the period, shows under Bait eaten but not here.
 */
export function responseGap(input: { waiting: number; visits: number; unsentVisits: number }): ResponseGap {
  if (input.waiting > 0) return 'waiting';
  if (input.unsentVisits > 0) return 'test-sends';
  if (input.visits > 0) return 'sent-earlier';
  return 'none-sent';
}
