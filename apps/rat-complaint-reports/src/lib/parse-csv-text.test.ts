import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvText } from './complaints-csv';

describe('reading a CSV', () => {
  it('parses RFC-4180 quoted commas, escaped quotes, multiline notes, and UTF-8 BOM', () => {
    const csv = [
      '\uFEFFRequest Number,Date Responded,Location,Notes',
      'SBR-2026-00011,2026-12-20,"Market St & 2nd St","Line 1\n""Quoted"" note, ok"',
    ].join('\r\n');

    const rows = parseCsvText(csv);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], ['Request Number', 'Date Responded', 'Location', 'Notes']);
    assert.deepEqual(rows[1], [
      'SBR-2026-00011',
      '2026-12-20',
      'Market St & 2nd St',
      'Line 1\n"Quoted" note, ok',
    ]);
  });
});
