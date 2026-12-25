import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { movedOutsideSf } from './sf-bounds';

const inSf = { latitude: 37.77, longitude: -122.42 };
const oakland = { latitude: 37.8044, longitude: -122.2712 };

describe('a pin moved outside San Francisco', () => {
  it('is caught when the pin is new or moved', () => {
    assert.equal(movedOutsideSf(inSf, oakland), true);
    assert.equal(movedOutsideSf({ latitude: null, longitude: null }, oakland), true);
    assert.equal(movedOutsideSf(oakland, inSf), false);
  });
  it('does not stop an edit that leaves an old pin where it was, or clears it', () => {
    assert.equal(movedOutsideSf(oakland, oakland), false);
    assert.equal(movedOutsideSf({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0 }), false);
    assert.equal(movedOutsideSf(inSf, { latitude: null, longitude: null }), false);
  });
});
