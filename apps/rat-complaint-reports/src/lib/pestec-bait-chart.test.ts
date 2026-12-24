import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BAIT_BANDS, baitChartRows, responseGap } from './pestec-bait-chart';
import { BAIT_EATEN_ORDER, HEAVY_TAKE } from './pestec-dashboard.types';

describe('BAIT_BANDS', () => {
  it('gives every stored answer exactly one band', () => {
    const answers = BAIT_BANDS.flatMap(band => band.answers);
    assert.deepEqual([...answers].sort(), [...BAIT_EATEN_ORDER].sort());
  });
  it('marks as heavy the same answers the Heavy bait take number counts', () => {
    const heavy = BAIT_BANDS.filter(band => band.heavy).flatMap(band => band.answers);
    assert.deepEqual([...heavy].sort(), [...HEAVY_TAKE].sort());
  });
});

describe('baitChartRows', () => {
  it('puts 76-100% and All gone in one band and counts heavy take from rated locations', () => {
    const [row] = baitChartRows([{ week: '2026-12-21', total: 9, counts: { 'None eaten': 2, '1-25%': 2, '51-75%': 1, '76-100%': 1, 'All gone - station empty': 2, 'Could not check': 1 } }]);
    assert.deepEqual(row, { week: '2026-12-21', total: 9, rated: 8, heavy: 4, none: 2, low: 2, moderate: 0, high: 1, all_gone: 3, unrated: 1 });
  });
  it('counts the three answers that say nothing about feeding, and any unknown answer, as unrated', () => {
    const [row] = baitChartRows([{ week: '2026-12-14', total: 4, counts: { 'Not eaten - bait spoiled': 1, 'Bait missing - station damaged or removed': 1, 'Could not check': 1, 'A new answer': 1 } }]);
    assert.equal(row.unrated, 4);
    assert.equal(row.rated, 0);
    assert.equal(row.heavy, 0);
  });
  it('handles no weeks', () => {
    assert.deepEqual(baitChartRows([]), []);
  });
});

describe('responseGap', () => {
  it('says requests are waiting before anything else', () => {
    assert.equal(responseGap({ waiting: 2, visits: 5, unsentVisits: 5 }), 'waiting');
  });
  it('names test sends when reports in the period answer requests never really sent', () => {
    assert.equal(responseGap({ waiting: 0, visits: 26, unsentVisits: 26 }), 'test-sends');
  });
  it('names earlier requests when reports came in but nothing was sent in the period', () => {
    assert.equal(responseGap({ waiting: 0, visits: 3, unsentVisits: 0 }), 'sent-earlier');
  });
  it('says nothing was sent when there are no reports either', () => {
    assert.equal(responseGap({ waiting: 0, visits: 0, unsentVisits: 0 }), 'none-sent');
  });
});
