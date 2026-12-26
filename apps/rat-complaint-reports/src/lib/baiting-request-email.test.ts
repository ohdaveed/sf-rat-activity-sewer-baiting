import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { baitingRequestEmail, treatBy, type BaitingRequestEmail, type RequestSpot } from './baiting-request-email';

const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<(?:br|\/t[dhr]|\/p|\/div|\/h\d)[^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const spot = (extra: Partial<RequestSpot> = {}): RequestSpot => ({
  date: '2026-12-23', time: '10:20 AM', pests: ['Rats'], signs: ['Droppings', 'Rub Marks'], severity: 'High', treat: 'Catch basin', address: '',
  exactSpot: 'NW corner', latitude: 37.75, longitude: -122.42, ...extra,
});
const build = (change: Partial<BaitingRequestEmail> = {}) => baitingRequestEmail({
  isUpdate: false, where: { location: '1 Test St', zipCode: '94110', latitude: 37.75, longitude: -122.42 }, address: '1 Test St, 94110', treat: '1 catch basin', instruction: '', different: '',
  link: { url: 'https://example.com/?r=1', expiresAt: '2027-02-22T20:00:00Z' }, found: [], details: [['Request number', 'SBR-1']], photos: [], fileCount: 0, spots: [spot()], hasActivity: true,
  requester: { name: 'Pat', email: 'pat@example.com', workPhone: '' }, ...change,
});
const email = (change: Partial<BaitingRequestEmail> = {}) => build(change).html;

describe('the baiting request email', () => {
  it('says what to treat and by when before anything else', () => {
    const html = email({ treat: '2 catch basins', spots: [spot(), spot({ exactSpot: 'NE corner' })] });
    const text = words(html);
    const order = ['Baiting request 1 Test St, 94110', 'Action required: Treat 2 catch basins by', 'Rodent activity has been identified at the locations below. Please Confirm receipt first to acknowledge this request, then complete treatment at each site listed under “Where to treat”.', 'Confirm receipt', 'Report treatment results', 'Where to treat (2)', 'Request details', 'Following each site visit'].map(part => text.indexOf(part, text.indexOf('Baiting request 1 Test St')));
    expect(order.every(at => at >= 0)).toBe(true);
    // The inbox line gives the count and the first step. The subject already has the address.
    expect(html).toMatch(/<div style="display:none[^>]*>Action required: Treat 2 catch basins by [A-Z][a-z]{2} \d+, \d{4}\. Please confirm receipt\.<\/div>/);
    // The headline has the day, so the sentence doesn't count days as well.
    expect(text).not.toContain('within 14 days');
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it('gives each location a numbered card with its corner, finding, severity, time and map', () => {
    const html = email({ treat: '2 catch basins', spots: [spot(), spot({ exactSpot: 'NE corner', severity: 'Moderate', time: '10:24 AM' })] });
    for (const part of ['1. Catch basin, Northwest corner', '2. Catch basin, Northeast corner', 'Rats: droppings, rub marks.', 'High severity', 'Moderate severity', 'Dec 23, 2026, 10:24 AM PT']) expect(words(html)).toContain(part);
    // Every card names its own four parts, so it reads the same stacked on a phone.
    for (const label of ['Treat', 'What we found', 'Observed', 'Map']) expect(html.split(`>${label}</div>`)).toHaveLength(3);
    expect(html.match(/border-radius:8px;margin:0 0 12px;/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Open map for location 2, Northeast corner"');
  });
  it('keeps places with nothing to treat, or sent before, out of the list to treat', () => {
    const text = words(email({ spots: [spot({ treat: 'None', exactSpot: 'NE corner' }), spot({ treat: 'Sent before', exactSpot: 'SE corner' }), spot()] }));
    expect(text).toContain('Where to treat (1)');
    const order = ['1. Catch basin', 'Northwest corner', 'For reference only — no treatment required', '2. Activity', 'Northeast corner', 'earlier request', '3. Activity', 'Southeast corner'].map(part => text.indexOf(part));
    expect(order.every(at => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it('doesn’t say nothing needs treating when no one recorded that', () => {
    const text = words(email({ treat: '', spots: [spot({ treat: '' })] }));
    expect(text).not.toContain('no treatment required');
    expect(text).not.toContain('Where to treat');
    expect(text).toContain('Rats: droppings');
  });
  it('shows a row’s address only when it has its own', () => {
    expect(words(email()).split('1 Test St')).toHaveLength(3); // title, Location
    expect(words(email({ spots: [spot(), spot({ address: '9 Other St, 94110' })] }))).toContain('9 Other St, 94110');
  });
  it('gives an area request its instruction, not a list', () => {
    const text = words(email({ treat: '', instruction: 'Check catch basins and PG&E vaults within 150 feet of York St.', spots: [], hasActivity: false }));
    expect(text).toMatch(/Check this area by \w+ \d+, \d{4}/);
    expect(text).toContain('Check catch basins and PG&E vaults within 150 feet of York St.');
    expect(text).not.toContain('Where to treat');
  });
  it('asks for no receipt and gives no due date without a link', () => {
    const text = words(email({ link: null }));
    expect(text).toContain('Action required: Treat 1 catch basin Rodent activity has been identified at the location below. Please complete treatment at each site listed under “Where to treat”.');
    expect(text).not.toMatch(/confirm receipt|within 14 days|no sign-in/i);
  });
  it('puts what is different right under the buttons', () => {
    const text = words(email({ different: 'The problem was fixed' }));
    expect(text.indexOf('Confirm receipt')).toBeLessThan(text.indexOf('What’s different this time The problem was fixed'));
    expect(text.indexOf('What’s different this time')).toBeLessThan(text.indexOf('Where to treat (1)'));
  });
  it('escapes everything a person typed', () => {
    const bad = '<img src=x>';
    const html = email({ address: bad, different: bad, where: { location: bad }, spots: [spot({ pests: [bad], signs: [bad], address: bad + 1, exactSpot: bad })], requester: { name: bad, email: bad, workPhone: bad }, details: [['Location ID', bad]] });
    expect(html).not.toContain('<img src=x');
  });
  it('stacks the parts of a card on a phone', () => {
    expect(email()).toMatch(/@media only screen and \(max-width:600px\).*\.hhvc-cell\{display:block!important;/);
    expect(email().match(/class="hhvc-cell/g)).toHaveLength(4);
  });
  it('puts Confirm receipt first and filled, in the middle, with Report treatment results outlined under it', () => {
    const html = email();
    expect(html).not.toContain('class="button"');
    const buttons = html.match(/<table role="presentation" align="center"[\s\S]*?<\/table>/g)!;
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain('href="https://example.com/?r=1&amp;confirm=1"');
    expect(buttons[0]).toContain('bgcolor="#2a60af"');
    expect(buttons[1]).toContain('href="https://example.com/?r=1"');
    expect(buttons[1]).toContain('bgcolor="#ffffff"');
  });
  it('has the seal, a wide map over the address, and one fact to a row', () => {
    const html = email({ where: { location: '1 Test St', zipCode: '94110', latitude: 37.75, longitude: -122.42, mapImage: 'https://8egyt2wsfk.zite.so/api/email-map.png?lat=37.75000&lng=-122.42000&sig=ab' }, found: [['Pests and signs', 'Rats'], ['Date observed', 'Dec 23, 2026']] });
    expect(html).toContain('<img src="https://8egyt2wsfk.zite.so/email-seal.png" width="76" height="76" alt="" ');
    expect(html).toMatch(/<img src="[^"]*sig=ab&amp;size=wide" width="592" alt="Map with a red dot on the pin at 1 Test St, 94110"/);
    expect(html.indexOf('size=wide')).toBeLessThan(html.indexOf('GPS coordinates'));
    expect(html).not.toContain('width="50%"');
  });
  it('shows small pictures of the photos, or says how many files are attached', () => {
    expect(words(email())).toContain('Photos None');
    expect(words(email({ fileCount: 2 }))).toContain('Photos 2 attached');
    const html = email({ fileCount: 3, photos: [{ url: 'https://uploads.zite.com/a/one.jpg' }, { url: 'https://uploads.zite.com/a/two.png' }] });
    expect(html.match(/<img src="https:\/\/uploads\.zite\.com/g)).toHaveLength(2);
    expect(words(html)).toContain('Photos (3)');
    expect(words(html)).toContain('3 photos or maps from Department staff, also attached to this email.');
  });
  it('is called a baiting request, because a request can be for a tree well burrow alone', () => {
    expect(build().subject).toBe('Baiting request - 1 Test St, 94110');
    expect(build({ isUpdate: true }).subject).toBe('Updated baiting request - 1 Test St, 94110');
    expect(email() + email({ isUpdate: true })).not.toMatch(/sewer baiting/i);
  });
  it('says what the form asks for, and leaves water and mosquitoes out when only tree wells are listed', () => {
    const sewer = 'select Report treatment results to log whether each site was baited, bait applied, any access obstructions, standing water, and observed mosquito activity. On pulse baiting visits, also report how much bait was eaten. Both action links remain active';
    expect(words(email())).toContain(sewer);
    expect(words(email({ treat: '1 tree well burrow, 1 catch basin', spots: [spot({ treat: 'Burrow' }), spot()] }))).toContain(sewer);
    expect(words(email({ treat: '', instruction: 'Check catch basins within 150 feet.', spots: [], hasActivity: false }))).toContain(sewer);
    const tree = words(email({ treat: '2 tree well burrows', spots: [spot({ treat: 'Burrow' }), spot({ treat: 'Burrow', exactSpot: 'NE corner' }), spot({ treat: 'None' })] }));
    expect(tree).toContain('select Report treatment results to log whether each burrow was baited, bait applied, and any access obstructions. Both action links remain active');
    expect(tree).toContain('Action required: Treat 2 tree well burrows by');
    expect(tree).toContain('1. Tree well burrow, Northwest corner');
    expect(tree).not.toMatch(/mosquito|standing water|bait was eaten/i);
  });
  it('keeps the note about reporting in a box at the end, not in the footer', () => {
    const html = email();
    expect(html.indexOf('Following each site visit')).toBeLessThan(html.indexOf('For questions, reply'));
    expect(html.slice(html.lastIndexOf('<td', html.indexOf('Following each site visit')), html.indexOf('Following each site visit'))).toContain('border-radius:8px');
  });
});

describe('the day to treat by', () => {
  afterEach(() => { setSystemTime(); });
  it('is 14 San Francisco days on, also when the clocks change in between', () => {
    // 12:30 AM on October 25, 2026. Clocks go back on November 1.
    setSystemTime(new Date('2026-10-25T07:30:00Z'));
    expect(treatBy()).toBe('Nov 8, 2026');
  });
});
