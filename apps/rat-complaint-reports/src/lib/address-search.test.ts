import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SF_ADDRESSES_ONLY, attachAddressSearch, type AddressSpot } from './address-search';

/** Stands in for Google's list. `choose` is someone picking a row, or pressing Enter with nothing picked. */
function fakePlaces() {
  const state = { options: {} as google.maps.places.AutocompleteOptions, choose: (_place: unknown) => {} };
  class Autocomplete {
    private place: unknown = {};
    constructor(_input: HTMLInputElement, options: google.maps.places.AutocompleteOptions) { state.options = options; }
    addListener(_event: string, run: () => void) { state.choose = place => { this.place = place; run(); }; }
    getPlace() { return this.place; }
  }
  return { state, places: { Autocomplete } as unknown as Pick<google.maps.PlacesLibrary, 'Autocomplete'> };
}

describe('attachAddressSearch', () => {
  it('gives the spot of the address that was picked', () => {
    const { state, places } = fakePlaces();
    const picked: Array<AddressSpot | null> = [];
    attachAddressSearch(places, {} as HTMLInputElement, spot => picked.push(spot));
    state.choose({ geometry: { location: { lat: () => 37.77405, lng: () => -122.44115 } } });
    assert.deepEqual(picked, [{ lat: 37.77405, lng: -122.44115 }]);
  });

  it('gives null when Enter is pressed without picking from the list', () => {
    const { state, places } = fakePlaces();
    const picked: Array<AddressSpot | null> = [];
    attachAddressSearch(places, {} as HTMLInputElement, spot => picked.push(spot));
    state.choose({ name: '333 bak' });
    assert.deepEqual(picked, [null]);
  });

  it('asks Google only for the spot, and only for addresses in the city when told to', () => {
    const { state, places } = fakePlaces();
    attachAddressSearch(places, {} as HTMLInputElement, () => {}, SF_ADDRESSES_ONLY);
    assert.deepEqual(state.options.fields, ['geometry']);
    assert.equal(state.options.strictBounds, true);
    // Google refuses more than five types.
    assert.ok((state.options.types?.length ?? 0) <= 5);
    assert.ok(!state.options.types?.includes('neighborhood'));
  });
});
