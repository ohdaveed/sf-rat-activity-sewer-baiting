import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newPin, pinPayload, readActivityDraft, type DraftPin } from './activity-draft';
import type { LocationSummary } from './locations';
import { addressProblem, asksAddress, newPlace, pinHeading, placeHint, placePayload, placePins, placeForComplaint } from './pin-place';

const pin = (id: string, over: Partial<DraftPin> = {}): DraftPin => ({ ...newPin(id, { latitude: 37.79, longitude: -122.39 }, new Date('2026-12-22T18:00:00Z')), location: '100 Main St', ...over });
const known: LocationSummary = { id: 'loc1', locationId: 'L-1001', legacyId: '123951', kind: 'Property', type: 'Private property', address: '100 Main Street', crossStreet: '', zipCode: '', blockLot: '', latitude: 37.7901, longitude: -122.39 };
const choices = (...args: Parameters<typeof placePins>) => [...placePins(...args).values()].map(place => place.choice);

describe('placePins', () => {
  it('uses the location that has the address', () => {
    assert.deepEqual(choices([pin('pin-one-1')], [known]), ['id:loc1']);
  });
  it('makes one new location for pins at the same new address', () => {
    assert.deepEqual(choices([pin('pin-one-1'), pin('pin-two-2')], []), ['new:pin-one-1', 'new:pin-one-1']);
  });
  it('asks the technician when something is close by but nothing matches', () => {
    assert.deepEqual(choices([pin('pin-one-1', { location: '5 Elm St' })], [known]), ['']);
    // An older draft may still say "decide later".
    assert.deepEqual(choices([pin('pin-one-1', { location: '5 Elm St', place: 'later' })], [known]), ['']);
  });
  it('asks about a catch basin even at a known address', () => {
    assert.deepEqual(choices([pin('pin-one-1', { pests: ['Rats'], treatmentPoint: 'Catch basin' })], [known]), ['']);
    // Rats was unpicked, so the hidden answer no longer counts.
    const mosquitoes = pin('pin-one-1', { pests: ['Mosquitoes'], treatmentPoint: 'Catch basin' });
    assert.deepEqual(choices([mosquitoes], [known]), ['id:loc1']);
    assert.equal(newPlace('pin-one-1', [mosquitoes])?.kind, 'Property');
  });
  it('files it after sending when the list could not load', () => {
    assert.deepEqual(choices([pin('pin-one-1')], undefined), ['later']);
  });
  it('never makes a new location from coordinates alone', () => {
    const bare = pin('pin-one-1', { location: '' });
    assert.deepEqual(choices([bare], []), ['later']);
    assert.deepEqual(choices([{ ...bare, place: 'new:pin-one-1' }], []), ['later']);
    assert.equal(newPlace('pin-one-1', [bare]), null);
    assert.deepEqual(placePayload('later', [bare]), {});
    // With something close by the technician still chooses, and may leave it to a supervisor.
    assert.deepEqual(choices([bare], [known]), ['']);
    assert.deepEqual(choices([{ ...bare, place: 'later' }], [known]), ['later']);
    // The address arrived, so it files itself again.
    assert.deepEqual(choices([{ ...bare, place: 'later', location: '5 Elm St' }], []), ['new:pin-one-1']);
  });
  it('keeps the technician’s choice until the pin moves away from it', () => {
    const picked = pin('pin-one-1', { location: '5 Elm St', place: 'id:loc1' });
    assert.deepEqual(choices([picked], [known]), ['id:loc1']);
    assert.deepEqual(choices([{ ...picked, latitude: 37.75 }], [known]), ['new:pin-one-1']);
  });
  it('drops a shared new location when its first pin is removed', () => {
    const second = pin('pin-two-2', { place: 'new:pin-one-1' });
    assert.deepEqual(choices([pin('pin-one-1', { place: 'new:pin-one-1' }), second], []), ['new:pin-one-1', 'new:pin-one-1']);
    assert.deepEqual(choices([second], []), ['new:pin-two-2']);
  });
  it('still knows the new location after its first pin was sent', () => {
    const first = pin('pin-one-1');
    const place = placePayload('new:pin-one-1', [first]).newLocation!;
    const second = pin('pin-two-2', { place: 'new:pin-one-1' });
    assert.deepEqual(choices([second], [], '', { 'pin-one-1': place }), ['new:pin-one-1']);
    assert.equal(placePayload('new:pin-one-1', [second], { 'pin-one-1': place }).newLocation?.key, 'pin-one-1');
  });
});

