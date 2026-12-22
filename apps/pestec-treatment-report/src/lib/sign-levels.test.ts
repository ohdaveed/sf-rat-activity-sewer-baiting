import assert from 'node:assert/strict';
import { it } from 'node:test';
import { signLabels } from './sign-levels';

it('adds each level, and leaves signs plain when levels are missing or unreadable', () => {
  assert.deepEqual(signLabels(['Droppings', 'Burrows'], '{"Droppings":"High","Burrows":"<b>"}'), ['Droppings (High)', 'Burrows']);
  for (const raw of [undefined, null, '', '{bad', '[]']) assert.deepEqual(signLabels(['Droppings'], raw), ['Droppings']);
});
