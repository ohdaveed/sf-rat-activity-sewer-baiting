import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readAllPages, uuidsOnly } from './sql-pages';

const rowsOf = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `00000000-0000-0000-0000-${String(index + 1).padStart(12, '0')}` }));
const reader = (table: Array<{ id: string }>, onPage: (page: number) => void = () => {}) => {
  let page = 0;
  return async (afterId: string) => {
    onPage(page);
    page += 1;
    return table.filter(row => row.id > afterId).slice(0, 1000);
  };
};

describe('reading a whole table', () => {
  it('returns every row once, whatever the page boundaries', async () => {
    for (const count of [0, 1, 1000, 2500]) {
      const table = rowsOf(count);
      assert.deepEqual(await readAllPages(reader(table)), table, `${count} rows`);
    }
  });

  it('skips nothing when a row already read goes away between pages', async () => {
    const table = rowsOf(2500);
    const last = table[2499]!;
    const read = await readAllPages(reader(table, page => { if (page === 1) table.splice(0, 5); }));
    assert.equal(read.length, 2500);
    assert.equal(new Set(read.map(row => row.id)).size, 2500);
    assert.equal(read.at(-1), last);
  });

  it('keeps only real record ids', () => {
    const id = '430e5175-af14-4882-a621-6d9cc49ee98a';
    assert.deepEqual(uuidsOnly(['', 'abc', id, `${id}x`, "' OR 1=1"]), [id]);
  });
});
