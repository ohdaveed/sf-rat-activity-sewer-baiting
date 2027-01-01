import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hidesBottomNav, NAV_ITEMS, splitNav } from './app-nav';

describe('focused tracking navigation', () => {
  it('keeps the bottom navigation available on both remaining screens', () => {
    assert.equal(hidesBottomNav('/log'), false);
    assert.equal(hidesBottomNav('/mosquito-reports'), false);
  });

  it('shows only rat activity logging and pesticide/PUR tracking in both layouts', () => {
    for (const layout of ['bar', 'rail'] as const) {
      const { shown, more } = splitNav(layout, true);
      assert.deepEqual(shown.map(item => item.to), ['/log', '/mosquito-reports']);
      assert.deepEqual(more, []);
    }
    assert.deepEqual(NAV_ITEMS.map(item => item.label), ['Log activity', 'Pesticide and PUR']);
  });
});
