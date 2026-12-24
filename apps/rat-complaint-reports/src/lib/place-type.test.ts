import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isCityOwnerProperty, locationTypeForTypes } from './place-type';

describe('the location type for a Google Maps place', () => {
  it('does not take a street name for a school, from the map or from search', () => {
    // Search gives a street address its street as the name.
    assert.equal(locationTypeForTypes(['street_address'], '123 College Ave'), 'Residential');
    assert.equal(locationTypeForTypes(['premise'], '100 University St'), 'Residential');
    assert.equal(locationTypeForTypes(['subpremise'], '55 School Alley'), 'Residential');
    assert.equal(locationTypeForTypes(['route'], 'Academy St'), 'Street / Sidewalk');
    assert.equal(locationTypeForTypes(['street_address'], '10 Lake Merced Park'), 'Residential');
  });

  it('still reads the name of a place with its own listing', () => {
    assert.equal(locationTypeForTypes(['point_of_interest', 'establishment'], 'City College of San Francisco'), 'City Owned Property');
    assert.equal(locationTypeForTypes(['establishment'], 'Crocker Amazon Soccer Fields'), 'City Owned Property');
    assert.equal(locationTypeForTypes(['tourist_attraction', 'point_of_interest', 'establishment'], 'Dolores Park'), 'Park');
    assert.equal(locationTypeForTypes(['restaurant', 'food', 'point_of_interest', 'establishment'], 'Taqueria'), 'Business');
  });

  it('goes by the kind of place whatever it is called', () => {
    assert.equal(locationTypeForTypes(['school'], ''), 'City Owned Property');
    assert.equal(locationTypeForTypes(['park'], ''), 'Park');
    assert.equal(locationTypeForTypes(['intersection'], ''), 'Street / Sidewalk');
    assert.equal(locationTypeForTypes([], ''), 'Residential');
    assert.equal(isCityOwnerProperty(['athletic_field'], ''), true);
  });
});
