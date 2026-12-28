import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fitNavItems, hidesBottomNav } from './app-nav';

describe('hidesBottomNav', () => {
  it('keeps the mobile bottom nav on primary tabs including /log and detail pages', () => {
    for (const path of [
      '/log',
      '/',
      '/map',
      '/baiting-requests',
      '/review',
      '/locations',
      '/pestec',
      '/mosquito-reports',
      '/email-samples',
      '/settings',
      '/complaints/123',
    ]) {
      assert.equal(hidesBottomNav(path), false, path);
    }
  });

  it('hides the mobile bottom nav on sub-page forms with sticky save bars', () => {
    assert.equal(hidesBottomNav('/complaints/new'), true);
    assert.equal(hidesBottomNav('/complaints/123/inspect'), true);
    assert.equal(hidesBottomNav('/complaints/123/inspect/'), true);
  });
});

describe('fitNavItems', () => {
  // Approximate widths for the 9 desktop tabs without icons (sm..lg) and with icons (lg+).
  const tabWidthsNoIcons = [92, 50, 98, 90, 82, 80, 114, 72, 118]; // sum = 796, + 8*4 = 828
  const tabWidthsWithIcons = [122, 80, 128, 120, 112, 110, 144, 102, 148]; // sum = 1066, + 8*4 = 1098
  const moreWidth = 76;
  const gap = 4;

  const rowWidth = (widths: readonly number[], count: number) => {
    const shown = widths.slice(0, count);
    const hasMore = count < widths.length;
    const pieces = hasMore ? [...shown, moreWidth] : shown;
    return pieces.reduce((sum, w) => sum + w, 0) + Math.max(0, pieces.length - 1) * gap;
  };

  it('returns all items when every tab fits without a More button', () => {
    assert.equal(fitNavItems(828, tabWidthsNoIcons, moreWidth, gap), tabWidthsNoIcons.length);
    assert.equal(fitNavItems(1200, tabWidthsWithIcons, moreWidth, gap), tabWidthsWithIcons.length);
  });

  it('returns all items when unmeasured or empty', () => {
    assert.equal(fitNavItems(0, tabWidthsNoIcons, moreWidth, gap), tabWidthsNoIcons.length);
    assert.equal(fitNavItems(-10, tabWidthsNoIcons, moreWidth, gap), tabWidthsNoIcons.length);
    assert.equal(fitNavItems(500, [], moreWidth, gap), 0);
  });

  it('moves trailing items into More across narrow tablet, portrait tablet, and 1024px widths', () => {
    for (const [widths, available] of [
      [tabWidthsNoIcons, 590],
      [tabWidthsNoIcons, 720],
      [tabWidthsWithIcons, 976],
    ] as const) {
      const fit = fitNavItems(available, widths, moreWidth, gap);
      assert.ok(fit >= 1 && fit < widths.length, `expected overflow at ${available}px, got ${fit}`);
      assert.ok(rowWidth(widths, fit) <= available, `row (${rowWidth(widths, fit)}) exceeded ${available}`);
      assert.ok(rowWidth(widths, fit + 1) > available, `expected ${fit + 1} items to overflow ${available}`);
    }
  });

  it('reserves space for More and gap when just one pixel short of fitting all items', () => {
    const total = rowWidth(tabWidthsNoIcons, tabWidthsNoIcons.length);
    const fit = fitNavItems(total - 1, tabWidthsNoIcons, moreWidth, gap);
    assert.ok(fit < tabWidthsNoIcons.length);
    assert.ok(rowWidth(tabWidthsNoIcons, fit) <= total - 1);
  });

  it('keeps at least one tab inline on very narrow positive widths', () => {
    assert.equal(fitNavItems(50, tabWidthsNoIcons, moreWidth, gap), 1);
  });
});
