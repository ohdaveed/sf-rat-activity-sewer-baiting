import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { banner, centeredButtons, EMAIL_SEAL_URL, emailButtons, emailPage, factList, infoGrid, levelPill, noteBox, paragraph, photoGallery, placeBlock, placeCard, placeCards, placeCells, PRIVACY_NOTE, ruledHeading, sectionHeading, wideMap } from './email-layout';
import { emailPhotos, MAX_EMAIL_PHOTOS } from './email-photos';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const place = { location: '2800 24th St', zipCode: '94110', crossStreet: 'York St', exactSpot: 'SE corner', latitude: 37.75, longitude: -122.42 };

describe('the shared email layout', () => {
  it('escapes everything typed by a person', () => {
    const bad = '<img src=x onerror=1>';
    const html = emailPage({
      preview: bad, title: bad, subtitle: bad, banner: banner(bad), footer: [bad],
      body: paragraph(bad) + infoGrid([[bad, bad], ...placeCells({ location: bad, crossStreet: bad, zipCode: bad, exactSpot: bad })]) + placeCard({ eyebrow: bad, title: bad, rows: [[bad, bad]] })
        + sectionHeading(bad) + emailButtons([{ href: `https://example.com/"${bad}`, label: bad }])
        + ruledHeading(bad) + noteBox(bad) + factList([[bad, bad]]) + centeredButtons([{ href: `https://example.com/"${bad}`, label: bad }])
        + placeCards(bad, [{ title: bad, lines: [bad], found: bad, severity: bad, observed: [bad], map: bad }]) + photoGallery([{ url: `https://uploads.zite.com/"${bad}` }], bad, bad),
    });
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('"<img');
    expect(html).not.toContain('com/"<');
  });
  it('says the place once: address and corner, cross street, map link, then the coordinates', () => {
    const html = infoGrid(placeCells(place));
    const order = ['2800 24th St, Southeast corner, 94110', 'Near York St', 'Open in Google Maps', 'Latitude: <strong>37.75</strong>', 'Longitude: <strong>-122.42</strong>'].map(part => html.indexOf(part));
    expect(order.every(at => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html.split('2800 24th St')).toHaveLength(2);
  });
  it('shows the map picture under the coordinates, linked to Google Maps, with its credit and alt text', () => {
    const html = infoGrid(placeCells({ ...place, mapImage: 'https://8egyt2wsfk.zite.so/api/email-map.png?lat=37.75000&lng=-122.42000&sig=ab"cd' }));
    const img = html.match(/<img [^>]*>/)![0];
    expect(img).toContain('src="https://8egyt2wsfk.zite.so/api/email-map.png?lat=37.75000&amp;lng=-122.42000&amp;sig=ab&quot;cd"');
    expect(img).toContain('width="256"');
    expect(img).toContain('alt="Map with a red dot on the pin at 2800 24th St, Southeast corner, 94110"');
    expect(img).toContain('max-width:100%');
    expect(html.indexOf('Longitude:')).toBeLessThan(html.indexOf('<img'));
    expect(html).toContain('OpenStreetMap</a> contributors');
    expect(html.slice(html.lastIndexOf('<a ', html.indexOf('<img')), html.indexOf('<img'))).toContain('google.com/maps');
  });
  it('shows no map picture without one, or without a pin', () => {
    expect(infoGrid(placeCells(place))).not.toContain('<img');
    expect(infoGrid(placeCells({ ...place, latitude: null, mapImage: 'https://x.example/m.png' }))).not.toContain('<img');
  });
  it('puts two facts on each row, leaves out empty ones, and stacks them on a phone', () => {
    const html = infoGrid([['A', 'one'], ['Empty', ''], ['B', 'two'], ['C', 'three']]);
    expect(html.match(/<tr>/g)).toHaveLength(2);
    expect(html).not.toContain('Empty');
    expect(html.match(/class="hhvc-col hhvc-text"/g)).toHaveLength(4);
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
    expect(links.every(link => link.includes('color:#1b519e'))).toBe(true);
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
  it('shows only a high level in red', () => {
    expect(levelPill('High')).toContain('#9b3921');
    expect(levelPill('Moderate')).toContain('#0b0c0c');
    expect(levelPill('Low')).toContain('#0b0c0c');
    expect(levelPill('')).toBe('');
  });
  it('always ends with the privacy line', () => {
    expect(emailPage({ preview: '', title: 'x', subtitle: '', body: '', footer: ['Request 1'] })).toContain(PRIVACY_NOTE);
  });
  it('pairs short facts in the emails Pestec gets, and gives a long one the whole row', () => {
    const long = 'A sentence long enough that half the email would squeeze it onto several lines.';
    const html = factList([['A', 'one'], ['B', 'two'], ['C', 'three'], ['Long', long], ['D', { html: '<strong>Pat</strong><br>pat@example.com<br>(415) 555-0100' }], ['E', 'four']]);
    // A and B, C alone, Long alone, D and E.
    expect(html.match(/<tr>/g)).toHaveLength(4);
    expect(html.match(/colspan="2"/g)).toHaveLength(2);
    expect(html.match(/class="hhvc-col hhvc-text" width="50%"/g)).toHaveLength(4);
  });
  it('leaves out empty facts in the emails Pestec gets', () => {
    const html = factList([['A', 'one'], ['Empty', ''], ['B', { html: '<em>two</em>' }]]);
    expect(html.match(/<tr>/g)).toHaveLength(1);
    expect(html).toContain('<strong>one</strong>');
    expect(html).toContain('<em>two</em>');
    expect(html).not.toContain('Empty');
    expect(factList([['A', ' ']])).toBe('');
  });
  it('builds the buttons in the middle by hand: the first filled, the next outlined, with padding Outlook reads', () => {
    const html = centeredButtons([{ href: 'https://a.example', label: 'Confirm' }, { href: 'https://b.example', label: 'Report', look: 'outline' }]);
    expect(html).not.toContain('class="button"');
    expect(html.match(/<table role="presentation" align="center"/g)).toHaveLength(2);
    expect(html.match(/mso-padding-alt:11px 28px/g)).toHaveLength(2);
    expect(html.indexOf('Confirm')).toBeLessThan(html.indexOf('Report'));
    expect(html).toMatch(/bgcolor="#2a60af"[^>]*>\s*<a href="https:\/\/a\.example" style="[^"]*color:#ffffff/);
    expect(html).toMatch(/class="hhvc-ghost" bgcolor="#ffffff"[^>]*><a href="https:\/\/b\.example" class="hhvc-ghost" style="[^"]*color:#1b519e/);
    expect(centeredButtons([])).toBe('');
  });
  it('draws the wide map across the top, from the same signed address with its size added', () => {
    const mapImage = 'https://8egyt2wsfk.zite.so/api/email-map.png?lat=37.75000&lng=-122.42000&sig=abcd';
    const html = placeBlock({ ...place, mapImage }, true);
    expect(html.match(/<img [^>]*>/)![0]).toContain(`src="${mapImage.replace(/&/g, '&amp;')}&amp;size=wide" width="592" alt="Map with a red dot on the pin at 2800 24th St, Southeast corner, 94110"`);
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('2800 24th St, Southeast corner, 94110</strong>'));
    expect(html).toContain('OpenStreetMap</a> contributors');
    expect(html).not.toContain('<table');
    expect(wideMap(place)).toBe('');
    expect(infoGrid(placeCells({ ...place, mapImage }, undefined, false))).not.toContain('<img');
  });
  it('shows up to three photos across, each linked to the full photo, and says how many there are', () => {
    const photos = [1, 2, 3, 4].map(n => ({ url: `https://uploads.zite.com/a/${n}.jpg` }));
    const html = photoGallery(photos, 'Photos (4)', '4 photos.');
    expect(html.match(/<tr>/g)).toHaveLength(2);
    expect(html.match(/<img /g)).toHaveLength(4);
    expect(html).toContain('<a href="https://uploads.zite.com/a/4.jpg"');
    expect(html).toContain('alt="Photo 4 of 4"');
    expect(html).toContain('width="176"');
    expect(photoGallery(photos.slice(0, 2), 'Photos (2)', 'x')).toContain('width="270"');
    expect(photoGallery([], 'Photos (0)', 'x')).toBe('');
  });
  it('only shows pictures the app keeps, of a kind mail apps can draw, and no more than six', () => {
    const file = (url: string, mimeType?: string, filename = '') => ({ url, mimeType, filename });
    expect(emailPhotos([
      file('https://uploads.zite.com/a/1', 'image/jpeg'), file('https://eu-uploads.zite.com/a/2.png'), file('https://files.zite.com/a/3', undefined, 'three.WEBP'),
      file('https://uploads.zite.com/a/4', 'image/heic', 'four.jpg'), file('https://uploads.zite.com/a/5.pdf', 'application/pdf'), file('https://uploads.zite.com.evil.example/6.jpg', 'image/jpeg'),
      file('http://uploads.zite.com/a/7.jpg', 'image/jpeg'), file('', 'image/png'),
    ]).map(photo => photo.url)).toEqual(['https://uploads.zite.com/a/1', 'https://eu-uploads.zite.com/a/2.png', 'https://files.zite.com/a/3']);
    expect(emailPhotos(Array.from({ length: 9 }, (_, n) => file(`https://uploads.zite.com/a/${n}.jpg`)))).toHaveLength(MAX_EMAIL_PHOTOS);
  });
  it('puts the seal in the header only when asked, small on a phone, with no alt text to read out', () => {
    const page = (seal: boolean) => emailPage({ preview: '', title: 'x', subtitle: '', body: '', seal });
    expect(page(false)).not.toContain('<img');
    expect(page(true)).toContain(`<img src="${EMAIL_SEAL_URL}" width="76" height="76" alt="" `);
    expect(page(true)).toContain('.hhvc-seal img{width:48px!important;height:48px!important;}');
    const png = readFileSync(new URL('../../../pestec-treatment-report/public/email-seal.png', import.meta.url));
    expect([...png.subarray(0, 4)]).toEqual([137, 80, 78, 71]);
    expect(png.readUInt32BE(16)).toBe(152);
    expect(png.length).toBeLessThan(20_000);
    expect(EMAIL_SEAL_URL).toBe('https://8egyt2wsfk.zite.so/email-seal.png');
  });
  it('is the same file in both apps', () => {
    for (const file of ['email-layout.ts', 'email-map.ts', 'email-map-image.server.ts']) {
      expect(read(`../../../pestec-treatment-report/src/lib/${file}`)).toBe(read(`./${file}`));
    }
  });
});
