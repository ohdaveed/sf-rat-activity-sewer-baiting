import { describe, expect, it } from 'bun:test';
import { banner, emailButtons, emailPage, infoGrid, levelPill, paragraph, placeCells, PRIVACY_NOTE } from './email-layout';

const place = { location: '2800 24th St', zipCode: '94110', crossStreet: 'York St', exactSpot: 'SE corner', latitude: 37.75, longitude: -122.42 };

describe('the shared email layout', () => {
  it('escapes everything typed by a person', () => {
    const bad = '<img src=x onerror=1>';
    const html = emailPage({
      preview: bad, title: bad, subtitle: bad, banner: banner(bad), footer: [bad],
      body: paragraph(bad) + infoGrid([[bad, bad], ...placeCells({ location: bad, crossStreet: bad, zipCode: bad, exactSpot: bad })]) + emailButtons([{ href: `https://example.com/"${bad}`, label: bad }]),
    });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('com/"<');
  });
  it('says the place once: address and corner, cross street, map link, then the coordinates', () => {
    const html = infoGrid(placeCells(place));
    const order = ['2800 24th St, Southeast corner, 94110', 'Near York St', 'Open in Google Maps', 'Latitude: <strong>37.75</strong>', 'Longitude: <strong>-122.42</strong>'].map(part => html.indexOf(part));
    expect(order.every(at => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html.split('2800 24th St')).toHaveLength(2);
  });
  it('puts two facts on each row, leaves out empty ones, and stacks them on a phone', () => {
    const html = infoGrid([['A', 'one'], ['Empty', ''], ['B', 'two'], ['C', 'three']]);
    expect(html.match(/<tr>/g)).toHaveLength(2);
    expect(html).not.toContain('Empty');
    expect(html.match(/class="hhvc-col hhvc-text"/g)).toHaveLength(4);
    expect(emailPage({ preview: '', title: 'x', subtitle: '', body: html })).toContain('@media only screen and (max-width:600px)');
    expect(infoGrid([['A', ''], ['B', ' ']])).toBe('');
  });
  it('gives every link outside a button the same color', () => {
    const links = infoGrid(placeCells(place)).match(/<a [^>]*>/g)!;
    expect(links).toHaveLength(1);
    expect(links.every(link => link.includes('color:#1b519e'))).toBe(true);
  });
  it('uses real buttons, which Outlook needs, with the main action first', () => {
    const html = emailButtons([{ href: 'https://a.example', label: 'Report' }, { href: 'https://b.example', label: 'Confirm', look: 'quiet' }]);
    expect(html.match(/<a class="button"/g)).toHaveLength(2);
    expect(html.indexOf('Report')).toBeLessThan(html.indexOf('Confirm'));
  });
  it('shows only a high level in red', () => {
    expect(levelPill('High')).toContain('#9b3921');
    expect(levelPill('Moderate')).toContain('#0b0c0c');
    expect(levelPill('Low')).toContain('#0b0c0c');
    expect(levelPill('')).toBe('');
  });
  it('always ends with the privacy line', () => {
    expect(emailPage({ preview: '', title: 'x', subtitle: '', body: '', footer: ['Request 1'] })).toContain(PRIVACY_NOTE);
  });
});
