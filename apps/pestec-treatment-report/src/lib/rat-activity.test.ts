import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isRatActivity } from './rat-activity';

it('keeps rats, mice, signs and reports with nothing recorded', () => {
  assert.equal(isRatActivity({ pestsObserved: ['Mice', 'Mosquitoes'] }), true);
  assert.equal(isRatActivity({ pestsObserved: ['Cockroaches'], signsObserved: ['Droppings'] }), true);
  assert.equal(isRatActivity({}), true);
});
it('leaves out larvae and cockroaches, including ones an older phone saved as a tag', () => {
  assert.equal(isRatActivity({ pestsObserved: ['Mosquitoes'] }), false);
  assert.equal(isRatActivity({ otherActivity: 'Catch basin: mosquito larvae observed' }), false);
  assert.equal(isRatActivity({ otherActivity: 'Catch basin: cockroaches observed\nnear the grate' }), false);
});
