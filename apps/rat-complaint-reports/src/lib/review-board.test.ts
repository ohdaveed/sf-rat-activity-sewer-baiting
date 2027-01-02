import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LocationSummary } from './locations';
import { isDemoText } from './review-board';

describe('isDemoText', () => {
  it('finds records made for the demo', () => {
    for (const text of ['DEMO 27 - Ocean Ave and Capitol Ave', 'TEST 1 catch basin, please ignore', 'TEST DEMO 3 - Mission St', 'DEMO-SBR-2026-00012', ' demo 4']) {
      assert.equal(isDemoText(text), true, text);
    }
    assert.equal(isDemoText('', null, 'DEMO-SBR-2026-00001'), true);
  });
  it('leaves real records alone', () => {
    for (const text of ['49 Sanchez Street', 'SBR-2026-00016', 'Testa Alley', 'Demonstration Garden, 100 Main St', '100 Test Track Rd', '']) {
      assert.equal(isDemoText(text), false, text);
    }
    assert.equal(isDemoText(null, undefined), false);
  });
});

const place = (id: string, over: Partial<LocationSummary> = {}): LocationSummary => ({
  id, locationId: id.toUpperCase(), legacyId: '', kind: 'Property', type: 'Private property', address: '100 Main St', crossStreet: '', zipCode: '94105', blockLot: '', latitude: 37.79, longitude: -122.39, ...over,
});
// About 36 feet of latitude.
const STEP = 0.0001;
