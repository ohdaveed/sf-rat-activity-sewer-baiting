import { describe, expect, it } from 'bun:test';
import type { PestecVisitView } from './reports.types';
import { formLocation } from './pestec-status';
import { canAskAgain, differentText, lastTimeText, leftOutText, missedPlaces, requestAgainSchema, requestedPlaces, SOURCE_PLACE, stillMissed } from './request-again';

const place = (id: string, location: string, structureType = 'Catch basin') => ({ id, location, structureType, exactSpot: '', formLocation: location });
const visit = (...rows: Array<[string, string, string?]>) => ({ visitType: 'Pulse baiting', locations: rows.map(([location, treated, structureType = 'Catch basin']) => ({ structureType, location, treated })) });
const three = [place('a', '1 Main St'), place('b', '2 Main St'), place('c', '3 Main St')];

describe('which places Pestec did not bait', () => {
  it('finds the places not baited', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Not baited'])])).toEqual({ count: 2, sure: ['b', 'c'], unsure: [] }));
  it('counts a place baited on a later visit as done', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Baited']), visit(['2 Main St', 'Baited'])])).toEqual({ count: 0, sure: [], unsure: [] }));
  it('does not guess when an address was retyped', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['Corner of Main', 'Baited'], ['Main, far end', 'Not baited'])])).toEqual({ count: 1, sure: [], unsure: ['b', 'c'] }));
  it('is sure of a place reported by its own address, when another was retyped', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['Corner of Main', 'Baited'], ['3 Main St', 'Not baited'])])).toEqual({ count: 1, sure: ['c'], unsure: [] }));
  it('still finds a missed place when Pestec baited an extra one', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Baited'], ['9 Extra St', 'Baited'])])).toEqual({ count: 1, sure: ['b'], unsure: [] }));
  it('leaves it to the supervisor when a later visit baited an address nobody asked for', () => {
    const first = visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Baited']);
    expect(missedPlaces(three, [first, visit(['2 Main, by the school', 'Baited'])])).toEqual({ count: 1, sure: [], unsure: ['b'] });
    // Nobody tried to bait on an inspection, so "Not baited" there says nothing.
    expect(missedPlaces(three, [{ ...first, visitType: 'Inspection only' }, visit(['2 Main, by the school', 'Baited'])]).count).toBe(0);
  });
  it('matches the address as Pestec’s form writes it, with the exact spot', () => {
    const at = (id: string, exactSpot: string) => ({ ...place(id, '1 Main St, 94110'), exactSpot, formLocation: formLocation({ location: '1 Main St, 94110', exactSpot }, { location: '' }) });
    const places = [at('a', 'NW corner'), at('b', 'SE corner')];
    expect(missedPlaces(places, [visit(['1 Main St, 94110 — NW corner', 'Baited'], ['1 Main St, 94110 — SE corner', 'Not baited'])])).toEqual({ count: 1, sure: ['b'], unsure: [] });
    expect(missedPlaces(places, [visit(['1 Main St, 94110 — NW corner', 'Baited'], ['1 Main St, 94110 — SE corner', 'Not baited']), visit(['1 Main St, 94110 — SE corner', 'Baited'])]).count).toBe(0);
    // Pestec took the spot off. That still names one place, but not one of two at the same address.
    expect(missedPlaces([places[0]!], [visit(['1 Main St, 94110', 'Not baited'])])).toEqual({ count: 1, sure: ['a'], unsure: [] });
    expect(missedPlaces(places, [visit(['1 Main St, 94110', 'Baited'], ['1 Main St, 94110', 'Not baited'])])).toEqual({ count: 1, sure: [], unsure: ['a', 'b'] });
  });
  it('does not guess between two at one address', () => expect(missedPlaces([place('a', '1 Main St'), place('b', '1 Main St')], [visit(['1 Main St', 'Baited'], ['1 Main St', 'Not baited'])])).toEqual({ count: 1, sure: [], unsure: ['a', 'b'] }));
  it('keeps kinds apart, so a retyped basin says nothing about a burrow', () => expect(missedPlaces([place('a', '1 Main St'), place('b', '2 Main St', 'Burrow')], [visit(['Corner of Main', 'Baited'], ['2 Main St', 'Not baited', 'Burrow'])])).toEqual({ count: 1, sure: ['b'], unsure: [] }));
  it('counts every place when there is no report', () => expect(missedPlaces(three, [])).toEqual({ count: 3, sure: ['a', 'b', 'c'], unsure: [] }));
});

describe('when Pestec can be asked again', () => {
  const ask = (pestecStatus: string, missed: number, baited = false, sent = true) => canAskAgain({ sent, pestecStatus, baited, missed });
  it('is offered when every place was reported and one was missed', () => {
    expect([ask('Could not treat', 1), ask('Treated', 1, true), ask('Closed', 2), ask('Could not treat', 0)]).toEqual([true, true, true, true]);
    expect([ask('Treated', 0, true), ask('Closed', 0, true), ask('Responded', 1, true), ask('Awaiting Pestec', 1), ask('Could not treat', 1, false, false)]).toEqual([false, false, false, false, false]);
  });
});

