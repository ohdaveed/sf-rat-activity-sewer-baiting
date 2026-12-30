import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { statusAfterInspection } from './complaint-status.server';
import { LIFE_STAGES } from './pest-details';
import { CORRECTION_REASONS, correctionProblem, correctPesticide, isPartlyInPur, isTreatmentFailure, mayBeInPur, newPesticide, pesticideAnswer, pesticideProblem, pesticideRecords, purStatus, readPesticides, removesApplication } from './pesticide';

const fourStar = { product: 'FourStar Briquet' as const, amount: '2' };
const cocoBear = { product: 'CocoBear Oil' as const, amount: '1.5' };

describe('pesticide a technician applied', () => {
  it('accepts either product alone, or both', () => {
    for (const used of [[fourStar], [cocoBear], [fourStar, cocoBear]]) assert.equal(pesticideProblem(used), '');
    assert.equal(pesticideProblem([]), 'Choose the pesticide you applied.');
  });
  it('asks for the amount of each product', () => {
    for (const amount of ['', '0', 'two', '-1']) assert.equal(pesticideProblem([fourStar, { ...cocoBear, amount }]), 'Enter how much CocoBear Oil you applied, such as 1.5.');
  });
  it('asks for the label details of a product that is not on the list', () => {
    const other = { product: 'Other' as const, amount: '1' };
    assert.equal(pesticideProblem([other]), 'Enter the product name.');
    assert.equal(pesticideProblem([{ ...other, name: 'XR' }]), 'Enter the registration number from the label.');
    assert.equal(pesticideProblem([{ ...other, name: 'XR', registration: '1-2' }]), 'Choose the unit for XR.');
    assert.equal(pesticideProblem([{ ...other, name: 'XR', registration: '1-2', unit: 'oz' }]), '');
  });
  it('makes one record for each product, with its registration number and unit', () => {
    assert.deepEqual(pesticideRecords([fourStar, cocoBear]), [
      { product: 'FourStar Briquet', registration: '83362-3-AA', amount: 2, unit: 'Briquets' },
      { product: 'CocoBear Oil', registration: '8329-93-AA', amount: 1.5, unit: 'fl oz' },
    ]);
    assert.deepEqual(pesticideRecords([{ product: 'Other', name: ' XR ', registration: ' 1-2 ', amount: '3', unit: 'g' }]), [{ product: 'XR', registration: '1-2', amount: 3, unit: 'g' }]);
  });
});

describe('newPesticide', () => {
  it('starts FourStar at one briquet for a catch basin, as supervisors instruct', () => {
    assert.deepEqual(newPesticide('FourStar Briquet', ['Catch basin']), { product: 'FourStar Briquet', amount: '1' });
    assert.equal(newPesticide('FourStar Briquet', ['Catch basin'], 4).amount, '4');
    assert.equal(newPesticide('FourStar Briquet', ['Bucket']).amount, '');
    assert.equal(newPesticide('FourStar Briquet', ['Catch basin', 'Bucket']).amount, '');
    assert.equal(newPesticide('CocoBear Oil', ['Catch basin']).amount, '');
  });
});

describe('reading saved pesticide answers', () => {
  it('restores both products and skips anything malformed', () => {
    assert.deepEqual(readPesticides({ pesticides: [fourStar, cocoBear] }), [fourStar, cocoBear]);
    assert.deepEqual(readPesticides({ pesticides: [null, 3, { product: 'Nope' }, fourStar, fourStar] }), [fourStar]);
    assert.deepEqual(readPesticides({}), []);
  });
  it('keeps the one product of an older draft, and asks for its registration number', () => {
    const old = readPesticides({ pesticideProduct: 'BTI Dunk', pesticideAmount: '2', pesticideUnit: 'Briquets' });
    assert.deepEqual(old, [{ product: 'Other', name: 'BTI Dunk', amount: '2', unit: 'Briquets' }]);
    assert.equal(pesticideProblem(old), 'Enter the registration number from the label.');
    assert.deepEqual(readPesticides({ pesticideProduct: 'Other', pesticideOther: 'XR', pesticideAmount: '1', pesticideUnit: '' }), [{ product: 'Other', name: 'XR', amount: '1' }]);
  });
});

