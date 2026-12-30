import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { SelectionBar } from './SelectionBar';

const bar = (count: number, total: number, max: number, scope = '', all = count >= Math.min(total, max)) => renderToStaticMarkup(
  <SelectionBar id="all" count={count} all={all} total={total} max={max} scope={scope} onAll={() => {}} onClear={() => {}} />,
);
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

describe('SelectionBar', () => {
  it('offers everything, and nothing to clear, until something is ticked', () => {
    expect(words(bar(0, 2, 10))).toBe('Select all 2');
    expect(bar(0, 2, 10)).toContain('data-state="unchecked"');
  });
  it('says how many are ticked and offers Clear', () => {
    expect(words(bar(1, 2, 10))).toBe('Select all 2 1 selected Clear');
    expect(bar(1, 2, 10)).toContain('data-state="indeterminate"');
    expect(bar(2, 2, 10)).toContain('data-state="checked"');
  });
  it('names the filter, so the count is not taken for the whole tab', () => {
    expect(words(bar(0, 3, 10, 'High'))).toBe('Select all 3 High');
  });
  it('stops at the most that can be sent at once, and says so', () => {
    expect(words(bar(25, 73, 25))).toBe('Select first 25 25 selected Clear Send up to 25 at a time.');
    expect(bar(25, 73, 25)).toContain('data-state="checked"');
  });
  it('is not checked by a full batch that is not the first one, so a tap selects the first and does not clear', () => {
    expect(bar(25, 73, 25, '', false)).toContain('data-state="indeterminate"');
  });
});
