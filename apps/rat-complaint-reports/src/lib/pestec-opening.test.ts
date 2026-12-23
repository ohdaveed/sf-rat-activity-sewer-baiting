import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pestecOpening } from './pestec-opening';

const place = (extra: Partial<Parameters<typeof pestecOpening>[0][number]> = {}) => ({ treat: true, hasTable: true, pests: [], signs: [], ...extra });

describe('pestecOpening', () => {
  it('does not say rodents were found when only other pests were logged', () => {
    assert.match(pestecOpening([place({ pests: ['Other pest'] })]), /^Pest activity was found at the places below\./);
    assert.match(pestecOpening([place({ pests: ['Cockroaches'], hasTable: false })]), /^Pest activity was found nearby\./);
    assert.match(pestecOpening([place({ pests: ['Other pest'], signs: ['Other'] })]), /^Pest activity was found/);
  });

  it('says rodent activity for rodents, signs, or a pin logged without either', () => {
    for (const item of [place({ pests: ['Rats'] }), place({ signs: ['Droppings'] }), place()]) {
      assert.match(pestecOpening([item]), /^Rodent activity was found/);
    }
  });

  it('names both when a request or a batch has both', () => {
    assert.match(pestecOpening([place({ pests: ['Rats', 'Cockroaches'] })]), /^Rodent and other pest activity was found/);
    assert.match(pestecOpening([place({ pests: ['Mice'] }), place({ pests: ['Other pest'] })]), /^Rodent and other pest activity was found/);
    assert.match(pestecOpening([place({ pests: ['Cockroaches'], signs: ['Droppings'] })]), /^Rodent and other pest activity was found/);
  });

  it('asks for no treatment when nothing needs it', () => {
    assert.equal(pestecOpening([place({ treat: false, pests: ['Rats'] })]), 'Rodent activity was observed during a field investigation.');
    assert.equal(pestecOpening([place({ treat: false, pests: ['Other pest'] })]), 'Pest activity was observed during a field investigation.');
  });
});