describe('the places a request asks for', () => {
  const area = (id: string, extra = {}) => ({ id, treatmentPoint: 'Catch basin', location: '1 Main St', crossStreet: 'Oak St', zipCode: '94110', sentBefore: false, isRat: true, ...extra });
  it('lists the placed source and each new rat pin to treat', () => {
    const request = { sourceType: 'Sewer manhole', locationOfSewer: '5 Elm St', crossStreet: null, zipCode: '94117' };
    expect(requestedPlaces(request, [area('a', { exactSpot: 'NW corner' }), area('b', { sentBefore: true }), area('c', { isRat: false }), area('d', { treatmentPoint: 'None' })])).toEqual([
      { id: SOURCE_PLACE, structureType: 'Sewer manhole', location: '5 Elm St, 94117', exactSpot: '', formLocation: '5 Elm St, 94117' },
      { id: 'a', structureType: 'Catch basin', location: '1 Main St, near Oak St, 94110', exactSpot: 'NW corner', formLocation: '1 Main St, near Oak St, 94110 — NW corner' },
    ]);
  });
  it('names no place for an area', () => expect(requestedPlaces({ sourceType: 'Area', locationOfSewer: '5 Elm St' }, [])).toEqual([]));
});

describe('places left out of a second request', () => {
  it('names them and says what happens', () => {
    expect(leftOutText([])).toBe('');
    expect(leftOutText(['Catch basin, 2 Main St'])).toBe('Not asking again for Catch basin, 2 Main St. The app won’t remind you about it after this is sent. To include it, tick it above.');
    expect(leftOutText(['Burrow, 1 Main St', 'Catch basin, 2 Main St'])).toBe('Not asking again for Burrow, 1 Main St; Catch basin, 2 Main St. The app won’t remind you about them after this is sent. To include them, tick them above.');
  });
});

describe('what is different this time', () => {
  const input = { requestId: 'r1', placeIds: ['a1'], confirmOpen: false, additionalInformation: '' };
  const ok = (extra: object) => requestAgainSchema.safeParse({ ...input, ...extra }).success;
  it('needs an answer, and a description for Other', () => {
    expect([ok({}), ok({ different: 'Other', differentNote: ' ' })]).toEqual([false, false]);
    expect([ok({ different: 'The problem was fixed' }), ok({ different: 'Other', differentNote: 'Tree removed' })]).toEqual([true, true]);
    expect(differentText('Other', ' Tree removed ')).toBe('Other: Tree removed');
    expect(differentText('The problem was fixed', 'left over')).toBe('The problem was fixed');
  });
});

describe('what Pestec said last time', () => {
  const row = (location: string, extra = {}) => ({ structureType: 'Catch basin', location, treated: 'Not baited', obstructed: false, obstructionTypes: [], obstructionNotes: '', notes: '', ...extra });
  const visit = (dateResponded: string, overallNotes: string, ...locations: object[]) => ({ dateResponded, overallNotes, locations }) as unknown as PestecVisitView;
  const first = visit('2026-12-10', 'Will return with a crew.', row('100 Main St', { obstructed: true, obstructionTypes: ['Roots'], notes: 'lid stuck' }), row('200 Main St', { treated: 'Baited' }));
  it('gives their words for the places not baited', () => {
    expect(lastTimeText('SBR-1', [first])).toBe('This is a second request for SBR-1. On Dec 10, 2026, Pestec reported: Catch basin, 100 Main St: Roots, lid stuck. Will return with a crew.');
    expect(lastTimeText('SBR-1', [])).toBe('This is a second request for SBR-1. We have no treatment report for it.');
  });
  it('goes in date order, and leaves out a place baited later', () => {
    const later = visit('2026-12-12', '', row('100 Main St', { treated: 'Baited' }), row('300 Main St'));
    expect(lastTimeText('SBR-1', [later, first])).toBe('This is a second request for SBR-1. On Dec 10, 2026, Pestec reported: Will return with a crew. On Dec 12, 2026, Pestec reported: Catch basin, 300 Main St: not baited.');
  });
});

describe('places still waiting for a decision', () => {
  it('stays until someone asks again or settles it', () => {
    const open = { pestecStatus: 'Treated', missed: 1, closeReason: '', askedAgain: false };
    expect(stillMissed(open)).toBe(true);
    expect([{ missed: 0 }, { closeReason: 'Paved over' }, { askedAgain: true }, { pestecStatus: 'Could not treat' }].map(change => stillMissed({ ...open, ...change }))).toEqual([false, false, false, false]);
  });
});
