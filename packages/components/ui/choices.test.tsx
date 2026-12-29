import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup as html } from 'react-dom/server';

import { FilterChip } from './filter-chip';
import { Loading } from './loading';
import { SegmentedButtons } from './segmented-buttons';
import { Skeleton } from './skeleton';

const OPTIONS = [{ value: 'list', label: 'List' }, { value: 'map', label: 'Map' }] as const;

describe('SegmentedButtons', () => {
  test('only the picked button is pressed and has the check', () => {
    const out = html(<SegmentedButtons label="View" options={OPTIONS} value="map" onChange={() => {}} />);
    expect(out).toContain('role="group" aria-label="View"');
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(out).toMatch(/aria-pressed="true"[^>]*><svg.*<\/svg>Map/);
    expect(out.match(/<svg/g)).toHaveLength(1);
  });

  test('a group with no room for a check has a bar in its place', () => {
    const out = html(<SegmentedButtons mark="bar" label="View" options={OPTIONS} value="map" onChange={() => {}} />);
    expect(out).not.toContain('<svg');
    expect(out).toContain('after:bg-primary');
  });

  test('a grid takes the place of the row', () => {
    const out = html(<SegmentedButtons className="grid grid-cols-2" label="View" options={OPTIONS} value="map" onChange={() => {}} />);
    expect(/<div[^>]*class="([^"]*)"/.exec(out)?.[1]).not.toContain('inline-flex');
  });
});

describe('FilterChip', () => {
  test('the check takes the place of the icon when it is on', () => {
    expect(html(<FilterChip on={false} icon={<i />}>x</FilterChip>)).toContain('<i></i>x');
    const on = html(<FilterChip on icon={<i />}>x</FilterChip>);
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain('<svg');
    expect(on).not.toContain('<i>');
  });

  test('a map mark stays when it is on', () => {
    const on = html(<FilterChip on mark={<i />}>x</FilterChip>);
    expect(on).toContain('<i></i>x');
    expect(on).not.toContain('<svg');
  });
});

test('Loading starts as an empty status, so the words added a moment later are read out', () => {
  expect(html(<Loading label="Loading locations"><Skeleton className="h-48" /></Loading>)).toMatch(/^<div role="status".*<span class="sr-only"><\/span><\/div>$/);
});