describe('saving the location with a pin', () => {
  it('sends an existing location, a new one, or neither', () => {
    const one = pin('pin-one-1', { pests: ['Rats'], treatmentPoint: 'Burrow' });
    assert.equal(pinPayload(one, 'group-key', undefined, placePayload('id:loc1', [one])).locationRecordId, 'loc1');
    const made = pinPayload(one, 'group-key', undefined, placePayload('new:pin-one-1', [one]));
    assert.equal(made.newLocation?.address, '100 Main St');
    assert.equal(made.newLocation?.kind, 'Property');
    assert.equal(made.treatmentPoint, 'Burrow');
    const later = pinPayload(one, 'group-key', undefined, placePayload('later', [one]));
    assert.equal(later.locationRecordId ?? later.newLocation, undefined);
  });
  it('survives closing the tab', () => {
    const one = pin('pin-one-1', { treatmentPoint: 'Sewer manhole', place: 'new:pin-one-1' });
    const places = { 'pin-zero-0': { ...placePayload('new:pin-one-1', [one]).newLocation!, key: 'pin-zero-0' } };
    const back = readActivityDraft(JSON.stringify({ groupKey: 'group-key', pins: [one], places }));
    assert.equal(back?.pins[0]?.treatmentPoint, 'Sewer manhole');
    assert.equal(back?.pins[0]?.place, 'new:pin-one-1');
    assert.equal(back?.places?.['pin-zero-0']?.address, '100 Main St');
    assert.equal(readActivityDraft(JSON.stringify({ groupKey: 'group-key', pins: [one], places: { bad: { address: 4 } } }))?.places, undefined);
  });
  it('asks again what to treat when a kept draft says catch basin, which Pestec does not bait', () => {
    const back = readActivityDraft(JSON.stringify({ groupKey: 'group-key', pins: [pin('pin-one-1', { treatmentPoint: 'Catch basin' })] }));
    assert.equal(back?.pins[0]?.treatmentPoint, '');
    // An older draft with no pests saved still counts as rats.
    const { waterSources: _, ...older } = pin('pin-one-1', { treatmentPoint: 'Catch basin' });
    assert.deepEqual(readActivityDraft(JSON.stringify({ groupKey: 'group-key', pins: [older] }))?.pins[0]?.pests, ['Rats']);
  });
  it('makes the new location where a corrected pin is now, not where a failed send left it', () => {
    const before = pin('pin-one-1');
    const places = { 'pin-one-1': newPlace('pin-one-1', [before])! };
    const moved = { ...before, latitude: 37.8, location: '9 Pier Rd' };
    assert.equal(placePayload('new:pin-one-1', [moved], places).newLocation?.address, '9 Pier Rd');
    assert.equal(placePayload('new:pin-one-1', [], places).newLocation?.address, places['pin-one-1'].address);
  });
});

