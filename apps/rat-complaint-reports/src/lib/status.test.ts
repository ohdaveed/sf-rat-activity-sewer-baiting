import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pestecStatusLabel, someBaited } from './status';

describe('pestecStatusLabel', () => {
  it('says whether an unfinished request was partly treated', () => {
    assert.equal(pestecStatusLabel('Responded', someBaited([{ locations: [{ treated: 'Not baited' }, { treated: 'Baited' }] }])), 'Partly treated');
    assert.equal(pestecStatusLabel('Responded', someBaited([{ locations: [{ treated: 'Not baited' }] }])), 'Not finished');
  });
  it('leaves the other statuses alone', () => {
    assert.equal(pestecStatusLabel('Could not treat'), 'Could not treat');
    assert.equal(pestecStatusLabel('Treated', true), 'Treated');
  });
});
