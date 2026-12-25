import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LocationSummary } from './locations';
import { placeAfterMove, placeMoved } from './moved-place';

const FOOT = 1 / 364_000;
const at = (feet: number, location: string) => ({ location, latitude: 37.76 + feet * FOOT, longitude: -122.42 });
const place = (id: string, feet: number, address: string, kind: LocationSummary['kind'] = 'Property'): LocationSummary =>
  ({ id, locationId: `L-${id}`, legacyId: '', kind, address, crossStreet: '', zipCode: '', blockLot: '', latitude: 37.76 + feet * FOOT, longitude: -122.42 });
const main = place('main', 0, '100 Main St');
const elm = place('elm', 300, '5 Elm St');
const spot = place('spot', 0, '100 Main St', 'Street spot');
const after = (from: ReturnType<typeof at>, to: ReturnType<typeof at>, current: LocationSummary | null, others: LocationSummary[] = [], treatmentPoint = '') =>
  placeAfterMove(from, { ...to, treatmentPoint }, current, [...(current ? [current] : []), ...others]);

describe('placeMoved', () => {
  it('is another address, or a pin more than 100 feet away', () => {
    assert.equal(placeMoved(at(0, '100 Main St'), at(50, '100 MAIN STREET')), false);
    assert.equal(placeMoved(at(0, '100 Main St'), at(150, '100 Main St')), true);
    assert.equal(placeMoved(at(0, '100 Main St'), at(0, '102 Main St')), true);
  });
});

describe('placeAfterMove', () => {
  it('keeps the location when the pin is only nudged', () => {
    assert.deepEqual(after(at(0, '100 Main St'), at(90, '100 Main St'), main), { id: 'main' });
    assert.deepEqual(after(at(0, '100 Main St'), at(90, '100 Main St'), spot), { id: 'spot' });
  });
  it('goes to the nearby property with the new address', () => {
    assert.deepEqual(after(at(0, '100 Main St'), at(300, '5 Elm Street'), main, [elm]), { id: 'elm' });
    assert.deepEqual(after(at(0, '100 Main St'), at(0, '5 Elm St'), main, [elm]), { id: 'elm' });
  });
  it('gets a new location when nothing is close by', () => {
    assert.equal(after(at(0, '100 Main St'), at(5000, '9 Pier Rd'), main), 'new');
  });
  it('is left to a person when it is not clear', () => {
    // Another address on the same block that the app doesn't have.
    assert.equal(after(at(0, '100 Main St'), at(200, '200 Main St'), main), null);
    // The old address with a pin far away: one of them is wrong.
    assert.equal(after(at(0, '100 Main St'), at(5000, '100 Main St'), main), null);
    assert.equal(after(at(0, '100 Main St'), at(300, '5 Elm St'), spot, [elm], 'Catch basin'), null);
  });
  it('leaves a location without a pin alone unless the address changed', () => {
    const noPin = { ...main, latitude: null, longitude: null };
    assert.deepEqual(after(at(0, '100 Main St'), at(5000, '100 Main St'), noPin), { id: 'main' });
  });
});