describe('the line under a pin’s location', () => {
  const hint = (one: DraftPin, locations: LocationSummary[] | undefined) => placeHint(one, placePins([one], locations).get(one.id)!, Boolean(locations));
  it('says when nothing saved is close by, so a new location is expected', () => {
    assert.equal(hint(pin('pin-one-1'), []), 'No saved location within 500 feet, so this pin makes a new one.');
  });
  it('says what happens to a pin with no address, which Review shows only when there are rats to treat', () => {
    const says = (over: Partial<DraftPin>) => hint(pin('pin-one-1', { location: '', ...over }), []);
    const start = 'This pin has no address yet. Add one to make a new location, or ';
    assert.equal(says({ pests: ['Rats'], treatmentPoint: 'Burrow' }), `${start}a supervisor files the pin in Review.`);
    assert.equal(says({ pests: ['Rats'], treatmentPoint: 'None' }), `${start}the pin is saved without a location.`);
    assert.equal(says({ pests: ['Mosquitoes'] }), `${start}the pin is saved without a location.`);
  });
  it('says when the app matched the pin itself', () => {
    assert.equal(hint(pin('pin-one-1'), [known]), 'Matched to a saved location close by. Choose another if that is wrong.');
  });
  it('asks for a choice when saved locations are close and none is a clear match', () => {
    assert.equal(hint(pin('pin-one-1', { location: '5 Elm St' }), [known]), '1 saved location is within 500 feet. Choose it if this is the same location, so it isn’t saved twice.');
    assert.equal(hint(pin('pin-one-1', { location: '5 Elm St' }), [known, { ...known, id: 'loc2' }]), '2 saved locations are within 500 feet. Choose one if this is the same location, so it isn’t saved twice.');
  });
  it('says nothing once the technician has chosen, or without the list', () => {
    assert.equal(hint(pin('pin-one-1', { location: '5 Elm St', place: 'id:loc1' }), [known]), '');
    assert.equal(hint(pin('pin-one-1', { location: '5 Elm St', place: 'new:pin-one-1' }), [known]), '');
    assert.equal(hint(pin('pin-one-1'), undefined), '');
  });
});

