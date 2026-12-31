/// <reference types="bun-types/sqlite" />
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { legacyBreakdownFilter } from './surveillance-breakdown';

test('legacy mosquito tags fill only missing breakdown answers', () => {
  const db = new Database(':memory:');
  try {
    const stage = (label: string) => legacyBreakdownFilter(label, 'Larvae', 'missingStage', 'legacy', l => l === 'Larvae' ? 'larvae' : 'adults');
    const source = (label: string) => legacyBreakdownFilter(label, 'Catch basin', 'missingSource', 'legacy', l => l === 'Catch basin' ? 'catchBasin' : 'tire');
    const rows = db.query(`
      WITH fixtures(id, legacy, missingStage, larvae, adults, missingSource, catchBasin, tire) AS (
        VALUES
          (1, 1, 1, 0, 0, 1, 0, 0), -- legacy tag only
          (2, 1, 0, 0, 1, 0, 0, 1), -- conflicting explicit answers
          (3, 1, 0, 1, 0, 0, 1, 0), -- matching explicit answers
          (4, 1, 0, 0, 1, 1, 0, 0), -- explicit stage, missing source
          (5, 1, 1, 0, 0, 0, 0, 1), -- missing stage, explicit source
          (6, 0, 1, 0, 0, 1, 0, 0), -- untagged, missing both
          (7, 0, 0, 1, 0, 0, 1, 0)  -- untagged explicit answers
      )
      SELECT id, ${stage('Larvae')} AS larvae, ${stage('Adults')} AS adults,
        ${stage('Not recorded')} AS stageMissing, ${source('Catch basin')} AS catchBasin,
        ${source('Tire')} AS tire, ${source('Not recorded')} AS sourceMissing
      FROM fixtures ORDER BY id
    `).all();
    expect(rows).toEqual([
      { id: 1, larvae: 1, adults: 0, stageMissing: 0, catchBasin: 1, tire: 0, sourceMissing: 0 },
      { id: 2, larvae: 0, adults: 1, stageMissing: 0, catchBasin: 0, tire: 1, sourceMissing: 0 },
      { id: 3, larvae: 1, adults: 0, stageMissing: 0, catchBasin: 1, tire: 0, sourceMissing: 0 },
      { id: 4, larvae: 0, adults: 1, stageMissing: 0, catchBasin: 1, tire: 0, sourceMissing: 0 },
      { id: 5, larvae: 1, adults: 0, stageMissing: 0, catchBasin: 0, tire: 1, sourceMissing: 0 },
      { id: 6, larvae: 0, adults: 0, stageMissing: 1, catchBasin: 0, tire: 0, sourceMissing: 1 },
      { id: 7, larvae: 1, adults: 0, stageMissing: 0, catchBasin: 1, tire: 0, sourceMissing: 0 },
    ]);
    const totals = db.query(`
      WITH fixtures(legacy, missingStage, larvae, missingSource, catchBasin) AS (
        VALUES (1, 1, 0, 1, 0), (1, 0, 1, 0, 1), (0, 1, 0, 1, 0)
      )
      SELECT COUNT(*) FILTER (WHERE ${stage('Larvae')}) AS larvae,
        COUNT(*) FILTER (WHERE ${source('Catch basin')}) AS catchBasin,
        COUNT(*) FILTER (WHERE ${stage('Not recorded')}) AS stageMissing,
        COUNT(*) FILTER (WHERE ${source('Not recorded')}) AS sourceMissing
      FROM fixtures
    `).get();
    expect(totals).toEqual({ larvae: 2, catchBasin: 2, stageMissing: 1, sourceMissing: 1 });
  } finally {
    db.close();
  }
});
