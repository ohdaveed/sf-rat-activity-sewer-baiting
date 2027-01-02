/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { staffProductLink, type ProductCatalogRow } from './pesticide-catalog';
const staff: ProductCatalogRow = { id: 'staff', productName: 'Larvicide A', recordedRegistrationNumber: '123-45', recordedUnit: 'fl oz', productCategory: 'Larvicide', catalogStatus: 'Needs verification' };
const bait: ProductCatalogRow = { id: 'bait', productName: 'Bait A', recordedRegistrationNumber: '456-78', recordedUnit: 'Blocks', productCategory: 'Rodenticide', catalogStatus: 'Verified' };
describe('pesticide catalog identity', () => {
  it('requires one exact staff match, without promoting verification', () => {
    expect(staffProductLink([staff], 'Larvicide A', '123-45', 'fl oz')).toBe('staff');
    expect(staffProductLink([staff], 'Larvicide A', '', 'fl oz')).toBeUndefined();
    expect(staffProductLink([staff], 'Larvicide A', '123-45', 'oz')).toBeUndefined();
    expect(staffProductLink([staff, {...staff, id: 'duplicate'}], 'Larvicide A', '123-45', 'fl oz')).toBeUndefined();
    expect(staffProductLink([{...staff, catalogStatus:'Inactive'}], 'Larvicide A', '123-45', 'fl oz')).toBeUndefined();
  });
});