describe('activity logged from a complaint', () => {
  const here = { latitude: 37.79, longitude: -122.39 };
  const linked = { locationRecordId: 'rec-home', ...here };
  const saw = (over: Partial<DraftPin> = {}) => pin('pin-from-complaint', { location: '9 Sample Street', pests: ['Rats'], ...over });
  const other: LocationSummary = { ...known, id: 'rec-other', address: '500 Example Avenue' };
  const place = (item: DraftPin, list: Parameters<typeof placeForComplaint>[1], complaint: Parameters<typeof placeForComplaint>[2]) => placeForComplaint([item], list, complaint).get(item.id)!;
  it('goes to the complaint’s location without asking, even when others are close by or the list hasn’t loaded', () => {
    for (const list of [[other], [], undefined]) {
      const { choice, settled } = place(saw(), list, linked);
      assert.deepEqual([choice, settled], ['id:rec-home', true]);
    }
  });
  it('still asks about a catch basin, which is its own location', () => {
    const { choice, settled } = place(saw({ treatmentPoint: 'Catch basin' }), [other], linked);
    assert.deepEqual([choice, settled], ['', false]);
  });
  it('still asks when the complaint has no location and none nearby has its address', () => {
    const { choice, settled } = place(saw(), [other], { ...linked, locationRecordId: '' });
    assert.deepEqual([choice, settled], ['', false]);
  });
  it('makes the complaint’s address a new location when nothing is close by', () => {
    const { choice, settled } = place(saw(), [], { ...linked, locationRecordId: '' });
    assert.deepEqual([choice, settled], ['new:pin-from-complaint', true]);
  });
  it('leaves a pin somewhere else to the usual rules', () => {
    assert.equal(place(saw({ latitude: 37.75 }), [], linked).settled, false);
  });
  const water = (over: Partial<DraftPin> = {}) => saw({ pests: ['Mosquitoes'], standingWater: 'Yes', waterSources: ['Catch basin'], ...over });
  it('still asks when the mosquitoes are in a catch basin or vault, whatever else has water', () => {
    for (const waterSources of [['Catch basin'], ['PG&E vault'], ['Catch basin', 'Bucket']] as DraftPin['waterSources'][]) {
      const { choice, settled } = place(water({ waterSources }), [other], linked);
      assert.deepEqual([choice, settled], ['', false]);
    }
  });
  it('goes to the complaint’s location when the water is anywhere else, or that answer no longer counts', () => {
    for (const over of [{ waterSources: ['Bucket'] }, { waterSources: ['Other'], waterOther: 'near, Catch basin' }, { standingWater: 'No' }, { pests: ['Rats'] }] as Partial<DraftPin>[]) {
      assert.equal(place(water(over), [other], linked).choice, 'id:rec-home');
    }
  });
  it('makes a mosquito catch basin a location on the street', () => {
    const item = water();
    assert.equal(newPlace(item.id, [item])?.type, 'Street/Sidewalk');
  });

  describe('whether it is right at the complaint’s address', () => {
    it('is asked for a catch basin, a vault, a tree well burrow, and water in a basin or vault', () => {
      for (const item of [saw({ treatmentPoint: 'Catch basin' }), saw({ treatmentPoint: 'Sewer manhole' }), saw({ treatmentPoint: 'Burrow' }), water(), water({ waterSources: ['PG&E vault'] })]) {
        assert.equal(asksAddress(item, linked), true);
        assert.equal(addressProblem(item, linked), 'Say whether it is right at this address.');
      }
    });
    it('is not asked when there is nothing on the street to find', () => {
      for (const item of [saw({ treatmentPoint: 'None' }), saw({ treatmentPoint: 'Not sure' }), saw({ pests: ['Mosquitoes'], treatmentPoint: 'Catch basin' }), water({ waterSources: ['Bucket'] })]) {
        assert.equal(asksAddress(item, linked), false);
        assert.equal(addressProblem(item, linked), '');
      }
    });
    it('is settled by Yes, or by moving the pin after No', () => {
      assert.equal(addressProblem(saw({ treatmentPoint: 'Burrow', atAddress: 'Yes' }), linked), '');
      const no = saw({ treatmentPoint: 'Burrow', atAddress: 'No' });
      assert.match(addressProblem(no, linked), /^Move the pin/);
      assert.equal(addressProblem({ ...no, latitude: 37.7901 }, linked), '');
      assert.equal(asksAddress({ ...no, latitude: 37.7901 }, linked), true);
    });
    it('does not assume the complaint’s location once the pin was moved off its address', () => {
      const home: LocationSummary = { ...known, id: 'rec-home', address: '9 Sample Street' };
      const moved = saw({ treatmentPoint: 'Burrow', atAddress: 'No', location: '25 Sample Street', latitude: 37.7905 });
      assert.equal(place(moved, [home], linked).choice, '');
      assert.equal(place({ ...moved, location: '9 Sample Street' }, [home], linked).choice, 'id:rec-home');
    });
    it('still needs the pin moved after No, even when what to treat changes', () => {
      assert.match(addressProblem(saw({ treatmentPoint: 'None', atAddress: 'No' }), linked), /^Move the pin/);
    });
    it('is never asked on the Log tab, or for a complaint with no pin', () => {
      const item = saw({ treatmentPoint: 'Burrow' });
      for (const complaint of [undefined, { locationRecordId: '', latitude: null, longitude: null }]) {
        assert.equal(asksAddress(item, complaint), false);
        assert.equal(addressProblem(item, complaint), '');
      }
    });
    it('keeps the answer when the tab closes, and starts empty on an older draft', () => {
      const { atAddress: _none, ...older } = saw();
      const read = (item: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-key-1', pins: [item] }))!.pins[0]!.atAddress;
      assert.deepEqual([read(saw({ atAddress: 'No' })), read(saw({ atAddress: 'Yes' })), read(older), read({ ...older, atAddress: 'x' })], ['No', 'Yes', '', '']);
    });
  });
});

describe('pinHeading', () => {
  const complaint = { address: '100 Main St', latitude: 37.79, longitude: -122.39 };
  it('does not repeat the address the page already shows for the complaint', () => {
    assert.equal(pinHeading(pin('pin-one-1'), complaint), 'At this location');
  });
  it('names the pin once it is moved or given another address', () => {
    assert.equal(pinHeading(pin('pin-one-1', { latitude: 37.8, location: '5 Elm St' }), complaint), '5 Elm St');
    assert.equal(pinHeading(pin('pin-one-1', { location: 'Back yard, 100 Main St' }), complaint), 'Back yard, 100 Main St');
  });
  it('names the pin with no complaint, or one that has no pin of its own', () => {
    assert.equal(pinHeading(pin('pin-one-1'), undefined), '100 Main St');
    assert.equal(pinHeading(pin('pin-one-1'), { ...complaint, latitude: null, longitude: null }), '100 Main St');
  });
});
