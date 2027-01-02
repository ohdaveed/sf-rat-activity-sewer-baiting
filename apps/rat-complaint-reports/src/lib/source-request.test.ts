import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MapActivityAreaItem, MapPestecLocationItem } from './activity-map.types';
import type { LocationSummary } from './locations';
import { supportByActivity, type SupportLink } from './source-request';

const center = { latitude: 37.79, longitude: -122.39 };
// 0.0005 degrees of latitude is about 182 feet.
const area = (id: string, over: Partial<MapActivityAreaItem> = {}) => ({
  id, kind: 'areas', dateDay: '2026-12-20', ...center, state: 'unsent', noActivityObserved: false, otherPestsOnly: false, treatmentPoint: '', ...over,
}) as MapActivityAreaItem;
const place = (id: string, over: Partial<LocationSummary> = {}): LocationSummary => ({
  id, locationId: id, legacyId: '', kind: 'Property', type: 'Private property', address: '100 Main St', crossStreet: '', zipCode: '94105', blockLot: '', ...center, ...over,
});
const bait = (dateDay: string, over: Partial<MapPestecLocationItem> = {}) => ({
  id: dateDay, kind: 'pestec', dateDay, treated: 'Baited', ...center, ...over,
}) as MapPestecLocationItem;

describe('supportByActivity', () => {
  const link = (id: string, over: Partial<SupportLink> = {}): SupportLink => ({
    id, requestNumber: `SBR-${id}`, supportingIds: ['a'], coveredIds: ['a'], sent: true, pestecStatus: 'Awaiting Pestec', baited: false, ...over,
  });
  const cover = (...links: SupportLink[]) => supportByActivity(links).get('a')?.coveredBy?.id ?? null;
  it('lists every request an activity supports', () => {
    const found = supportByActivity([link('1', { supportingIds: ['a', 'b'], coveredIds: [] }), link('2', { coveredIds: [] })]);
    assert.deepEqual(found.get('a'), { supports: [{ id: '1', requestNumber: 'SBR-1' }, { id: '2', requestNumber: 'SBR-2' }], coveredBy: null });
    assert.equal(found.get('b')?.supports.length, 1);
  });
  it('covers activity while Pestec has the request or has treated it', () => {
    for (const pestecStatus of ['Awaiting Pestec', 'Responded', 'Treated']) assert.equal(cover(link('1', { pestecStatus })), '1');
    assert.equal(cover(link('1', { pestecStatus: 'Closed', baited: true })), '1');
  });
  it('puts activity back when nothing was treated', () => {
    assert.equal(cover(link('1', { pestecStatus: 'Could not treat' })), null);
    assert.equal(cover(link('1', { pestecStatus: 'Closed' })), null);
    assert.equal(cover(link('1', { sent: false })), null);
  });
  it('keeps it covered when another request treated it', () => {
    assert.equal(cover(link('1', { pestecStatus: 'Could not treat' }), link('2', { pestecStatus: 'Treated' })), '2');
  });
});
