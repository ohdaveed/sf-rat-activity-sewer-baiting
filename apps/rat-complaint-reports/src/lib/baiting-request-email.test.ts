import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { baitingRequestEmail, treatBy, type BaitingRequestEmail, type RequestSpot } from './baiting-request-email';

const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<(?:br|\/t[dhr]|\/p|\/div|\/h\d)[^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const spot = (extra: Partial<RequestSpot> = {}): RequestSpot => ({
  date: '2026-12-23', time: '10:20 AM', pests: ['Rats'], signs: ['Droppings', 'Rub Marks'], severity: 'High', treat: 'Catch basin', address: '',
  exactSpot: 'NW corner', latitude: 37.75, longitude: -122.42, ...extra,
});
const email = (change: Partial<BaitingRequestEmail> = {}) => baitingRequestEmail({
  isUpdate: false, where: { location: '1 Test St', zipCode: '94110', latitude: 37.75, longitude: -122.42 }, address: '1 Test St, 94110', treat: '1 catch basin', instruction: '', different: '',
  link: { url: 'https://example.com/?r=1', expiresAt: '2027-02-22T20:00:00Z' }, found: [], details: [['Request number', 'SBR-1']], spots: [spot()], hasActivity: true,
  requester: { name: 'Pat', email: 'pat@example.com', workPhone: '' }, ...change,
}).html;

describe('the baiting request email', () => {
  it('says what to treat and by when before anything else', () => {
    const html = email({ treat: '2 catch basins', spots: [spot(), spot({ exactSpot: 'NE corner' })] });
    const text = words(html);
    const order = ['Sewer baiting request 1 Test St, 94110', 'Action required: Treat 2 catch basins by', 'Rodent activity has been identified at the locations below. Please Confirm receipt first to acknowledge this request, then complete treatment at each site listed under “Where to treat”.', 'Report treatment results', 'Where to treat (2)', 'Request details'].map(part => text.indexOf(part, text.indexOf('Sewer baiting request 1 Test St')));
    expect(order.every(at => at >= 0)).toBe(true);
    // The inbox line gives the count and the first step. The subject already has the address.
    expect(html).toMatch(/<div style="display:none[^>]*>Action required: Treat 2 catch basins by [A-Z][a-z]{2} \d+, \d{4}\. Please confirm receipt\.<\/div>/);
    // The headline has the day, so the sentence doesn't count days as well.
    expect(text).not.toContain('within 14 days');
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it('gives each place a numbered row with its corner, finding, severity, time and map', () => {
    const html = email({ treat: '2 catch basins', spots: [spot(), spot({ exactSpot: 'NE corner', severity: 'Moderate', time: '10:24 AM' })] });
    for (const part of ['1. Catch basin', '2. Catch basin', 'Northwest corner', 'Northeast corner', 'Rats: droppings, rub marks', 'High severity', 'Moderate severity', 'Dec 23, 2026 10:24 AM']) expect(words(html)).toContain(part);
    expect(html).toContain('<th scope="col"');
    expect(html.match(/<th scope="row"/g)).toHaveLength(2);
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
    expect(html).not.toContain('<img');
  });
  it('stacks the rows on a phone, without the column names', () => {
    expect(email()).toMatch(/@media only screen and \(max-width:600px\).*\.hhvc-head\{display:none!important;\}/);
    expect(email()).toContain('class="hhvc-head ');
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
