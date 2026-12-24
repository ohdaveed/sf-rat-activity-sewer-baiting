import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toastClearance } from './use-toast-clearance';

describe('room left under a message for a Send bar', () => {
  it('is what the bar covers, from its top edge to the bottom of the screen', () => {
    assert.equal(toastClearance(844, 711), 133);
  });
  it('counts a bottom menu under the bar too', () => {
    assert.equal(toastClearance(844, 844 - 64 - 80), 144);
  });
  it('is nothing when the bar is off the bottom of the screen', () => {
    assert.equal(toastClearance(844, 900), 0);
  });
  it('never pushes messages past the middle of the screen', () => {
    assert.equal(toastClearance(844, 100), 422);
  });
});
