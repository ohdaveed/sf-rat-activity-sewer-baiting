import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { COCKROACH_CATCH_BASIN_TAG, MOSQUITO_LARVAE_CATCH_BASIN_TAG, encodeCatchBasinNotes, parseCatchBasinNotes, needsResend } from './baiting-logic';

describe('catch-basin observation codec', () => {
  it('round-trips cockroaches, mosquito larvae, and user free text without duplicating tags', () => {
    const encoded = encodeCatchBasinNotes({
      cockroachesInCatchBasin: true,
      mosquitoLarvaeInCatchBasin: true,
      otherActivityNote: `${COCKROACH_CATCH_BASIN_TAG}\nHeavy roach activity near NE grate`,
    });
    assert.equal(
      encoded,
      `${COCKROACH_CATCH_BASIN_TAG}\n${MOSQUITO_LARVAE_CATCH_BASIN_TAG}\nHeavy roach activity near NE grate`,
    );

    const parsed = parseCatchBasinNotes(encoded);
    assert.equal(parsed.cockroachesInCatchBasin, true);
    assert.equal(parsed.mosquitoLarvaeInCatchBasin, true);
    assert.equal(parsed.otherActivityNote, 'Heavy roach activity near NE grate');
  });
});

describe('why a sent request needs sending again', () => {
  it('never asks to resend a closed request', () => {
    assert.equal(needsResend({ needsResend: true, pestecStatus: 'Closed' }), false);
    assert.equal(needsResend({ needsResend: true, pestecStatus: 'Awaiting Pestec' }), true);
    assert.equal(needsResend({ needsResend: null, pestecStatus: '' }), false);
  });
});
