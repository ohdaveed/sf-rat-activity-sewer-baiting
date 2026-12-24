import { describe, expect, it } from 'bun:test';
import { canAskAgain, missedPlaces, requestedPlaces, SOURCE_PLACE } from './request-again';

const place = (id: string, location: string, structureType = 'Catch basin') => ({ id, location, structureType });
const visit = (...rows: Array<[string, string, string?]>) => ({ visitType: 'Pulse baiting', locations: rows.map(([location, treated, structureType = 'Catch basin']) => ({ structureType, location, treated })) });
const three = [place('a', '1 Main St'), place('b', '2 Main St'), place('c', '3 Main St')];

describe('which places Pestec did not bait', () => {
  it('finds the places not baited', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Not baited'])])).toEqual({ count: 2, sure: ['b', 'c'], unsure: [] }));
  it('counts a place baited on a later visit as done', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Baited']), visit(['2 Main St', 'Baited'])])).toEqual({ count: 0, sure: [], unsure: [] }));
  it('does not guess when an address was retyped', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['Corner of Main', 'Baited'], ['Main, far end', 'Not baited'])])).toEqual({ count: 1, sure: [], unsure: ['b', 'c'] }));
  it('is sure of a place reported by its own address, when another was retyped', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['Corner of Main', 'Baited'], ['3 Main St', 'Not baited'])])).toEqual({ count: 1, sure: ['c'], unsure: [] }));
  it('still finds a missed place when Pestec baited an extra one', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Baited'], ['9 Extra St', 'Baited'])])).toEqual({ count: 1, sure: ['b'], unsure: [] }));
  it('takes a retyped address on a later visit as the place that was missed', () => expect(missedPlaces(three, [visit(['1 Main St', 'Baited'], ['2 Main St', 'Not baited'], ['3 Main St', 'Baited']), visit(['2 Main, by the school', 'Baited'])]).count).toBe(0));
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
    expect(requestedPlaces(request, [area('a'), area('b', { sentBefore: true }), area('c', { isRat: false }), area('d', { treatmentPoint: 'None' })])).toEqual([
      { id: SOURCE_PLACE, structureType: 'Sewer manhole', location: '5 Elm St, 94117' },
      { id: 'a', structureType: 'Catch basin', location: '1 Main St, near Oak St, 94110' },
    ]);
  });
  it('names no place for an area', () => expect(requestedPlaces({ sourceType: 'Area', locationOfSewer: '5 Elm St' }, [])).toEqual([]));
});
