import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { banner, emailButtons, emailPage, fineNote, infoGrid, levelPill, noteCard, paragraph, placeCard, placeCells, PRIVACY_NOTE, sectionHeading } from './email-layout';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const place = { location: '2800 24th St', zipCode: '94110', crossStreet: 'York St', exactSpot: 'SE corner', latitude: 37.75, longitude: -122.42 };

describe('the shared email layout', () => {
  it('escapes everything typed by a person', () => {
    const bad = '<img src=x onerror=1>';
    const html = emailPage({
      preview: bad, title: bad, subtitle: bad, banner: banner(bad), footer: [bad],
      body: paragraph(bad) + infoGrid([[bad, bad], ...placeCells({ location: bad, crossStreet: bad, zipCode: bad, exactSpot: bad })]) + placeCard({ eyebrow: bad, title: bad, rows: [[bad, bad]] })
        + noteCard(bad, bad) + sectionHeading(bad) + fineNote(bad) + emailButtons([{ href: `https://example.com/"${bad}`, label: bad }]),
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
    expect(html.match(/class="hhvc-col"/g)).toHaveLength(4);
    expect(emailPage({ preview: '', title: 'x', subtitle: '', body: html })).toContain('@media only screen and (max-width:600px)');
    expect(infoGrid([['A', ''], ['B', ' ']])).toBe('');
  });
  it('wraps a long web address instead of widening the email', () => {
    for (const html of [infoGrid([['Notes', 'x']]), placeCard({ title: 'x', rows: [['Notes', 'x']] }), paragraph('x')]) {
      expect(html.slice(0, html.indexOf('>'))).toContain('word-break:break-word');
    }
  });
  it('gives every link outside a button the same color', () => {
    const links = infoGrid(placeCells(place)).match(/<a [^>]*>/g)!;
    expect(links).toHaveLength(1);
    expect(links.every(link => link.includes('color:#005a9c'))).toBe(true);
  });
  it('uses real buttons, which Outlook needs, with the main action first', () => {
    const html = emailButtons([{ href: 'https://a.example', label: 'Report' }, { href: 'https://b.example', label: 'Confirm', look: 'quiet' }]);
    expect(html.match(/<a class="button"/g)).toHaveLength(2);
    expect(html.indexOf('Report')).toBeLessThan(html.indexOf('Confirm'));
  });
  it('puts a card title one level under its section', () => {
    expect(sectionHeading('x')).toStartWith('<h2');
    expect(placeCard({ title: 'x', rows: [['a', 'b']] })).toContain('<h3');
  });
  it('colors a level by how bad it is', () => {
    expect(levelPill('High')).toContain('#991b1b');
    expect(levelPill('Moderate')).toContain('#92400e');
    expect(levelPill('Low')).toContain('#334155');
    expect(levelPill('')).toBe('');
  });
  it('always ends with the privacy line', () => {
    expect(emailPage({ preview: '', title: 'x', subtitle: '', body: '', footer: ['Request 1'] })).toContain(PRIVACY_NOTE);
  });
  it('is the same file in both apps', () => {
    for (const file of ['email-layout.ts', 'email-map.ts']) {
      expect(read(`../../../pestec-treatment-report/src/lib/${file}`)).toBe(read(`./${file}`));
    }
  });
});
