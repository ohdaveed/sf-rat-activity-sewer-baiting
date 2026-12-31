import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapKeyEntry } from './MapKeyEntry';

describe('MapKeyEntry', () => {
  it('marks a visible layer with a high-contrast highlight and a check', () => {
    const html = renderToStaticMarkup(<MapKeyEntry active>Activity</MapKeyEntry>);
    expect(html).toContain('bg-secondary');
    expect(html).toContain('Shown on map');
    expect(html).toContain('<svg');
  });

  it('keeps hidden layer labels legible without the active highlight', () => {
    const html = renderToStaticMarkup(<MapKeyEntry active={false}>Complaints</MapKeyEntry>);
    expect(html).not.toContain('bg-secondary');
    expect(html).toContain('text-foreground');
    expect(html).toContain('Not shown on map');
  });
});
