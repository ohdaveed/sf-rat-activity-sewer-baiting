import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newPin, pinPayload, pinProblem, pinTitle, readActivityDraft } from './activity-draft';

const now = new Date('2026-12-22T18:00:00.000Z');
const pin = () => newPin('pin-00001', { latitude: 37.76, longitude: -122.42 }, now);

describe('logging a pin', () => {
  it('needs nothing but the pin', () => {
    assert.equal(pinProblem(pin()), '');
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
