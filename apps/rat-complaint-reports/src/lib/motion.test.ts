import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scrollBehavior } from './motion';

describe('scrolling the page from code', () => {
  it('glides by default', () => {
    assert.equal(scrollBehavior({ matchMedia: () => ({ matches: false }) }), 'smooth');
  });
  it('jumps when the phone asks for less motion', () => {
    assert.equal(scrollBehavior({ matchMedia: query => ({ matches: query === '(prefers-reduced-motion: reduce)' }) }), 'auto');
  });
  it('glides when the browser cannot say', () => {
    assert.equal(scrollBehavior({}), 'smooth');
  });
});
