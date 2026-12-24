// What kind of place a Google Maps result is, for the Location type on a complaint or a pin.

export type LocationType = 'Residential' | 'Business' | 'Park' | 'City Owned Property' | 'Street / Sidewalk' | 'Other';

export const BUSINESS_TYPES = ['establishment', 'point_of_interest', 'store', 'restaurant', 'food', 'shopping_mall', 'department_store', 'bank', 'hospital', 'school', 'university', 'lodging', 'museum'];

/**
 * A street address ("123 College Ave") is not a place name, so a name only counts for a place with its own listing.
 * Google gives a street address its street as the name, whether it was tapped on the map or picked from search.
 */
export const isNamedPlace = (types: readonly string[] = []) => types.some(type => type === 'establishment' || type === 'point_of_interest');

export function isCityOwnerProperty(types: readonly string[] = [], placeName = '') {
  const cityOwnerTypes = ['athletic_field', 'sports_complex', 'recreational_area', 'school', 'university', 'primary_school', 'secondary_school', 'preschool'];
  const recreationFieldName = /\b(?:playing\s+fields?|playfields?|recreation(?:al)?\s+fields?|athletic\s+fields?|sports?\s+fields?|(?:soccer|baseball|softball|football|cricket|lacrosse|rugby)\s+fields?)\b/i;
  const schoolName = /\b(?:school|academy|university|college)\b/i;
  return types.some(type => cityOwnerTypes.includes(type)) || recreationFieldName.test(placeName) || schoolName.test(placeName);
}

export function locationTypeForTypes(types: readonly string[] = [], placeName = ''): LocationType {
  const name = isNamedPlace(types) ? placeName : '';
  if (isCityOwnerProperty(types, name)) return 'City Owned Property';
  if (types.includes('park') || types.includes('campground') || /\bpark$/i.test(name.trim())) return 'Park';
  if (types.some(type => BUSINESS_TYPES.includes(type))) return 'Business';
  if (types.includes('route') || types.includes('intersection')) return 'Street / Sidewalk';
  return 'Residential';
}
