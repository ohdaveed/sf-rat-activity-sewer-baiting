import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LocationSummary } from './locations';
import type { RepeatBasin } from './repeat-basins';
import { bulkFailed, bulkSummary, closestMatchFirst, isDemoText, matchesSeverity, openingTab, quickMatch, repeatMarks, REVIEW_SEVERITIES, severityCounts } from './review-board';

describe('openingTab', () => {
  const none = { cameForUnplaced: false, ready: 0, needsLocation: 0 };
  it('opens Ready to send unless something else is asked for', () => {
    assert.equal(openingTab({ ...none, ready: 2, needsLocation: 5 }), 'ready');
    assert.equal(openingTab(none), 'ready');
  });
  it('opens the tab named in the link', () => {
    assert.equal(openingTab({ ...none, tab: 'repeats', hash: 'treatment-failures', ready: 3 }), 'repeats');
  });
  it('keeps old links to a heading working', () => {
    assert.equal(openingTab({ ...none, hash: 'treatment-failures', ready: 3 }), 'failures');
    assert.equal(openingTab({ ...none, hash: '#repeat-basins' }), 'repeats');
    assert.equal(openingTab({ ...none, hash: 'something-else', ready: 1 }), 'ready');
  });
  it('opens Needs a location for a pin that has none, or when nothing is ready', () => {
    assert.equal(openingTab({ ...none, cameForUnplaced: true, ready: 4 }), 'location');
    assert.equal(openingTab({ ...none, needsLocation: 8 }), 'location');
  });
});

describe('isDemoText', () => {
  it('finds records made for the demo', () => {
    for (const text of ['DEMO 27 - Ocean Ave and Capitol Ave', 'TEST 1 catch basin, please ignore', 'TEST DEMO 3 - Mission St', 'DEMO-SBR-2026-00012', ' demo 4']) {
      assert.equal(isDemoText(text), true, text);
    }
    assert.equal(isDemoText('', null, 'DEMO-SBR-2026-00001'), true);
  });
  it('leaves real records alone', () => {
    for (const text of ['49 Sanchez Street', 'SBR-2026-00016', 'Testa Alley', 'Demonstration Garden, 100 Main St', '100 Test Track Rd', '']) {
      assert.equal(isDemoText(text), false, text);
    }
    assert.equal(isDemoText(null, undefined), false);
  });
});

const place = (id: string, over: Partial<LocationSummary> = {}): LocationSummary => ({
  id, locationId: id.toUpperCase(), legacyId: '', kind: 'Property', type: 'Private property', address: '100 Main St', crossStreet: '', zipCode: '94105', blockLot: '', latitude: 37.79, longitude: -122.39, ...over,
});
// About 36 feet of latitude.
const STEP = 0.0001;

describe('quickMatch', () => {
  const pin = { latitude: 37.79, longitude: -122.39, location: '102 Main St', treatmentPoint: 'Burrow' };
  it('offers the nearest location of the same kind', () => {
    const match = quickMatch(pin, [place('far', { latitude: 37.79 + 2 * STEP }), place('near', { latitude: 37.79 + STEP })]);
    assert.equal(match?.id, 'near');
    assert.ok(match!.feet > 30 && match!.feet < 45);
  });
  it('never offers the property beside a catch basin', () => {
    const drain = { ...pin, treatmentPoint: 'Catch basin' };
    assert.equal(quickMatch(drain, [place('house')]), null);
    assert.equal(quickMatch(drain, [place('house'), place('corner', { kind: 'Street spot', latitude: 37.79 + STEP })])?.id, 'corner');
  });
  it('offers nothing when the nearest one is too far or the pin has no coordinates', () => {
    assert.equal(quickMatch(pin, [place('block-away', { latitude: 37.79 + 5 * STEP })]), null);
    assert.equal(quickMatch({ ...pin, latitude: null, longitude: null }, [place('here')]), null);
  });
});

