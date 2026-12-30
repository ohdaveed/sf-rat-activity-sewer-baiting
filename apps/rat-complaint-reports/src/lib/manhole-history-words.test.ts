import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lastBaitedLine, nodeIdProblem, visitLine } from './manhole-history-words';

const visit = (day: string, placed: number, eaten: number, bait = 'Take Down II') => ({ day, placed, eaten, bait });

describe('past baiting in words', () => {
  it('says what was placed and eaten', () => {
    assert.equal(visitLine(visit('2025-05-13', 12, 1)), 'Take Down II · 12 blocks placed · 1 block eaten');
    assert.equal(visitLine(visit('2025-05-13', 0, 6)), 'None placed · 6 blocks eaten');
    assert.equal(visitLine(visit('2025-05-13', 0, 0)), 'No bait placed or eaten');
  });
  it('takes the last baited day from a visit that placed bait', () => {
    assert.equal(lastBaitedLine([visit('2026-01-23', 0, 0), visit('2025-11-18', 6, 0)]), 'Last baited Nov 18, 2025: 6 blocks of Take Down II.');
    assert.equal(lastBaitedLine([visit('2026-01-23', 0, 0)]), 'Visited, but no bait placed on record.');
  });
});

describe('the node ID box', () => {
  it('takes digits only, and names a PUC ID', () => {
    assert.deepEqual(['13160', ' 13160 '].map(nodeIdProblem), ['', '']);
    assert.match(nodeIdProblem('N-15396'), /PUC ID/);
    assert.match(nodeIdProblem('MH 12'), /only numbers/);
    assert.match(nodeIdProblem(' '), /Enter a node ID/);
  });
});
