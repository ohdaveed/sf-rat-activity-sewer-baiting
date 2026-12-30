import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hidesBottomNav, NAV_ITEMS, splitNav } from './app-nav';

describe('hidesBottomNav', () => {
  it('keeps the mobile bottom nav on primary tabs including /log and detail pages', () => {
    for (const path of [
      '/log',
      '/',
      '/map',
      '/baiting-requests',
      '/review',
      '/locations',
      '/treatment-sites',
      '/follow-ups',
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

describe('splitNav', () => {
  it('reaches every page exactly once in both layouts', () => {
    for (const layout of ['bar', 'rail'] as const) {
      const { shown, more } = splitNav(layout, true);
      assert.deepEqual([...shown, ...more].map(item => item.to).sort(), NAV_ITEMS.map(item => item.to).sort(), layout);
    }
  });

  it('prioritizes the PUR Log on phones and keeps requests in More for both roles', () => {
    for (const isSupervisor of [true, false]) {
      const { shown, more } = splitNav('bar', isSupervisor);
      assert.deepEqual(shown.map(item => item.section), ['complaints', 'map', 'log', 'mosquito']);
      assert.ok(more.some(item => item.section === 'baiting'));
      assert.ok(!more.some(item => item.section === 'mosquito'));
    }
  });

  it('offers Review and Treatment sites only to supervisors', () => {
    for (const layout of ['bar', 'rail'] as const) {
      const { shown, more } = splitNav(layout, false);
      const sections = [...shown, ...more].map(item => item.section);
      assert.equal(sections.includes('review'), false, layout);
      assert.equal(sections.includes('sites'), false, layout);
      assert.equal(sections.length, NAV_ITEMS.length - 2, layout);
      assert.ok(splitNav(layout, true).more.some(item => item.section === 'sites'));
      assert.ok(more.some(item => item.section === 'followups'));
    }
  });

  it('stays within the Material 3 limits: 5 places on the bar with More, 7 on the rail', () => {
    assert.equal(splitNav('bar', true).shown.length + 1, 5);
    assert.equal(splitNav('rail', true).shown.length, 7);
  });
});
