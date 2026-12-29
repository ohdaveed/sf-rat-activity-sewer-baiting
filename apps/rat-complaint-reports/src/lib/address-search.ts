import { SF_BOX } from './map-start';

export type AddressSpot = { lat: number; lng: number };

/** The list offers only street addresses, buildings and corners in San Francisco and just past its edges: no businesses, neighborhoods or cities. */
export const SF_ADDRESSES_ONLY: google.maps.places.AutocompleteOptions = {
  types: ['street_address', 'premise', 'subpremise', 'intersection'],
  bounds: SF_BOX,
  strictBounds: true,
};

/**
 * Puts Google's list of addresses under a search box. `onPick` gets the chosen spot, or null when someone presses
 * Enter without choosing from the list. What is typed goes to Google's search and nowhere else.
 */
export function attachAddressSearch(
  places: Pick<google.maps.PlacesLibrary, 'Autocomplete'>,
  input: HTMLInputElement,
  onPick: (spot: AddressSpot | null) => void,
  options: google.maps.places.AutocompleteOptions = {},
) {
  const autocomplete = new places.Autocomplete(input, { fields: ['geometry'], componentRestrictions: { country: 'us' }, ...options });
  autocomplete.addListener('place_changed', () => {
    const point = autocomplete.getPlace().geometry?.location;
    onPick(point ? { lat: point.lat(), lng: point.lng() } : null);
  });
}
