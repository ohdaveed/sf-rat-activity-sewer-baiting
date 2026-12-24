import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { firstProblemTarget } from './focus';

// The smallest stand-ins for page elements: only what the helper reads.
const control = { name: 'control' };
type Field = { querySelector: () => typeof control | null };
const fieldWith = (inside: typeof control | null): Field => ({ querySelector: () => inside });
const alertIn = (field: Field | null) => ({ name: 'alert', closest: () => field });

describe('where focus goes after a Send that needs fixes', () => {
  it('goes to the first control of the first question marked wrong', () => {
    const alert = alertIn(fieldWith(control));
    assert.equal(firstProblemTarget({ querySelector: () => alert }), control);
  });
  it('goes to the message itself when it is not on a question', () => {
    const alert = alertIn(null);
    assert.equal(firstProblemTarget({ querySelector: () => alert }), alert);
  });
  it('goes to the message when its question has nothing to tap', () => {
    const alert = alertIn(fieldWith(null));
    assert.equal(firstProblemTarget({ querySelector: () => alert }), alert);
  });
  it('goes nowhere when nothing is marked wrong', () => {
    assert.equal(firstProblemTarget({ querySelector: () => null }), null);
  });
});
