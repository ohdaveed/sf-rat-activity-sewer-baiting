import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clearanceFor, toastClearance } from './use-toast-clearance';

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

describe('room left when a page has several bars', () => {
  const fixed = (top: number) => ({ visible: true, position: 'fixed', top });

  it('clears the tallest one on screen', () => {
    assert.deepEqual(clearanceFor(844, [fixed(780), fixed(711)]), { toast: 133, page: 133 });
  });
  it('ignores a hidden bar', () => {
    const hidden = { visible: false, position: 'fixed', top: 0 };
    assert.deepEqual(clearanceFor(844, [hidden]), { toast: 0, page: 0 });
    assert.deepEqual(clearanceFor(844, [hidden, fixed(780)]), { toast: 64, page: 64 });
  });
  it('ignores a bar that is an ordinary part of the page at this width', () => {
    assert.deepEqual(clearanceFor(844, [{ visible: true, position: 'static', top: 400 }]), { toast: 0, page: 0 });
  });
  it('moves messages above a sticky bar without adding space to the page', () => {
    assert.deepEqual(clearanceFor(844, [{ visible: true, position: 'sticky', top: 707 }]), { toast: 137, page: 0 });
  });
});