describe('correcting a saved application', () => {
  const saved = { product: 'CocoBear Oil', registration: '8329-93-AA', amount: 20, unit: 'fl oz', mistake: false };
  const by = { name: 'Test Technician', at: '2026-12-22T18:00:00.000Z', code: 'Wrong amount' as const, note: ' Typed 20 for 2 ' };
  it('keeps the old value, the reason, who and when', () => {
    const once = correctPesticide(saved, { ...saved, amount: 2 }, [], by);
    assert.deepEqual(once, [{ was: 'CocoBear Oil (8329-93-AA), 20 fl oz', now: 'CocoBear Oil (8329-93-AA), 2 fl oz', code: 'Wrong amount', reason: 'Wrong amount: Typed 20 for 2', by: 'Test Technician', at: by.at }]);
    const twice = correctPesticide({ ...saved, amount: 2 }, { ...saved, amount: 2, mistake: true }, once ?? [], { ...by, code: 'Nothing was applied', note: '' });
    assert.equal(twice?.length, 2);
    assert.equal(twice?.[1].now, 'Entered by mistake');
    assert.equal(twice?.[1].reason, 'Nothing was applied');
  });
  it('shows only the note for Other', () => {
    assert.equal(correctPesticide(saved, { ...saved, unit: 'oz' }, [], { ...by, code: 'Other', note: 'Weighed, not poured' })?.[0].reason, 'Weighed, not poured');
  });
  it('is nothing when nothing changed', () => {
    assert.equal(correctPesticide(saved, saved, [], by), null);
  });
  it('asks what was wrong, from a short list', () => {
    assert.deepEqual(CORRECTION_REASONS, ['Wrong amount', 'Wrong product details', 'Wrong date or time', 'Duplicate entry', 'Nothing was applied', 'Other']);
    assert.equal(correctionProblem('', '', false), 'Choose what was wrong.');
    assert.equal(correctionProblem('Wrong amount', '', false), '');
  });
  it('asks for a note only for Other', () => {
    assert.equal(correctionProblem('Other', ' ', false), 'Say what was wrong.');
    assert.equal(correctionProblem('Other', 'Weighed, not poured', false), '');
  });
  it('takes an application out of the count only for a duplicate or when nothing was applied', () => {
    assert.deepEqual(CORRECTION_REASONS.filter(removesApplication), ['Duplicate entry', 'Nothing was applied']);
    assert.equal(correctionProblem('Duplicate entry', '', true), '');
    assert.equal(correctionProblem('Duplicate entry', '', false), 'A duplicate or an application that never happened is taken out, not changed.');
    assert.equal(correctionProblem('Wrong amount', '', true), 'Choose “Duplicate entry” or “Nothing was applied” to take this out.');
  });
  it('opens a saved record for editing', () => {
    assert.deepEqual(pesticideAnswer(saved), { product: 'CocoBear Oil', amount: '20' });
    assert.deepEqual(pesticideAnswer({ ...saved, product: 'BTI Dunk', registration: '', unit: 'Briquets' }), { product: 'Other', name: 'BTI Dunk', amount: '20', unit: 'Briquets' });
    // A listed product saved in another unit keeps that unit.
    assert.deepEqual(pesticideAnswer({ ...saved, unit: 'oz' }), { product: 'Other', name: 'CocoBear Oil', registration: '8329-93-AA', amount: '20', unit: 'oz' });
  });
});

