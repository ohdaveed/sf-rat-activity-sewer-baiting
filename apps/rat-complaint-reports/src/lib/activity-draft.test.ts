import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newPin, pinPayload, pinProblem, pinTitle, readActivityDraft } from './activity-draft';

const now = new Date('2026-12-22T18:00:00.000Z');
const pin = () => newPin('pin-00001', { latitude: 37.76, longitude: -122.42 }, now);

describe('logging a pin', () => {
  it('asks for what Pestec needs only when there is something to treat', () => {
    const basin = { ...pin(), treatmentPoint: 'Catch basin' as const, signs: ['Droppings' as const], signLevels: { Droppings: 'High' as const }, exactSpot: 'NW corner', photoSkipped: true };
    assert.equal(pinProblem(pin()), 'Choose what Pestec should treat here, or "Not sure".');
    assert.equal(pinProblem({ ...pin(), treatmentPoint: 'None' }), '');
    assert.equal(pinProblem({ ...pin(), treatmentPoint: 'Not sure' }), '');
    assert.equal(pinProblem(basin), '');
    assert.equal(pinProblem({ ...basin, signs: [], signLevels: {} }), 'Add at least one sign or pest.');
    assert.equal(pinProblem({ ...basin, signs: [], signLevels: {}, pests: ['Rats'] }), '');
    assert.equal(pinProblem({ ...basin, exactSpot: ' ' }), 'Say where exactly, such as "NW corner".');
    assert.equal(pinProblem({ ...basin, photoSkipped: false }), 'Add a photo, or tick "Couldn’t take a photo".');
    assert.equal(pinProblem({ ...basin, photoSkipped: false, photos: [{ url: 'https://x.test/a.jpg', filename: 'a.jpg' }] }), '');
    assert.equal(pinProblem({ ...basin, photoSkipped: false }, 1), '');
  });
  it('sends the exact spot, and "Not sure" as nothing chosen', () => {
    const sent = pinPayload({ ...pin(), treatmentPoint: 'Not sure', exactSpot: ' NW corner ', photoSkipped: true }, 'group-0001');
    assert.deepEqual([sent.treatmentPoint, sent.exactSpot, sent.photoSkipped], [undefined, 'NW corner', true]);
    // A photo was added after the box was ticked.
    assert.equal(pinPayload({ ...pin(), photoSkipped: true, photos: [{ url: 'https://x.test/a.jpg', filename: 'a.jpg' }] }, 'group-0001').photoSkipped, undefined);
  });
  it('restores the new answers, and opens a draft saved before they existed', () => {
    const saved = (over: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...pin(), ...over }] }))!.pins[0]!;
    const kept = saved({ treatmentPoint: 'Not sure', exactSpot: 'NW corner', photoSkipped: true });
    assert.deepEqual([kept.treatmentPoint, kept.exactSpot, kept.photoSkipped], ['Not sure', 'NW corner', true]);
    const old = saved({ exactSpot: undefined, photoSkipped: undefined });
    assert.deepEqual([old.exactSpot, old.photoSkipped], ['', false]);
  });
  it('builds a payload from nothing but the pin', () => {
    const payload = pinPayload(pin(), 'group-0001');
    assert.equal(payload.location, 'GPS 37.76000, -122.42000');
    assert.equal(payload.groupKey, 'group-0001');
    assert.equal(payload.complaintId, undefined);
    assert.equal(payload.activityLevel, null);
    assert.equal(payload.signLevels, undefined);
  });
  it('asks for a level once a sign is picked, and sends the highest', () => {
    assert.match(pinProblem({ ...pin(), signs: ['Burrows'] }), /Burrows/);
    const payload = pinPayload({ ...pin(), location: '12 Main St', signs: ['Burrows', 'Droppings'], signLevels: { Burrows: 'Low', Droppings: 'High' }, treeWells: '2' }, 'group-0001', 'c1');
    assert.equal(payload.activityLevel, 'High');
    assert.equal(payload.treeWellsWithActivity, 2);
    assert.equal(payload.catchBasinsWithActivity, null);
    assert.equal(payload.complaintId, 'c1');
  });
  it('refuses counts that are not whole numbers', () => {
    assert.match(pinProblem({ ...pin(), treeWells: '1.5' }), /whole/);
  });
});

describe('readActivityDraft', () => {
  it('restores a session exactly', () => {
    const draft = { groupKey: 'group-0001', pins: [{ ...pin(), signs: ['Burrows' as const], signLevels: { Burrows: 'High' as const }, details: 'By the gate' }] };
    assert.deepEqual(readActivityDraft(JSON.stringify(draft)), draft);
  });
  it('drops broken pins and ignores broken drafts', () => {
    const good = pin();
    const restored = readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [good, { ...good, latitude: 'x' }, null, { ...good, photos: [{ url: 'javascript:alert(1)', filename: 'a' }] }] }));
    assert.equal(restored?.pins.length, 2);
    assert.deepEqual(restored?.pins[1]?.photos, []);
    assert.equal(readActivityDraft('{nope'), null);
    assert.equal(readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [] })), null);
    assert.equal(pinTitle(good), 'GPS 37.76000, -122.42000');
  });
});
