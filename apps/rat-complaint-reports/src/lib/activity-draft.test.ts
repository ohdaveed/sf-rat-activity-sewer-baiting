import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newPin, pinPayload, pinProblem, pinTitle, readActivityDraft } from './activity-draft';

const now = new Date('2026-12-22T18:00:00.000Z');
const pin = () => newPin('pin-00001', { latitude: 37.76, longitude: -122.42 }, now);

describe('logging a pin', () => {
  const basin = () => ({ ...pin(), pests: ['Rats' as const], treatmentPoint: 'Catch basin' as const, signs: ['Droppings' as const], signLevels: { Droppings: 'High' as const }, side: 'NW corner' as const, photoSkipped: true });
  const water = () => ({ ...pin(), pests: ['Mosquitoes' as const], waterSources: ['Bucket' as const], lifeStages: ['Larvae' as const], mosquitoLevel: 'High' as const, pesticideApplied: 'No' as const });
  it('starts with what the technician saw', () => {
    assert.equal(pinProblem(pin()), 'Choose what you saw.');
  });
  it('asks for what Pestec needs only when there is something to treat', () => {
    assert.equal(pinProblem(basin()), '');
    assert.equal(pinProblem({ ...basin(), signs: [], signLevels: {} }), 'Add at least one sign of rats.');
    assert.equal(pinProblem({ ...basin(), signLevels: {} }), 'Choose an amount for Droppings.');
    assert.equal(pinProblem({ ...basin(), treatmentPoint: '' }), 'Choose what Pestec should treat here, or "Not sure".');
    assert.equal(pinProblem({ ...basin(), side: '' }), 'Choose a corner or side of the street, or describe the spot.');
    assert.equal(pinProblem({ ...basin(), side: '', exactSpot: 'Mid-street' }), '');
    assert.equal(pinProblem({ ...basin(), photoSkipped: false }), 'Add a photo, or tick "Couldn’t take a photo".');
    assert.equal(pinProblem({ ...basin(), photoSkipped: false, photos: [{ url: 'https://x.test/a.jpg', filename: 'a.jpg' }] }), '');
    assert.equal(pinProblem({ ...basin(), photoSkipped: false }, 1), '');
    for (const treatmentPoint of ['None', 'Not sure'] as const) assert.equal(pinProblem({ ...basin(), treatmentPoint, side: '', photoSkipped: false }), '');
  });
  it('asks about water, life stage, level and pesticide for mosquitoes', () => {
    assert.equal(pinProblem(water()), '');
    assert.equal(pinProblem({ ...water(), waterSources: [] }), 'Say where the standing water is.');
    assert.equal(pinProblem({ ...water(), waterSources: ['Other'] }), 'Describe where the water is.');
    assert.equal(pinProblem({ ...water(), lifeStages: [] }), 'Choose the mosquito life stage.');
    assert.equal(pinProblem({ ...water(), mosquitoLevel: '' }), 'Choose how many mosquitoes there are.');
    assert.equal(pinProblem({ ...water(), pesticideApplied: '' }), 'Say whether you applied pesticide.');
    const applied = { ...water(), pesticideApplied: 'Yes' as const };
    assert.equal(pinProblem(applied), 'Enter the pesticide product.');
    for (const pesticideAmount of ['', '0', 'two', '-1']) assert.equal(pinProblem({ ...applied, pesticideProduct: 'XR', pesticideAmount, pesticideUnit: 'oz' }), 'Enter how much pesticide you applied, such as 1.5.');
    assert.equal(pinProblem({ ...applied, pesticideProduct: 'XR', pesticideAmount: '1.5' }), 'Choose the pesticide unit.');
    assert.equal(pinProblem({ ...applied, pesticideProduct: 'XR', pesticideAmount: '1.5', pesticideUnit: 'oz' }), '');
  });
  it('asks where cockroaches are and what another pest was', () => {
    assert.equal(pinProblem({ ...pin(), pests: ['Cockroaches'] }), 'Say where the cockroaches are.');
    assert.equal(pinProblem({ ...pin(), pests: ['Cockroaches'], roachPlaces: ['Other'] }), 'Describe where the cockroaches are.');
    assert.equal(pinProblem({ ...pin(), pests: ['Cockroaches'], roachPlaces: ['Catch basin'] }), '');
    assert.equal(pinProblem({ ...pin(), pests: ['Other pest'] }), 'Say what the other pest was.');
    assert.equal(pinProblem({ ...pin(), pests: ['Other pest'], otherPest: 'Mice' }), '');
  });
  it('sends nothing hidden: answers for an unpicked pest stay on the phone', () => {
    const sent = pinPayload({ ...basin(), ...water(), roachPlaces: ['Catch basin'], otherPest: 'Mice' }, 'group-0001');
    assert.deepEqual([sent.signsObserved, sent.signLevels, sent.activityLevel, sent.exactSpot, sent.photoSkipped], [[], undefined, null, undefined, undefined]);
    // Nothing for Pestec, so it never waits in Review.
    assert.equal(sent.treatmentPoint, 'None');
    assert.deepEqual([sent.standingWaterSource, sent.mosquitoLifeStage, sent.mosquitoLevel, sent.pesticideProduct], ['Bucket', ['Larvae'], 'High', undefined]);
    assert.deepEqual([sent.cockroachLocation, sent.otherPest], [undefined, undefined]);
    const rats = pinPayload({ ...basin(), lifeStages: ['Larvae'], mosquitoLevel: 'High', pesticideProduct: 'XR' }, 'group-0001');
    assert.deepEqual([rats.exactSpot, rats.treatmentPoint, rats.mosquitoLifeStage, rats.mosquitoLevel, rats.pesticideProduct], ['NW corner', 'Catch basin', undefined, undefined, undefined]);
  });
  it('sends pesticide only when some was applied', () => {
    const answers = { ...water(), pesticideProduct: 'XR', pesticideAmount: '1.5', pesticideUnit: 'oz' as const };
    const applied = pinPayload({ ...answers, pesticideApplied: 'Yes' }, 'group-0001');
    assert.deepEqual([applied.pesticideProduct, applied.pesticideAmount, applied.pesticideUnit], ['XR', 1.5, 'oz']);
    const not = pinPayload(answers, 'group-0001');
    assert.deepEqual([not.pesticideProduct, not.pesticideAmount, not.pesticideUnit], [undefined, undefined, undefined]);
  });
  it('keeps the catch basin flags older screens show', () => {
    const sent = pinPayload({ ...water(), pests: ['Mosquitoes', 'Cockroaches'], waterSources: ['Catch basin'], roachPlaces: ['Catch basin'] }, 'group-0001');
    assert.deepEqual([sent.mosquitoLarvaeInCatchBasin, sent.cockroachesInCatchBasin], [true, true]);
    assert.equal(pinPayload(water(), 'group-0001').mosquitoLarvaeInCatchBasin, false);
  });
  it('sends the exact spot only for a place to treat, and "Not sure" as nothing chosen', () => {
    const sent = pinPayload({ ...basin(), treatmentPoint: 'Not sure', side: '', exactSpot: ' NW corner ' }, 'group-0001');
    assert.deepEqual([sent.treatmentPoint, sent.exactSpot, sent.photoSkipped], [undefined, undefined, undefined]);
    assert.equal(pinPayload({ ...basin(), exactSpot: ' by the bus stop ' }, 'group-0001').exactSpot, 'NW corner, by the bus stop');
    // A photo was added after the box was ticked.
    assert.equal(pinPayload({ ...basin(), photos: [{ url: 'https://x.test/a.jpg', filename: 'a.jpg' }] }, 'group-0001').photoSkipped, undefined);
  });
  it('restores the new answers, and opens a draft saved before they existed', () => {
    const saved = (over: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...pin(), ...over }] }))!.pins[0]!;
    const kept = saved({ treatmentPoint: 'Not sure', exactSpot: 'NW corner', photoSkipped: true });
    assert.deepEqual([kept.treatmentPoint, kept.exactSpot, kept.photoSkipped], ['Not sure', 'NW corner', true]);
    const { groupKey: _, pins: [plain] } = { groupKey: '', pins: [pin()] };
    const old = saved(Object.fromEntries(Object.keys(plain!).filter(key => !['id', 'loggedAt', 'latitude', 'longitude'].includes(key)).map(key => [key, undefined])));
    assert.deepEqual(old, pin());
    const answers = { ...water(), side: 'North side' as const, waterOther: 'x', pesticideProduct: 'XR', pesticideAmount: '2', pesticideUnit: 'g' as const, roachPlaces: ['Other' as const], roachOther: 'y', otherPest: 'Mice' };
    assert.deepEqual(saved(answers), answers);
  });
  it('carries over a pin started on the old form', () => {
    const saved = (over: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...pin(), waterSources: undefined, ...over }] }))!.pins[0]!;
    assert.deepEqual(saved({ signs: ['Burrows'] }).pests, ['Rats']);
    assert.deepEqual(saved({ treatmentPoint: 'Burrow' }).pests, ['Rats']);
    const mice = saved({ pests: ['Mice'] });
    assert.deepEqual([mice.pests, mice.otherPest], [['Other pest'], 'Mice']);
    const flags = saved({ cockroachesInCatchBasin: true, mosquitoLarvaeInCatchBasin: true });
    assert.deepEqual([flags.pests, flags.roachPlaces, flags.waterSources, flags.lifeStages], [['Mosquitoes', 'Cockroaches'], ['Catch basin'], ['Catch basin'], ['Larvae']]);
  });
  it('builds a payload from nothing but the pin', () => {
    const payload = pinPayload(pin(), 'group-0001');
    assert.equal(payload.location, 'GPS 37.76000, -122.42000');
    assert.equal(payload.groupKey, 'group-0001');
    assert.equal(payload.complaintId, undefined);
    assert.equal(payload.activityLevel, null);
    assert.equal(payload.signLevels, undefined);
  });
  it('sends the highest level', () => {
    const payload = pinPayload({ ...basin(), location: '12 Main St', signs: ['Burrows', 'Droppings'], signLevels: { Burrows: 'Low', Droppings: 'High' } }, 'group-0001', 'c1');
    assert.equal(payload.activityLevel, 'High');
    assert.equal(payload.complaintId, 'c1');
  });
});

describe('readActivityDraft', () => {
  it('restores a session exactly', () => {
    const draft = { groupKey: 'group-0001', pins: [{ ...pin(), pests: ['Rats' as const], signs: ['Burrows' as const], signLevels: { Burrows: 'High' as const }, details: 'By the gate' }] };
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
