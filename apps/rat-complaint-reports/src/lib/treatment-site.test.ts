/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { activitySiteCandidate, contractorSiteCandidate, chooseSite, possibleSiteDuplicate, siteDistance } from './treatment-site';

const pin = { location: '100 Main St', latitude: 37.77, longitude: -122.42, treatmentPoint: 'Catch basin', exactSpot: 'NW corner' };
describe('treatment site identity', () => {
  it('matches the same explicitly labelled point across staff and Pestec', () => {
    const staff = activitySiteCandidate(pin)!;
    const pestec = contractorSiteCandidate({ location: '100 MAIN ST, NW corner', structureType: 'Catch basin', latitude: pin.latitude, longitude: pin.longitude })!;
    expect(staff.siteReference).toBe(pestec.siteReference);
    expect(chooseSite(pestec, [{ ...staff, id: 's1', identityStatus: 'Verified' }])).toEqual({ id: 's1', review: false });
  });
  it('never attaches an ambiguous activity, missing point, or ignored test', () => {
    expect(activitySiteCandidate({ ...pin, exactSpot: 'NW corner, NE corner' })).toBeUndefined();
    expect(activitySiteCandidate({ ...pin, standingWaterSource: 'PG&E vault' })).toBeUndefined();
    expect(activitySiteCandidate({ ...pin, noActivityObserved: true })).toBeUndefined();
    expect(activitySiteCandidate({ ...pin, exactSpot: '' })).toBeUndefined();
    expect(activitySiteCandidate({ ...pin, location: 'TEST ignore' })).toBeUndefined();
    expect(activitySiteCandidate({ ...pin, gpsAccuracyM: 35 })).toBeUndefined();
    expect(contractorSiteCandidate({ location: pin.location, structureType: 'Catch basin', latitude: pin.latitude, longitude: pin.longitude })).toBeUndefined();
  });
  it('flags close nonidentical locations rather than automatically merging', () => {
    const staff = activitySiteCandidate(pin)!;
    const nearby = activitySiteCandidate({ ...pin, exactSpot: 'NE corner', latitude: 37.77001 })!;
    expect(siteDistance(staff, nearby)).toBeLessThan(20);
    expect(possibleSiteDuplicate(staff, { ...nearby, id: 's2' })).toBe(true);
    expect(chooseSite(staff, [{ ...nearby, id: 's2' }])).toEqual({ review: true });
  });
  it('accepts a stable explicit ID but not a distant collision or a retired identity', () => {
    const first = contractorSiteCandidate({ location: pin.location, structureType: 'Catch basin', structureId: 'CB-100', latitude: pin.latitude, longitude: pin.longitude })!;
    const second = contractorSiteCandidate({ location: 'different label', structureType: 'Catch basin', structureId: 'cb-100', latitude: pin.latitude, longitude: pin.longitude })!;
    expect(first.siteReference).toBe(second.siteReference);
    expect(chooseSite(second, [{ ...first, id: 's1', identityStatus: 'Retired' }])).toEqual({ review: true });
    expect(chooseSite(second, [{ ...first, latitude: 37.8, id: 's1' }])).toEqual({ review: true });
  });
});