describe('closestMatchFirst', () => {
  it('puts the closest first and keeps the rest in order', () => {
    const feet: Record<string, number | null> = { a: null, b: 80, c: 10, d: null, e: 80 };
    assert.deepEqual(closestMatchFirst(['a', 'b', 'c', 'd', 'e'], pin => feet[pin]), ['c', 'b', 'e', 'a', 'd']);
  });
});

describe('repeatMarks', () => {
  const basin = (confirmed: boolean, times: number, ...ids: string[]) => ({ confirmed, times, sightings: ids.map(activityId => ({ activityId })) }) as unknown as RepeatBasin;
  it('marks every sighting, and a confirmed repeat wins', () => {
    const marks = repeatMarks([basin(false, 4, 'a', 'b'), basin(true, 2, 'a'), basin(true, 3, 'a', 'c')]);
    assert.deepEqual(marks.get('a'), { times: 3, confirmed: true });
    assert.deepEqual(marks.get('b'), { times: 4, confirmed: false });
    assert.deepEqual(marks.get('c'), { times: 3, confirmed: true });
    assert.equal(marks.has('d'), false);
  });
});

describe('bulkSummary', () => {
  it('says when everything went out', () => {
    assert.deepEqual(bulkSummary(['sent', 'sent', 'already_sent']), { tone: 'success', lines: ['3 reports sent to Pestec.'] });
  });
  it('says nothing reached Pestec in test mode', () => {
    const { tone, lines } = bulkSummary(['test_inbox']);
    assert.equal(tone, 'success');
    assert.match(lines[0], /^1 report went to the test address, not to Pestec\. Test mode is on, so it still shows as waiting\.$/);
  });
  it('lists what failed and what was never tried', () => {
    const { tone, lines } = bulkSummary(['sent', 'send_failed', 'error', 'sent_not_saved'], 2);
    assert.equal(tone, 'warning');
    assert.equal(lines.length, 4);
    assert.match(lines[0], /^1 report sent/);
    assert.match(lines[1], /^1 report reached Pestec but still shows as waiting/);
    assert.match(lines[2], /^2 reports didn’t send\. They are still ticked/);
    assert.match(lines[3], /^2 reports not tried/);
  });
  it('is an error when nothing could go out', () => {
    assert.equal(bulkSummary(['send_failed']).tone, 'error');
    const stopped = bulkSummary(['no_recipient'], 4);
    assert.equal(stopped.tone, 'error');
    assert.match(stopped.lines[0], /no Pestec email is saved/);
  });
  it('keeps failed notices ticked', () => {
    assert.deepEqual((['sent', 'already_sent', 'test_inbox', 'sent_not_saved', 'send_failed', 'error', 'no_recipient'] as const).map(bulkFailed), [false, false, false, false, true, true, true]);
  });
});

describe('matchesSeverity', () => {
  it('matches all severities when filter is all', () => {
    assert.equal(matchesSeverity([], 'all'), true);
    assert.equal(matchesSeverity(['Low', null], 'all'), true);
  });
  it('matches the highest activity level at a location', () => {
    assert.equal(matchesSeverity(['Low', 'High'], 'High'), true);
    assert.equal(matchesSeverity(['Low', 'High'], 'Moderate'), false);
    assert.equal(matchesSeverity(['Low', 'Moderate'], 'Moderate'), true);
  });
});

describe('severityCounts', () => {
  const locations = [['Low', 'High'], ['High'], ['Moderate', 'Low'], ['Low'], [null], []];
  it('counts locations by their highest level, so a location is in one level only', () => {
    // Low and unrated locations have no chip of their own. They are only in All.
    assert.deepEqual(severityCounts(locations), { all: 6, High: 2, Moderate: 1 });
  });
  it('always equals the number of rows each chip lists', () => {
    const counts = severityCounts(locations);
    for (const option of REVIEW_SEVERITIES) assert.equal(counts[option], locations.filter(levels => matchesSeverity(levels, option)).length);
  });
  it('is zero for every level when nothing is waiting', () => {
    assert.deepEqual(severityCounts([]), { all: 0, High: 0, Moderate: 0 });
  });
});
