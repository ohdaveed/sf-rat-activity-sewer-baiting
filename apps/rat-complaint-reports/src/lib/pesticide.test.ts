import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { statusAfterInspection } from './complaint-status.server';
import { LIFE_STAGES } from './pest-details';
import { CORRECTION_REASONS, correctionProblem, correctPesticide, isTreatmentFailure, newPesticide, pesticideAnswer, pesticideProblem, pesticideRecords, purGap, readPesticides, registrationProblem, removesApplication } from './pesticide';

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
  it('takes the registration number as the label prints it', () => {
    for (const number of ['83362-3-AA', '8329-93', '1051208-50001-AA', 'CA-050012']) assert.equal(registrationProblem(number), '');
    assert.equal(registrationProblem(' '), 'Enter the registration number from the label.');
  });
  it('refuses an answer that is not a number, such as N/A', () => {
    for (const number of ['N/A', 'none', 'unknown']) assert.equal(registrationProblem(number), 'Enter the registration number from the label.');
  });
  it('catches the establishment number, which the state form does not take', () => {
    for (const number of ['2724-TX-1', '83362-tx-001', '12345-CHN-2']) assert.equal(registrationProblem(number), 'That looks like the establishment number (EPA Est. No.). Enter the registration number (EPA Reg. No.).');
    assert.equal(pesticideProblem([{ product: 'Other', name: 'XR', registration: '2724-TX-1', amount: '1', unit: 'oz' }]), 'That looks like the establishment number (EPA Est. No.). Enter the registration number (EPA Reg. No.).');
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
    assert.deepEqual(CORRECTION_REASONS, ['Wrong amount', 'Wrong product details', 'Duplicate entry', 'Nothing was applied', 'Other']);
    assert.equal(correctionProblem('', '', saved, { ...saved, amount: 2 }), 'Choose what was wrong.');
    assert.equal(correctionProblem('Wrong amount', '', saved, { ...saved, amount: 2 }), '');
  });
  it('asks for a note only for Other', () => {
    assert.equal(correctionProblem('Other', ' ', saved, { ...saved, amount: 2 }), 'Say what was wrong.');
    assert.equal(correctionProblem('Other', 'Weighed, not poured', saved, { ...saved, unit: 'oz' }), '');
  });
  it('takes an application out of the count only for a duplicate or when nothing was applied', () => {
    assert.deepEqual(CORRECTION_REASONS.filter(removesApplication), ['Duplicate entry', 'Nothing was applied']);
    assert.equal(correctionProblem('Duplicate entry', '', saved, null), '');
    assert.equal(correctionProblem('Duplicate entry', '', saved, { ...saved, amount: 2 }), 'A duplicate or an application that never happened is taken out, not changed.');
    assert.equal(correctionProblem('Wrong amount', '', saved, null), 'Choose “Duplicate entry” or “Nothing was applied” to take this out.');
  });
  it('does not file a changed product under Wrong amount', () => {
    assert.equal(correctionProblem('Wrong amount', '', saved, { ...saved, product: 'FourStar Briquet', registration: '83362-3-AA' }), 'You changed the product. Choose “Wrong product details”.');
    assert.equal(correctionProblem('Wrong product details', '', saved, { ...saved, product: 'FourStar Briquet', registration: '83362-3-AA' }), '');
  });
  it('opens a saved record for editing', () => {
    assert.deepEqual(pesticideAnswer(saved), { product: 'CocoBear Oil', amount: '20' });
    assert.deepEqual(pesticideAnswer({ ...saved, product: 'BTI Dunk', registration: '', unit: 'Briquets' }), { product: 'Other', name: 'BTI Dunk', amount: '20', unit: 'Briquets' });
    // A listed product saved in another unit keeps that unit.
    assert.deepEqual(pesticideAnswer({ ...saved, unit: 'oz' }), { product: 'Other', name: 'CocoBear Oil', registration: '8329-93-AA', amount: '20', unit: 'oz' });
  });
});

describe('what a record needs before it goes in PUR', () => {
  const saved = { product: 'BTI Dunk', registration: '6218-47', amount: 1, unit: 'Briquets', mistake: false };
  it('is nothing for a complete record', () => {
    assert.equal(purGap(saved), '');
  });
  it('names the registration number, amount or unit that is missing', () => {
    assert.equal(purGap({ ...saved, registration: ' ' }), 'BTI Dunk has no registration number.');
    assert.equal(purGap({ ...saved, amount: null }), 'BTI Dunk has no amount.');
    assert.equal(purGap({ ...saved, amount: 0 }), 'BTI Dunk has no amount.');
    assert.equal(purGap({ ...saved, unit: '' }), 'BTI Dunk has no unit.');
    assert.equal(purGap({ ...saved, registration: '', amount: null, unit: '' }), 'BTI Dunk has no registration number, amount or unit.');
    assert.equal(purGap({ ...saved, product: '', registration: '' }), 'This product has no name or registration number.');
  });
  it('is nothing for a record entered by mistake, which is not entered in PUR', () => {
    assert.equal(purGap({ ...saved, registration: '', mistake: true }), '');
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
  it('needs rats for a complaint to count as Inspected', () => {
    assert.equal(statusAfterInspection('Open', 'rats'), 'Inspected');
    assert.equal(statusAfterInspection('Open', 'no rats'), 'No Activity');
    assert.equal(statusAfterInspection('Open', 'nothing'), 'No Activity');
    assert.equal(statusAfterInspection('No Activity', 'rats'), 'Inspected');
  });
  it('keeps what earlier rat activity settled', () => {
    assert.equal(statusAfterInspection('Inspected', 'no rats', true), 'Inspected');
    assert.equal(statusAfterInspection('Request Sent', 'no rats', true), 'Request Sent');
    assert.equal(statusAfterInspection('Open', 'no rats', true), 'Inspected');
  });
  it('keeps a status that was imported or set by hand', () => {
    for (const status of ['Inspected', 'Request Sent']) assert.equal(statusAfterInspection(status, 'no rats'), status);
  });
  it('leaves a closed complaint closed', () => {
    for (const found of ['rats', 'no rats', 'nothing'] as const) assert.equal(statusAfterInspection('Closed', found), 'Closed');
  });
});
