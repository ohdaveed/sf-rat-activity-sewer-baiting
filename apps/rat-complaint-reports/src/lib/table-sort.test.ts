import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextSort, sortRows } from './table-sort';

describe('nextSort', () => {
  it('goes from highest first, to lowest first, to the list’s own order', () => {
    const first = nextSort(null, 'Sent');
    assert.deepEqual(first, { header: 'Sent', direction: 'descending' });
    const second = nextSort(first, 'Sent');
    assert.deepEqual(second, { header: 'Sent', direction: 'ascending' });
    assert.equal(nextSort(second, 'Sent'), null);
  });
  it('starts again on another column', () => {
    assert.deepEqual(nextSort({ header: 'Sent', direction: 'ascending' }, 'Due'), { header: 'Due', direction: 'descending' });
  });
});

describe('sortRows', () => {
  const rows = [{ id: 'a', n: 9 }, { id: 'b', n: 10 }, { id: 'c', n: 9 }, { id: 'd', n: 100 }];
  const ids = (sorted: Array<{ id: string }>) => sorted.map(row => row.id).join('');
  it('sorts numbers as numbers, keeps ties in their old order and leaves the rows given alone', () => {
    assert.equal(ids(sortRows(rows, row => row.n, 'descending')), 'dbac');
    assert.equal(ids(sortRows(rows, row => row.n, 'ascending')), 'acbd');
    assert.equal(ids(rows), 'abcd');
  });
  it('keeps rows with no date last either way', () => {
    const days = [{ id: 'a', day: '' }, { id: 'b', day: '2026-12-01' }, { id: 'c', day: '2027-01-02' }];
    assert.equal(ids(sortRows(days, row => row.day, 'descending')), 'cba');
    assert.equal(ids(sortRows(days, row => row.day, 'ascending')), 'bca');
  });
});
