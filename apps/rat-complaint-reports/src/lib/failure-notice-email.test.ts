import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { failureNoticeEmail, type NoticeDetails } from './failure-notice-email';
import type { TreatmentFailure } from './treatment-failures';

const failure: TreatmentFailure = {
  activityId: '11111111-2222-3333-4444-5555abcdef01', recordId: '', locationRecordId: '', noticeNumber: 'TF-261222-CDEF01', status: 'Waiting', location: '100 Test St', crossStreet: 'Mission St', zipCode: '94103', exactSpot: 'NW corner',
  latitude: 37.76, longitude: -122.42, dateObserved: '2026-12-22', backdated: false, lifeStages: ['Larvae', 'Pupae'], level: 'High', pesticide: 'FourStar Briquet, 1 briquet', photos: [{ url: 'https://example.com/a.jpg', filename: 'a.jpg' }], photoSkipped: false,
  technicianName: 'Test Technician', sentDay: '', resolutionNote: 'Staff only note', stillFailure: true, correctedAfterSending: false,
};
const briquet = { text: 'FourStar Briquet, 1 briquet', registration: '83362-3-AA', appliedAt: '2026-12-22T18:15:00Z' };
const words = (html: string) => html.replace(/<style.*?<\/style>/gs, '').replace(/<br>/g, ' / ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const said = (change: Partial<TreatmentFailure> = {}, details: Partial<NoticeDetails> = {}, repeats: string[] = []) => {
  const { subject, html } = failureNoticeEmail({ ...failure, ...change }, { backdated: false, pesticides: [briquet], ...details }, repeats);
  return { subject, html, text: words(html) };
};

describe('the treatment failure notice to Pestec', () => {
  it('says the place, the finding and what DPH applied', () => {
    const { subject, text } = said();
    assert.equal(subject, 'Mosquito activity notice: 100 Test St, Northwest corner');
    for (const part of [
      '100 Test St, Northwest corner, 94103', 'Date Observed Dec 22, 2026', 'Mosquito larvae and pupae in catch basin water', 'High level', '1 attached',
      'Pesticide Applied by DPH FourStar Briquet, 1 briquet / EPA Reg. No. 83362-3-AA / Applied Dec 22, 2026, 10:15 AM',
    ]) assert.ok(text.includes(part), part);
  });
  it('asks for nothing, and never has a notice number, a name or a staff note', () => {
    const { subject, text } = said({}, { backdated: true }, ['NW corner: found 2 times']);
    assert.doesNotMatch(subject + text, /re-?treat|please|again|due |failure|TF-|Technician|Staff only/i);
  });
  it('lists every product, and leaves out an EPA number or time nobody recorded', () => {
    const { text } = said({}, { pesticides: [briquet, { text: 'BTI Dunk, 2 briquets', registration: '', appliedAt: '' }] });
    assert.ok(text.includes('10:15 AM PT / BTI Dunk, 2 briquets'));
    assert.equal(text.split('EPA Reg. No.').length, 2);
    assert.equal(text.split('Applied Dec').length, 2);
  });
  it('says the level once: High as the red pill, any other in bold', () => {
    assert.ok(said({ level: 'Moderate' }).text.includes('Mosquito Level Moderate'));
    assert.doesNotMatch(said({ level: 'Moderate' }).text, /Moderate level/);
    assert.match(said().text, /Mosquito Level\s+High level/);
    assert.equal(said().text.split('High').length, 2);
  });
  it('has the seal, a wide map over the facts, and short facts two to a row', () => {
    const { html } = said({}, { mapImage: 'https://8egyt2wsfk.zite.so/api/email-map.png?lat=37.76000&lng=-122.42000&sig=ab' });
    assert.match(html, /<img src="https:\/\/8egyt2wsfk\.zite\.so\/email-seal\.png" width="76" height="76" alt="" /);
    assert.match(html, /<img src="[^"]*sig=ab&amp;size=wide" width="592" alt="Map with a red dot on the pin at 100 Test St, Northwest corner, 94103"/);
    assert.equal(html.split('email-map.png').length, 2);
    assert.ok(html.indexOf('size=wide') < html.indexOf('Where (Location / Cross Streets)'));
    assert.match(html, /<tr><td[^>]*width="50%"[^>]*><div[^>]*>Where [\s\S]*?width="50%"[^>]*><div[^>]*>GPS Coordinates</);
  });
  it('shows small pictures only of photos kept by the app, and says they are attached', () => {
    const ours = [{ url: 'https://uploads.zite.com/a/one.jpg', filename: 'one.jpg' }, { url: 'https://uploads.zite.com/a/two.HEIC', filename: 'two.HEIC' }, { url: 'https://evil.example/x.jpg', filename: 'x.jpg' }];
    const { html, text } = said({ photos: ours });
    assert.equal(html.split('<img src="https://uploads.zite.com/a/one.jpg"').length, 2);
    assert.doesNotMatch(html, /two\.HEIC|evil\.example/);
    assert.ok(text.includes('Photos (3)'));
    assert.ok(text.includes('3 photos taken by Department staff during the site visit, also attached to this email.'));
    assert.match(html, /alt="Photo 1 of 1"/);
  });
  it('ends with how to reach the office, and says only once that it is for records', () => {
    const { text } = said();
    assert.equal(text.split('for your records').length, 2);
    assert.doesNotMatch(text, /courtesy notice|Observed Dec 22, 2026 \|/);
    assert.match(text, /For questions, reply to this email or call\s+415-252-3800/);
    assert.ok(text.includes('Healthy Housing and Vector Control | 49 South Van Ness Ave, Suite 600, San Francisco, CA 94103 |'));
  });
  it('says None when no pesticide was applied', () => {
    assert.ok(said({}, { pesticides: [] }).text.includes('Pesticide Applied by DPH None'));
  });
  it('marks a backdated entry and a repeat only when it is one', () => {
    assert.doesNotMatch(said().text, /Logged after|Repeat/);
    const { text } = said({}, { backdated: true }, ['NW corner: found 2 times']);
    assert.ok(text.includes('Dec 22, 2026 / Logged after the visit'));
    assert.ok(text.includes('Repeat detection — Northwest corner catch basin: Live mosquitoes found 2 times.'));
  });
  it('escapes what people type, and works with no pin, corner or level', () => {
    const { html } = said({ location: '<b>1</b>', latitude: null, longitude: null, exactSpot: '', crossStreet: '', level: '' }, { pesticides: [{ text: '<i>x</i>', registration: '<u>1</u>', appliedAt: '' }] });
    assert.doesNotMatch(html, /<b>1|<i>x|<u>1|google\.com\/maps|Mosquito Level/);
  });
});
