import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { emailButton, emailPage, factRows, itemCard, keyPanel, paragraph, placeFacts, placeLines } from './email-layout';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('the shared email layout', () => {
  it('escapes everything typed by a person', () => {
    const bad = '<img src=x onerror=1>';
    const html = emailPage({ preview: bad, title: bad, note: bad, body: paragraph(bad) + factRows([[bad, bad]]) + itemCard({ title: bad, note: bad, rows: [[bad, bad]] })
      + keyPanel({ label: bad, headline: bad, lines: [bad, placeLines({ location: bad, crossStreet: bad, zipCode: bad, exactSpot: bad })] }) + emailButton(`https://example.com/"${bad}`, bad) });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('com/"<');
  });
  it('says the place once: corner, map link, address, cross street, coordinates', () => {
    const { html } = placeLines({ location: '2800 24th St', zipCode: '94110', crossStreet: 'York St', exactSpot: 'SE corner', latitude: 37.75, longitude: -122.42 });
    const order = ['Southeast corner', 'Open in Google Maps', '2800 24th St, 94110', 'Near York St', '37.75, -122.42'].map(part => html.indexOf(part));
    expect(order.every(at => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html.split('2800 24th St')).toHaveLength(2);
  });
  it('gives each fact its own row with a header cell, so a program can read it', () => {
    const html = factRows(placeFacts({ location: '2800 24th St', zipCode: '94110', crossStreet: 'York St', exactSpot: 'SE corner', latitude: 37.75, longitude: -122.42 }));
    const rows = [...html.matchAll(/<th scope="row"[^>]*>(.*?)<\/th><td[^>]*>(.*?)<\/td>/g)].map(match => [match[1], match[2]!.replace(/<[^>]+>/g, '')]);
    expect(rows).toEqual([['Address', '2800 24th St'], ['Cross street', 'York St'], ['ZIP code', '94110'], ['Where exactly', 'Southeast corner'], ['Coordinates', '37.75, -122.42'], ['Map', 'Open in Google Maps']]);
  });
  it('leaves out rows with nothing in them', () => {
    expect(factRows([['Level', ''], ['Notes', ' ']])).toBe('');
  });
  it('is the same file in both apps', () => {
    for (const file of ['email-layout.ts', 'email-map.ts']) {
      expect(read(`../../../pestec-treatment-report/src/lib/${file}`)).toBe(read(`./${file}`));
    }
  });
});
