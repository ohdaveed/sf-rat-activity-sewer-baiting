import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formLocation, pestecStatusFor, type ReportedVisit } from './pestec-status';

const A = { structureType: 'Catch basin', location: '100 Main St' };
const B = { structureType: 'Catch basin', location: '200 Main St' };
const C = { structureType: 'Sewer manhole', location: '300 Main St' };
const visit = (rows: Array<[{ structureType: string; location: string }, string]>, visitType = 'Initial baiting'): ReportedVisit =>
  ({ visitType, locations: rows.map(([point, treated]) => ({ ...point, treated })) });
const status = (visits: ReportedVisit[], points = [A, B, C], current: string | null = 'Awaiting Pestec') => pestecStatusFor({ current, points, visits });

describe('pestecStatusFor', () => {
  it('stays open until every point is reported', () => {
    assert.equal(status([visit([[A, 'Baited']])]), 'Responded');
    assert.equal(status([visit([[A, 'Baited']]), visit([[B, 'Baited'], [C, 'Not baited']])]), 'Treated');
  });
  it('is Could not treat only when nothing was baited', () => {
    assert.equal(status([visit([[A, 'Not baited'], [B, 'Not baited'], [C, 'Not baited']])]), 'Could not treat');
    assert.equal(status([visit([[A, 'Not baited']])]), 'Responded');
  });
  it('does not count repeat visits to one point as several points', () => {
    const again = visit([[A, 'Baited']], 'Pulse baiting');
    assert.equal(status([again, again, again], [A, B]), 'Responded');
  });
  it('does not treat an inspection-only visit as an attempt', () => {
    assert.equal(status([visit([[A, 'Not baited'], [B, 'Not baited'], [C, 'Not baited']], 'Inspection only')]), 'Responded');
  });
  it('reopens when a correction removes the baiting', () => {
    assert.equal(status([visit([[A, 'Not baited']])], [A], 'Treated'), 'Could not treat');
    assert.equal(status([visit([[A, 'Baited']])], [A, B], 'Treated'), 'Responded');
  });
  it('counts two points at one address separately', () => {
    assert.equal(status([visit([[A, 'Baited']])], [A, A]), 'Responded');
    assert.equal(status([visit([[A, 'Baited'], [A, 'Baited']])], [A, A]), 'Treated');
  });
  it('accepts a retyped address of the same type, but not another type', () => {
    assert.equal(status([visit([[{ ...A, location: 'Main & 1st' }, 'Baited']])], [A]), 'Treated');
    assert.equal(status([visit([[{ ...A, location: '100 MAIN ST.' }, 'Baited']])], [A]), 'Treated');
    assert.equal(status([visit([[C, 'Baited']])], [A]), 'Responded');
  });
  it('does not let an extra visit to a reported point stand in for a missing one', () => {
    assert.equal(status([visit([[A, 'Baited']]), visit([[A, 'Baited'], [C, 'Baited']])]), 'Responded');
  });
  it('finishes on any report when the request lists no points', () => {
    assert.equal(status([visit([[A, 'Baited']])], []), 'Treated');
  });
  describe('two basins at one address, told apart by the exact spot', () => {
    const NW = { ...A, formLocation: '100 Main St — NW corner' };
    const SE = { ...A, formLocation: '100 Main St — SE corner' };
    const row = (point: typeof NW) => ({ structureType: point.structureType, location: point.formLocation });
    it('is Treated once each was reported, on one visit or two', () => {
      assert.equal(status([visit([[row(NW), 'Baited']]), visit([[row(SE), 'Baited']])], [NW, SE]), 'Treated');
      assert.equal(status([visit([[row(NW), 'Baited'], [row(SE), 'Not baited']])], [NW, SE]), 'Treated');
    });
    it('stays open when the same one was reported twice', () => {
      assert.equal(status([visit([[row(NW), 'Baited']]), visit([[row(NW), 'Baited']])], [NW, SE]), 'Responded');
    });
    it('still takes rows with only the address', () => {
      assert.equal(status([visit([[A, 'Baited'], [A, 'Baited']])], [NW, SE]), 'Treated');
      assert.equal(status([visit([[A, 'Baited']])], [NW, SE]), 'Responded');
      assert.equal(status([visit([[A, 'Baited']]), visit([[B, 'Baited']])], [NW, { ...B, formLocation: '200 Main St — alley' }]), 'Treated');
    });
  });
  it('leaves Closed alone, and changes nothing before the first report', () => {
    assert.equal(status([visit([[A, 'Baited']])], [A], 'Closed'), 'Closed');
    assert.equal(status([], [A], null), 'Awaiting Pestec');
  });
});

describe('an area request, which names no points', () => {
  it('is finished once one place is reported', () => {
    assert.equal(status([visit([[A, 'Baited']])], []), 'Treated');
    assert.equal(status([visit([[A, 'Not baited']])], []), 'Could not treat');
  });
});

describe('the address on a card of Pestec’s form', () => {
  const request = { location: '5 Elm St', crossStreet: 'Oak St', zipCode: '94117' };
  it('adds the exact spot, takes out GPS, and falls back to the request’s address', () => {
    assert.equal(formLocation({ location: '1 Main St, 94110', exactSpot: 'NW corner' }, request), '1 Main St, 94110 — NW corner');
    assert.equal(formLocation({ location: '1 Main St NW corner', exactSpot: 'NW corner' }, request), '1 Main St NW corner');
    assert.equal(formLocation({ location: 'GPS: 37.76, -122.42', exactSpot: '' }, request), '5 Elm St, near Oak St, 94117');
  });
});
