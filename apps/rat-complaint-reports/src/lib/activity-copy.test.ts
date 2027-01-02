import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { partialSaveMessage } from './activity-copy';

describe('activity handoff copy', () => {

  it('reports partial saves without calling them sends', () => {
    assert.equal(partialSaveMessage(1, 1, false), 'Saved 1 map pin; 1 left to save.');
    assert.equal(partialSaveMessage(1, 2, true), '1 map pin saved or waiting in this tab; 2 left to save.');
  });
});