describe('purStatus, the badge on a PUR Log report', () => {
  const briquet = { product: 'FourStar Briquet', registration: '83362-3-AA', amount: 1, unit: 'Briquets' };
  const record = (more: object = {}) => ({ ...briquet, mistake: false, purHistory: [], ...more });
  const marked = (inPur: typeof briquet | null, undone = false) => ({ inPur, by: 'A', at: '2026-12-24T01:00:00.000Z', ...(undone && { undone: { by: 'B', at: '2026-12-24T02:00:00.000Z' } }) });
  it('has none for a report with no pesticide', () => assert.equal(purStatus([]), null));
  it('is blocked when only the EPA registration number is missing', () => {
    assert.equal(purStatus([record({ registration: '' })]), 'blocked');
    assert.equal(purStatus([record({ registration: '  ' }), record({ mistake: true })]), 'blocked');
    // The other product can still go in.
    assert.equal(purStatus([record({ registration: '' }), record()]), 'pending');
    assert.equal(purStatus([record({ registration: '' }), record({ purHistory: [marked(briquet)] })]), 'blocked');
    // It never went in, so its number doesn't matter.
    assert.equal(purStatus([record({ registration: '', mistake: true })]), null);
  });
  it('is pending until someone marks it, and again after that mark is undone', () => {
    assert.equal(purStatus([record()]), 'pending');
    assert.equal(purStatus([record({ purHistory: [marked(briquet, true)] })]), 'pending');
  });
  it('is added once it is marked, and stays so for one changed before changes were locked', () => {
    assert.equal(purStatus([record({ purHistory: [marked(briquet)] })]), 'added');
    assert.equal(purStatus([record({ amount: 2, purHistory: [marked(briquet)] })]), 'added');
    assert.equal(purStatus([record({ mistake: true, purHistory: [marked(briquet)] })]), 'added');
  });
  it('is pending while one product of two is still to add', () => {
    assert.equal(purStatus([record({ purHistory: [marked(briquet)] }), record({ product: 'CocoBear Oil' })]), 'pending');
  });
  it('says which product is in PUR only while another is still to add', () => {
    assert.equal(isPartlyInPur([record({ purHistory: [marked(briquet)] }), record({ product: 'CocoBear Oil' })]), true);
    assert.equal(isPartlyInPur([record({ purHistory: [marked(briquet)] })]), false);
    assert.equal(isPartlyInPur([record(), record()]), false);
  });
  it('knows the state may still have one whose mark was undone', () => {
    assert.equal(mayBeInPur(record({ purHistory: [marked(briquet, true)] })), true);
    assert.equal(mayBeInPur(record({ purHistory: [marked(briquet)] })), false);
    assert.equal(mayBeInPur(record()), false);
  });
  it('has none for a mistake that never reached PUR, or was taken back out', () => {
    assert.equal(purStatus([record({ mistake: true })]), null);
    assert.equal(purStatus([record({ mistake: true, purHistory: [marked(briquet), { ...marked(null), at: '2026-12-24T03:00:00.000Z' }] })]), null);
  });
});

describe('isTreatmentFailure', () => {
  it('is larvae or pupae in a catch basin', () => {
    assert.ok(LIFE_STAGES.includes('Egg raft'));
    assert.equal(isTreatmentFailure('Catch basin', ['Larvae']), true);
    assert.equal(isTreatmentFailure('Catch basin, Bucket', ['Egg raft', 'Pupae']), true);
    assert.equal(isTreatmentFailure('Catch basin', ['Egg raft', 'Adults']), false);
    assert.equal(isTreatmentFailure('PG&E vault, Drain', ['Larvae']), false);
    assert.equal(isTreatmentFailure('Other: planter, Catch basin side', ['Larvae']), false);
  });
});

describe('statusAfterInspection', () => {
  it('is Inspected once any activity is logged, rats or not', () => {
    for (const status of ['Open', 'No Activity', 'Inspected', 'Request Sent']) assert.equal(statusAfterInspection(status, 'activity'), 'Inspected');
  });
  it('is No Activity when nothing was found', () => {
    for (const status of ['Open', 'Inspected', 'Request Sent']) assert.equal(statusAfterInspection(status, 'nothing'), 'No Activity');
  });
  it('leaves a closed complaint closed', () => {
    for (const found of ['activity', 'nothing'] as const) assert.equal(statusAfterInspection('Closed', found), 'Closed');
  });
  it('lets newer activity stand over a late "nothing found"', () => {
    for (const status of ['Open', 'Inspected', 'Request Sent']) assert.equal(statusAfterInspection(status, 'nothing', { overtaken: true }), status);
  });
});
