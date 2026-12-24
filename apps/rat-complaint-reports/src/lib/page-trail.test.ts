import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backLabel, cameFrom, recordPage, type PageTrail } from './page-trail';

/** Follows links in a new tab. Each step is one page opened from the last. */
const visit = (...hrefs: string[]) => {
  let trail: PageTrail = {};
  hrefs.forEach((href, index) => { trail = recordPage(trail, { key: `k${index}`, index, href }, index ? `k${index - 1}` : ''); });
  return (record: string) => cameFrom(trail, `k${hrefs.length - 1}`, record);
};

describe('where Back goes', () => {
  it('returns to the page the person came from, with its filters', () => {
    assert.deepEqual(visit('/?status=Open&page=2', '/complaints/c1')('/complaints/c1'), { href: '/?status=Open&page=2', steps: 1 });
  });
  it('has nowhere to go when the page was opened from an email', () => {
    assert.equal(visit('/complaints/c1')('/complaints/c1'), null);
  });
  it('skips the edit and log pages of the same complaint', () => {
    assert.deepEqual(visit('/map', '/complaints/c1', '/complaints/c1/edit', '/complaints/c1')('/complaints/c1'), { href: '/map', steps: 3 });
  });
  it('does not take a longer id for the same record', () => {
    assert.deepEqual(visit('/complaints/c12', '/complaints/c1')('/complaints/c1'), { href: '/complaints/c12', steps: 1 });
  });
  it('skips forms that would open empty', () => {
    assert.deepEqual(visit('/?q=pine', '/complaints/new', '/complaints/c1')('/complaints/c1'), { href: '/?q=pine', steps: 2 });
    assert.deepEqual(visit('/map', '/map/request?lat=1&lng=2', '/baiting-requests/r1')('/baiting-requests/r1'), { href: '/map', steps: 2 });
  });
  it('unwinds instead of going round between two records', () => {
    const steps = ['/', '/complaints/c1', '/baiting-requests/r1', '/complaints/c1'];
    assert.deepEqual(visit(...steps)('/complaints/c1'), { href: '/baiting-requests/r1', steps: 1 });
    assert.deepEqual(visit(...steps.slice(0, 3))('/baiting-requests/r1'), { href: '/complaints/c1', steps: 1 });
    assert.deepEqual(visit(...steps.slice(0, 2))('/complaints/c1'), { href: '/', steps: 1 });
  });
  it('keeps the page before when a filter replaces the address', () => {
    let trail = recordPage({}, { key: 'a', index: 0, href: '/map' }, '');
    trail = recordPage(trail, { key: 'b', index: 1, href: '/locations' }, 'a');
    trail = recordPage(trail, { key: 'c', index: 1, href: '/locations?q=pine' }, 'b');
    trail = recordPage(trail, { key: 'd', index: 2, href: '/locations/l1' }, 'c');
    assert.deepEqual(cameFrom(trail, 'd', '/locations/l1'), { href: '/locations?q=pine', steps: 1 });
    assert.deepEqual(cameFrom(trail, 'c', '/locations'), { href: '/map', steps: 1 });
  });
  it('does not link a page typed into the address bar to the one before', () => {
    let trail = recordPage({}, { key: 'a', index: 0, href: '/map' }, '');
    trail = recordPage(trail, { key: 'b', index: 0, href: '/complaints/c1' }, '');
    assert.equal(cameFrom(trail, 'b', '/complaints/c1'), null);
  });
  it('remembers a page returned to with the browser’s Back button', () => {
    let trail = recordPage({}, { key: 'a', index: 0, href: '/' }, '');
    trail = recordPage(trail, { key: 'b', index: 1, href: '/complaints/c1' }, 'a');
    trail = recordPage(trail, { key: 'c', index: 2, href: '/map' }, 'b');
    trail = recordPage(trail, { key: 'b', index: 1, href: '/complaints/c1' }, 'c');
    assert.deepEqual(cameFrom(trail, 'b', '/complaints/c1'), { href: '/', steps: 1 });
  });
  it('keeps the trail short', () => {
    let trail: PageTrail = {};
    for (let index = 0; index < 500; index += 1) trail = recordPage(trail, { key: `k${index}`, index, href: `/?page=${index}` }, `k${index - 1}`);
    assert.ok(Object.keys(trail).length <= 100);
    assert.deepEqual(cameFrom(trail, 'k499', '/x'), { href: '/?page=498', steps: 1 });
  });
});

describe('the words on a back link', () => {
  it('names the page', () => {
    const names: Record<string, string> = {
      '/?q=pine': 'Back to complaints', '/map?view=pins': 'Back to map', '/map/history?lat=1': 'Back to area history', '/review': 'Back to review',
      '/locations?q=a': 'Back to locations', '/locations/l1': 'Back to location', '/baiting-requests': 'Back to requests', '/baiting-requests/r1': 'Back to request',
      '/complaints/c1': 'Back to complaint', '/complaints/import': 'Back to import', '/pestec?tab=review': 'Back to Pestec results', '/mosquito-reports': 'Back to mosquito reports',
      '/something-new': 'Back',
    };
    for (const [href, label] of Object.entries(names)) assert.equal(backLabel(href), label, href);
  });
});
