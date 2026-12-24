import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mosquitoNotice, type NoticeInput } from './pestec-mosquito-notice';

const input: NoticeInput = {
  location: '100 Test St', crossStreet: 'Mission St', zipCode: '94103', exactSpot: 'NW corner', latitude: 37.76, longitude: -122.42,
  dateObserved: '2026-12-22', lifeStages: ['Larvae', 'Pupae'], level: 'High', photoCount: 1, backdated: false, repeats: [],
  pesticides: [{ text: 'FourStar Briquet, 1 briquet', registration: '83362-3-AA', appliedAt: '2026-12-22T18:15:00Z' }],
};
const words = (html: string) => html.replace(/<style>.*?<\/style>/gs, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const said = (extra: Partial<NoticeInput> = {}) => { const { subject, html } = mosquitoNotice({ ...input, ...extra }); return { subject, html, text: words(html) }; };

describe('the mosquito notice to Pestec', () => {
  it('is named for the activity and the address', () => {
    const { subject, text } = said();
    assert.equal(subject, 'Mosquito Activity Detected in Catch Basin at 100 Test St');
    assert.ok(text.includes(subject));
    assert.equal(said({ exactSpot: 'NW corner, NE corner' }).subject, 'Mosquito Activity Detected in Catch Basins at 100 Test St');
    assert.equal(said({ location: '' }).subject, 'Mosquito Activity Detected in Catch Basin');
  });
  it('is a courtesy notice that asks for nothing', () => {
    const { subject, text } = said({ repeats: [{ place: 'NW corner', times: 2, days: ['2026-11-18', '2026-12-22'] }] });
    assert.ok(text.includes('This is a courtesy notice for your records. No action or reply is needed.'));
    assert.doesNotMatch(subject + text, /re-?treat|please|again|due |failure|TF-/i);
  });
  it('says where, when, and what SFDPH applied, each with its label', () => {
    const { text, html } = said();
    for (const part of ['Address: 100 Test St', 'Cross street: Mission St', 'ZIP code: 94103', 'Where exactly: Northwest corner', 'Coordinates: 37.76, -122.42', 'Date observed: Dec 22, 2026', 'Found: Mosquito larvae and pupae', 'Mosquito level: High', 'Standing water: Yes', 'Photos: 1 attached',
      'Pesticide applied by SFDPH: FourStar Briquet, 1 briquet EPA Reg. No. 83362-3-AA Applied Dec 22, 2026, 10:15 AM']) assert.ok(text.includes(part), part);
    assert.equal(html.split('google.com/maps').length, 2);
  });
  it('lists every product, and leaves out an EPA number nobody recorded', () => {
    const { text } = said({ pesticides: [...input.pesticides, { text: 'BTI Dunk, 2 briquets', registration: '', appliedAt: '' }] });
    assert.ok(text.includes('83362-3-AA Applied Dec 22, 2026, 10:15 AM BTI Dunk, 2 briquets'));
    assert.equal(text.split('EPA Reg. No.').length, 2);
  });
  it('says so when no pesticide was applied', () => {
    const { text } = said({ pesticides: [], photoCount: 0 });
    assert.ok(text.includes('Pesticide applied by SFDPH: None'));
    assert.ok(text.includes('Photos: None'));
  });
  it('warns about a repeat location only when there is one', () => {
    assert.ok(!said().text.includes('Repeat'));
    const { text } = said({ repeats: [{ place: 'NW corner', times: 3, days: ['2026-10-02', '2026-11-18', '2026-12-22'] }] });
    assert.ok(text.includes('Repeat Activity Location — 3 detections in the past 12 months (Last observed: Nov 18, 2026)'));
    assert.ok(text.includes('Dates found: Oct 2, 2026; Nov 18, 2026; Dec 22, 2026'));
    // An older finding sent late has no earlier date to give.
    assert.ok(!said({ dateObserved: '2026-10-02', repeats: [{ place: 'NW corner', times: 2, days: ['2026-10-02', '2026-11-18'] }] }).text.includes('Last observed'));
  });
  it('names each corner when more than one is a repeat', () => {
    const { text } = said({ repeats: [{ place: 'NW corner', times: 2, days: ['2026-11-18', '2026-12-22'] }, { place: 'NE corner', times: 3, days: ['2026-10-02', '2026-11-01', '2026-12-22'] }] });
    assert.ok(text.includes('Repeat Activity Location, northwest corner — 2 detections'));
    assert.ok(text.includes('Repeat Activity Location, northeast corner — 3 detections'));
  });
  it('marks a backdated entry only when it is one', () => {
    assert.ok(!said().text.includes('Backdated'));
    assert.ok(said({ backdated: true }).text.includes('Date observed: Dec 22, 2026 Backdated Entry'));
  });
  it('escapes what people type, and still works with no pin or corner', () => {
    const { html } = said({ location: '<b>1</b> & 2', latitude: null, longitude: null, exactSpot: '', crossStreet: '' });
    assert.ok(html.includes('&lt;b&gt;1&lt;/b&gt; &amp; 2') && !html.includes('<b>1</b>') && !html.includes('google.com/maps'));
  });
});
