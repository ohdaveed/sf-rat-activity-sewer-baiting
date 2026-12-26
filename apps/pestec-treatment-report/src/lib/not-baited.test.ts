import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { withReason, withStructure, withTreated } from './not-baited';
import { emptyLocation, locationSchema, reasonOf } from './pestec-form';

const row = (patch = {}) => ({ notes: '', obstructed: null, obstructionTypes: [], ...patch });

describe('why a place was not baited', () => {
  it('starts the notes with the reason and keeps what was typed', () => {
    assert.equal(withReason(row(), 'Already treated').notes, 'Already treated.');
    assert.equal(withReason(row({ notes: 'Gate is new' }), 'No activity found').notes, 'No activity found. Gate is new');
    assert.equal(withReason(row({ notes: 'No activity found. Gate is new' }), 'Already treated').notes, 'Already treated. Gate is new');
  });
  it('marks a place they could not get to as obstructed', () => {
    assert.equal(withReason(row(), "Couldn't get to it").obstructed, true);
  });
  it('takes that back when the reason changes, unless they said what blocked it', () => {
    const blocked = { notes: "Couldn't get to it.", obstructed: true };
    assert.equal(withReason(row(blocked), 'Already treated').obstructed, null);
    assert.equal('obstructed' in withReason(row({ ...blocked, obstructionTypes: ['Parked vehicle'] }), 'Already treated'), false);
    assert.equal('obstructed' in withReason(row({ notes: 'Already treated.', obstructed: true }), 'No activity found'), false);
  });
  it('drops the reason when they baited it after all', () => {
    assert.deepEqual(withTreated(row({ notes: "Couldn't get to it. Came back at noon", obstructed: true }), 'Baited'), { treated: 'Baited', notes: 'Came back at noon', obstructed: null });
    assert.deepEqual(withTreated(row({ notes: 'Lid is heavy' }), 'Baited'), { treated: 'Baited' });
    assert.deepEqual(withTreated(row({ notes: 'Lid is heavy' }), 'Not baited'), { treated: 'Not baited' });
  });
  it('only reads a whole reason as one', () => {
    assert.equal(reasonOf('Already treated. By us in May'), 'Already treated');
    assert.equal(reasonOf('Already treated by us in May'), undefined);
  });
});

describe('sending a place that was not baited', () => {
  const problems = (notes: string) => {
    const checked = locationSchema.safeParse(emptyLocation({ structureType: 'Burrow', location: '1 Main St', treated: 'Not baited', notes }));
    return checked.success ? [] : checked.error.issues.map(issue => issue.message);
  };
  it('takes a picked reason, or one they typed', () => {
    assert.deepEqual(problems('Already treated.'), []);
    assert.deepEqual(problems('Resident asked us to wait'), []);
  });
  it('needs the reason itself after "Another reason"', () => {
    assert.deepEqual(problems('Another reason.'), ['Say what the reason was.']);
    assert.deepEqual(problems('Spot from DPH: NE corner\nAnother reason. '), ['Say what the reason was.']);
    assert.deepEqual(problems('Another reason. Resident asked us to wait'), []);
  });
});

describe('changing what a card is for', () => {
  const card = (patch = {}) => ({ ...row(), baitEaten: null, ...patch });
  it('drops a burrow-only reason when it is no longer a burrow, and keeps what was typed', () => {
    assert.deepEqual(withStructure(card({ notes: "Doesn't connect to the sewer. Dry soil" }), 'Catch basin'), { structureType: 'Catch basin', notes: 'Dry soil' });
    assert.deepEqual(withStructure(card({ notes: 'Already treated. In May' }), 'Catch basin'), { structureType: 'Catch basin' });
  });
  it('drops the lid and bait station answers when it becomes a burrow', () => {
    const next = withStructure(card({ obstructed: true, obstructionTypes: ['Lid stuck or rusted', 'Parked vehicle'], baitEaten: 'All gone - station empty' }), 'Burrow');
    assert.deepEqual([next.obstructionTypes, next.baitEaten, next.standingWater, next.missingHardware], [['Parked vehicle'], null, null, []]);
    assert.equal(withStructure(card({ baitEaten: '1-25%' }), 'Burrow').baitEaten, '1-25%');
  });
});
