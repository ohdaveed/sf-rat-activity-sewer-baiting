import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { statusAfterInspection } from './complaint-status.server';
import { LIFE_STAGES } from './pest-details';
import { isTreatmentFailure, newPesticide, pesticideProblem, pesticideRecords, readPesticides } from './pesticide';

const fourStar = { product: 'FourStar Briquets' as const, amount: '2' };
const cocoBear = { product: 'CocoBear' as const, amount: '1.5' };

describe('pesticide a technician applied', () => {
  it('accepts either product alone, or both', () => {
    for (const used of [[fourStar], [cocoBear], [fourStar, cocoBear]]) assert.equal(pesticideProblem(used), '');
    assert.equal(pesticideProblem([]), 'Choose the pesticide you applied.');
  });
  it('asks for the amount of each product', () => {
    for (const amount of ['', '0', 'two', '-1']) assert.equal(pesticideProblem([fourStar, { ...cocoBear, amount }]), 'Enter how much CocoBear you applied, such as 1.5.');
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
      { product: 'FourStar Briquets', registration: '83362-3-AA', amount: 2, unit: 'Briquets' },
      { product: 'CocoBear', registration: '8329-93-AA', amount: 1.5, unit: 'fl oz' },
    ]);
    assert.deepEqual(pesticideRecords([{ product: 'Other', name: ' XR ', registration: ' 1-2 ', amount: '3', unit: 'g' }]), [{ product: 'XR', registration: '1-2', amount: 3, unit: 'g' }]);
  });
});

describe('newPesticide', () => {
  it('starts FourStar at one briquet for a catch basin, as supervisors instruct', () => {
    assert.deepEqual(newPesticide('FourStar Briquets', ['Catch basin']), { product: 'FourStar Briquets', amount: '1' });
    assert.equal(newPesticide('FourStar Briquets', ['Bucket']).amount, '');
    assert.equal(newPesticide('FourStar Briquets', ['Catch basin', 'Bucket']).amount, '');
    assert.equal(newPesticide('CocoBear', ['Catch basin']).amount, '');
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
  it('leaves a closed complaint closed', () => {
    for (const found of ['rats', 'no rats', 'nothing'] as const) assert.equal(statusAfterInspection('Closed', found), 'Closed');
  });
});
