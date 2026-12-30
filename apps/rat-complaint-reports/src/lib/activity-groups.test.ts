import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activityState, afterSignChange, canChangeTreatment, canEditActivity, isRodentActivity, mergeSpots, missingEditedSigns, pinParts, reportGaps, requestFindings, waitsForReview, type ReviewSpot } from './activity-groups';
import { COCKROACH_CATCH_BASIN_TAG, MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';

const FOOT = 1 / 364_567; // degrees of latitude per foot, close enough at this scale
const spot = (id: string, feetNorth: number, extra: Partial<ReviewSpot> = {}): ReviewSpot => ({
  id, groupKey: 'g1', loggedAt: '2026-12-22T18:00:00.000Z', dateObserved: '2026-12-22', backdated: false, location: `${id} St`, crossStreet: '', zipCode: '94110',
  latitude: 37.76 + feetNorth * FOOT, longitude: -122.42, signs: [], signLevels: {}, activityLevel: '', pests: [], pestDetails: [], otherActivity: '',
  foodAndGarbageSources: '', harborageSitesObserved: '', treeWellsWithActivity: null, catchBasinsWithActivity: null, details: '', photos: [],
  technicianId: 'u1', technicianName: 'Tech', complaintIds: [], complaintNumbers: [], state: 'unsent', requestId: '', requestNumber: '', inspectionId: '', locationRecordId: '', treatmentPoint: '', exactSpot: '', photoSkipped: false, supports: [], coveredBy: null, noActivity: false, edits: [], ...extra,
});

describe('canChangeTreatment', () => {
  const tech = { id: 'u1', isSupervisor: false };
  it('lets the technician who logged it change it until it is on a request', () => {
    assert.equal(canChangeTreatment(spot('a', 0, { state: 'unsent', technicianId: 'u1' }), tech), true);
    assert.equal(canChangeTreatment(spot('a', 0, { state: 'in_request', technicianId: 'u1' }), tech), false);
    assert.equal(canChangeTreatment(spot('a', 0, { state: 'unsent', technicianId: 'u2' }), tech), false);
  });
  it('lets a supervisor change anyone\'s until Pestec has it', () => {
    assert.equal(canChangeTreatment(spot('a', 0, { state: 'in_request', technicianId: 'u2' }), { id: 'u1', isSupervisor: true }), true);
    assert.equal(canChangeTreatment(spot('a', 0, { state: 'sent', technicianId: 'u1' }), { id: 'u1', isSupervisor: true }), false);
  });
});

describe('canEditActivity', () => {
  const mine = { state: 'unsent' as const, technicianId: 'u1', noActivity: false };
  it('lets the technician who logged it, or a supervisor, edit until it is on a request', () => {
    assert.equal(canEditActivity(mine, { id: 'u1', isSupervisor: false }), true);
    assert.equal(canEditActivity(mine, { id: 'u2', isSupervisor: false }), false);
    assert.equal(canEditActivity(mine, { id: 'u2', isSupervisor: true }), true);
    assert.equal(canEditActivity({ ...mine, state: 'in_request' }, { id: 'u2', isSupervisor: true }), false);
    assert.equal(canEditActivity({ ...mine, state: 'sent' }, { id: 'u2', isSupervisor: true }), false);
  });
  it('leaves out a visit where nothing was found', () => {
    assert.equal(canEditActivity({ ...mine, noActivity: true }, { id: 'u1', isSupervisor: true }), false);
  });
});

describe('reportGaps', () => {
  const basin = (extra: Partial<ReviewSpot> = {}) => spot('a', 0, { treatmentPoint: 'Catch basin', ...extra });
  it('names what a treated place lacks', () => {
    assert.equal(reportGaps(basin()), 'Missing: photo, exact spot');
    assert.equal(reportGaps(basin({ photoSkipped: true, exactSpot: 'NW corner' })), 'No photo: couldn’t take one');
    assert.equal(reportGaps(basin({ photos: [{ url: 'https://x.test/a.jpg', filename: 'a.jpg' }], exactSpot: 'NW corner' })), '');
  });
  it('says nothing where Pestec has nothing to treat', () => {
    assert.equal(reportGaps(spot('a', 0, { treatmentPoint: 'None' })), '');
    assert.equal(reportGaps(spot('a', 0)), '');
  });
});

describe('changing what to treat without rats', () => {
  const user = { id: 'u1', isSupervisor: true };
  it('is refused, so the pin stays out of Review', () => {
    assert.equal(canChangeTreatment(spot('a', 0, { pests: ['Mosquitoes'], treatmentPoint: 'None' }), user), false);
    assert.equal(canChangeTreatment(spot('a', 0, { pests: ['Rats', 'Mosquitoes'], treatmentPoint: 'None' }), user), true);
  });
});

describe('waitsForReview', () => {
  const rats = { pests: ['Rats'], signs: [], otherActivity: '' };
  it('leaves out activity without rats, even when a catch basin was marked to treat', () => {
    assert.equal(waitsForReview({ ...rats, pests: ['Mosquitoes'], state: 'unsent', treatmentPoint: 'Catch basin', coveredBy: null }), false);
  });
  it('leaves out activity with nothing for Pestec to treat', () => {
    assert.equal(waitsForReview({ ...rats, state: 'unsent', treatmentPoint: 'None', coveredBy: null }), false);
    assert.equal(waitsForReview({ ...rats, state: 'unsent', treatmentPoint: 'Burrow', coveredBy: null }), true);
    assert.equal(waitsForReview({ ...rats, state: 'sent', treatmentPoint: 'Burrow', coveredBy: null }), false);
  });
  it('keeps activity where nobody has chosen yet', () => {
    assert.equal(waitsForReview({ ...rats, state: 'unsent', treatmentPoint: '', coveredBy: null }), true);
  });
  it('leaves out activity another request covers', () => {
    assert.equal(waitsForReview({ ...rats, state: 'unsent', treatmentPoint: 'Burrow', coveredBy: { id: 'r1', requestNumber: 'SBR-1' } }), false);
  });
});

describe('mergeSpots with mosquitoes', () => {
  it('leaves mosquitoes and their details off the baiting request', () => {
    const merged = mergeSpots([spot('a', 0, { pests: ['Rats', 'Mosquitoes', 'Other pest'], otherActivity: 'Mice', pestDetails: ['Mosquitoes: larvae'] })]);
    assert.deepEqual([merged.pests, merged.otherActivity], [['Rats', 'Other pest'], '']);
  });
});

describe('activityState', () => {
  it('counts only requests that really went to Pestec as sent', () => {
    assert.equal(activityState({ sentRequests: 0, openRequestId: '' }), 'unsent');
    assert.equal(activityState({ sentRequests: 0, openRequestId: 'r1' }), 'in_request');
    assert.equal(activityState({ sentRequests: 1, openRequestId: 'r2' }), 'sent');
  });
});

describe('isRodentActivity', () => {
  it('accepts a pin on its own and refuses "no activity found"', () => {
    assert.equal(isRodentActivity({ noActivityObserved: false, groupKey: 'g', signs: [], pests: [] }), true);
    assert.equal(isRodentActivity({ noActivityObserved: true, groupKey: 'g', signs: ['Burrows'], pests: [] }), false);
  });
  it('needs a sign or pest on records saved before groups existed', () => {
    assert.equal(isRodentActivity({ noActivityObserved: false, groupKey: '', signs: [], pests: [] }), false);
    assert.equal(isRodentActivity({ noActivityObserved: false, groupKey: '', signs: ['Burrows'], pests: [] }), true);
  });
});

describe('missingEditedSigns', () => {
  const check = (saved: { noActivityObserved?: boolean; groupKey?: string; pests: string[]; signs: string[]; otherActivity?: string; treatmentPoint?: string }, signs: readonly string[]) => {
    const full = { noActivityObserved: false, groupKey: 'g1', otherActivity: '', treatmentPoint: '', ...saved };
    const after = afterSignChange(full, signs);
    return { missing: missingEditedSigns(full, { pests: after.pests, signs }), after };
  };

  it('refuses removing the last sign from rat-only or mice activity, modern or legacy', () => {
    assert.equal(check({ pests: ['Rats'], signs: ['Droppings'] }, []).missing, true);
    assert.equal(check({ pests: ['Mice'], signs: ['Droppings'] }, []).missing, true);
    assert.equal(check({ pests: ['Mice', 'Mosquitoes'], signs: ['Droppings'] }, []).missing, true);
    assert.equal(check({ groupKey: '', pests: [], signs: ['Droppings'] }, []).missing, true);
    assert.equal(check({ pests: ['Rats'], signs: ['Droppings'] }, ['Burrows']).missing, false);
  });

  it('lets mosquito or cockroach activity drop an added rat sign back to other pests only', () => {
    assert.deepEqual(check({ pests: ['Mosquitoes', 'Rats'], signs: ['Droppings'] }, []), { missing: false, after: { pests: ['Mosquitoes'], treatmentPoint: 'None' } });
    assert.deepEqual(check({ pests: ['Cockroaches', 'Rats'], signs: ['Droppings'] }, []), { missing: false, after: { pests: ['Cockroaches'], treatmentPoint: 'None' } });
    assert.deepEqual(check({ pests: [], signs: ['Droppings'], otherActivity: MOSQUITO_LARVAE_CATCH_BASIN_TAG }, []), { missing: false, after: { pests: [], treatmentPoint: 'None' } });
    assert.deepEqual(check({ pests: ['Rats'], signs: ['Droppings'], otherActivity: MOSQUITO_LARVAE_CATCH_BASIN_TAG }, []), { missing: false, after: { pests: [], treatmentPoint: 'None' } });
    assert.deepEqual(check({ pests: ['Rats'], signs: ['Droppings'], otherActivity: COCKROACH_CATCH_BASIN_TAG }, []), { missing: false, after: { pests: [], treatmentPoint: 'None' } });
  });

  it('allows signless edits on legacy pre-sign rat records and no-activity visits', () => {
    assert.equal(check({ groupKey: 'g1', pests: ['Rats'], signs: [] }, []).missing, false);
    assert.equal(check({ groupKey: '', pests: ['Rats'], signs: [] }, []).missing, false);
    assert.equal(check({ noActivityObserved: true, pests: [], signs: [] }, []).missing, false);
  });
});

describe('mergeSpots', () => {
  it('keeps the highest level per sign, sums counts and leaves notes out', () => {
    const merged = mergeSpots([
      spot('a', 0, { signs: ['Burrows'], signLevels: { Burrows: 'Low' }, activityLevel: 'Low', treeWellsWithActivity: 2, foodAndGarbageSources: 'Open bins', details: 'Ask Jane at unit 4', complaintIds: ['c1'] }),
      spot('b', 10, { signs: ['Burrows', 'Droppings'], signLevels: { Burrows: 'High', Droppings: 'Low' }, activityLevel: 'High', treeWellsWithActivity: 1, foodAndGarbageSources: 'Open bins', complaintIds: ['c1', 'c2'], dateObserved: '2026-12-23' }),
    ]);
    assert.deepEqual(merged.signLevels, { Burrows: 'High', Droppings: 'Low' });
    assert.equal(merged.activityLevel, 'High');
    assert.equal(merged.treeWellsWithActivity, 3);
    assert.equal(merged.catchBasinsWithActivity, null);
    assert.equal(merged.foodAndGarbageSources, 'Open bins');
    assert.equal(merged.dateObserved, '2026-12-23');
    assert.deepEqual(merged.complaintIds, ['c1', 'c2']);
    assert.ok(!JSON.stringify(merged).includes('Jane'));
  });
  it('leaves larvae out, because Pestec gets those in a treatment failure notice', () => {
    const merged = mergeSpots([spot('a', 0, { pests: ['Rats'] }), spot('b', 0, { pests: ['Mosquitoes'], otherActivity: MOSQUITO_LARVAE_CATCH_BASIN_TAG })]);
    assert.equal(merged.otherActivity, '');
    assert.deepEqual(merged.pests, ['Rats']);
  });
});

describe('requestFindings', () => {
  const backing = [spot('a', 0, { pests: ['Rats'], signs: ['Droppings'], activityLevel: 'High' }), spot('b', 10, { pests: ['Cockroaches'] })];

  it('takes pests as well as signs from supporting activity when the source has none of its own', () => {
    const found = requestFindings([], backing);
    assert.deepEqual(found.pests, ['Rats', 'Cockroaches']);
    assert.deepEqual(found.signs, ['Droppings']);
    assert.equal(found.activityLevel, 'High');
  });

  it('uses only the activity at the source when there is some', () => {
    const found = requestFindings([spot('c', 0, { pests: ['Mice'] })], backing);
    assert.deepEqual(found.pests, ['Mice']);
    assert.deepEqual(found.signs, []);
  });
});

describe('pinParts', () => {
  it('says when, what was found and what to treat', () => {
    const photo = { url: 'https://example.org/a.jpg', filename: 'a.jpg' };
    assert.deepEqual(
      pinParts(spot('a', 0, { pests: ['Rats'], signs: ['Live Rodent'], signLevels: { 'Live Rodent': 'Moderate' }, treatmentPoint: 'Catch basin', photos: [photo] })),
      { seen: '10:00 AM · Rats, Live Rodent (Moderate)', treat: 'Treat catch basin', photos: '1 photo' },
    );
  });
  it('says what is missing, and gives no time for a sighting entered on a later day', () => {
    assert.deepEqual(pinParts(spot('a', 0, { dateObserved: '2026-12-20' })), { seen: 'No sign recorded', treat: 'Choose what to treat', photos: '' });
    assert.equal(pinParts(spot('a', 0, { dateObserved: '2026-12-20', treatmentPoint: 'None' })).treat, 'Nothing to treat');
  });
});
