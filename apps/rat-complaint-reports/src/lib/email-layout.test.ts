import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { emailButton, emailPage, factRows, itemCard, keyPanel, paragraph, placeFacts, placeLines, sectionTitle } from './email-layout';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('the shared email layout', () => {
  it('escapes everything typed by a person', () => {
    const bad = '<img src=x onerror=1>';
    const html = emailPage({ preview: bad, title: bad, body: paragraph(bad) + factRows([[bad, bad]]) + itemCard({ title: bad, rows: [[bad, bad]] })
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
    expect(rows).toEqual([['Address: ', '2800 24th St'], ['Cross street: ', 'York St'], ['ZIP code: ', '94110'], ['Where exactly: ', 'Southeast corner'], ['Coordinates: ', '37.75, -122.42'], ['Map: ', 'Open 2800 24th St in Google Maps']]);
  });
  it('wraps a long web address instead of widening the email', () => {
    for (const html of [factRows([['Notes', 'x']]), itemCard({ title: 'x', rows: [['Notes', 'x']] }), keyPanel({ label: 'x', headline: 'x', lines: ['x'] }), paragraph('x')]) {
      expect(html.slice(0, html.indexOf('>'))).toContain('word-break:break-word');
    }
  });
  it('gives every link outside a button the same color', () => {
    const place = { location: '2800 24th St', latitude: 37.75, longitude: -122.42 };
    const links = `${factRows(placeFacts(place))}${placeLines(place).html}`.match(/<a [^>]*>/g)!;
    expect(links).toHaveLength(2);
    expect(links.every(link => link.includes('color:#1b519e'))).toBe(true);
  });
  it('puts a card title one level under its section', () => {
    expect(sectionTitle('x')).toStartWith('<h2');
    expect(itemCard({ title: 'x', rows: [['a', 'b']] })).toContain('<h3');
    expect(sectionTitle('x', 3)).toStartWith('<h3');
    expect(itemCard({ title: 'x', rows: [['a', 'b']], level: 4 })).toContain('<h4');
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
