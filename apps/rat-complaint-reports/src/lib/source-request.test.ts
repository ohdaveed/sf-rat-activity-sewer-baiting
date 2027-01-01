import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MapActivityAreaItem, MapPestecLocationItem } from './activity-map.types';
import type { LocationSummary } from './locations';
import { areaInstruction, canCoverTogether, findSources, initialLocation, mainPoint, recentlyBaited, sendKey, sourceBlock, sourceProblem, streetSpotAt, suggestedSources, supportByActivity, supportingCandidates, supportInReach, supportProblem, supportSummary, type SupportLink } from './source-request';

const center = { latitude: 37.79, longitude: -122.39 };
// 0.0005 degrees of latitude is about 182 feet.
const area = (id: string, over: Partial<MapActivityAreaItem> = {}) => ({
  id, kind: 'areas', dateDay: '2026-12-20', ...center, state: 'unsent', noActivityObserved: false, otherPestsOnly: false, treatmentPoint: '', ...over,
}) as MapActivityAreaItem;
const place = (id: string, over: Partial<LocationSummary> = {}): LocationSummary => ({
  id, locationId: id, legacyId: '', kind: 'Property', type: 'Private property', address: '100 Main St', crossStreet: '', zipCode: '94105', blockLot: '', ...center, ...over,
});
const bait = (dateDay: string, over: Partial<MapPestecLocationItem> = {}) => ({
  id: dateDay, kind: 'pestec', dateDay, treated: 'Baited', ...center, ...over,
}) as MapPestecLocationItem;

describe('initialLocation', () => {
  const nearby = { location: '100 Main St', zipCode: '94105' };
  const location = { ...center, address: nearby.location, zipCode: nearby.zipCode };

  it('requires a new pin for Somewhere else when opened from activity', () => {
    const draft = initialLocation('else', 'activity', center, nearby);
    assert.deepEqual(draft, { latitude: null, longitude: null, address: '', zipCode: '' });
    const source = { ...draft, type: 'Sewer manhole', crossStreet: '', exactSpot: 'NW corner' };
    assert.equal(sourceProblem({ source, supportingIds: ['activity'] }), 'Drop a pin on the source.');
  });

  it('keeps the activity pin for an area and the chosen map center for a new source', () => {
    assert.deepEqual(initialLocation('area', 'activity', center, nearby), location);
    assert.deepEqual(initialLocation('else', undefined, center, nearby), location);
  });
});

describe('suggestedSources', () => {
  it('offers anything Pestec can treat, nearest first', () => {
    const areas = [
      area('far', { treatmentPoint: 'Sewer manhole', latitude: 37.7905 }), area('near', { treatmentPoint: 'Sewer manhole' }),
      area('burrow', { treatmentPoint: 'Burrow', latitude: 37.7902 }), area('n', { treatmentPoint: 'None' }),
    ];
    assert.deepEqual(suggestedSources(areas, center, 300).map(item => item.id), ['near', 'burrow', 'far']);
    assert.deepEqual(suggestedSources(areas, center, 150).map(item => item.id), ['near', 'burrow']);
  });
  it('leaves out one another request covers', () => {
    assert.deepEqual(suggestedSources([area('done', { treatmentPoint: 'Sewer manhole', coveredBy: { id: 'r1', requestNumber: 'SBR-1' } })], center, 300), []);
  });
  it('leaves out one that is already on a request', () => {
    assert.deepEqual(suggestedSources([area('sent', { treatmentPoint: 'Sewer manhole', state: 'sent' })], center, 300), []);
  });
  it('leaves out one without rats, such as a basin with larvae', () => {
    assert.deepEqual(suggestedSources([area('larvae', { treatmentPoint: 'Sewer manhole', otherPestsOnly: true })], center, 300), []);
  });
});

describe('a catch basin logged before Pestec\'s baiting moved to manholes', () => {
  const basin = area('old', { treatmentPoint: 'Catch basin', locationRecordId: 'l1' });
  it('cannot start a request', () => {
    assert.deepEqual(suggestedSources([basin], center, 300), []);
    assert.deepEqual(findSources([basin], null), []);
  });
  it('says why, and sends the supervisor to Review', () => {
    assert.deepEqual(sourceBlock(basin), { reason: 'Pestec baits sewer manholes and tree well burrows, not catch basins.', fix: 'Change what to treat in Review' });
  });
  it('still counts as supporting activity', () => {
    assert.deepEqual(supportingCandidates([basin], center, { feet: 300, range: '90', today: '2026-12-21' }).map(item => item.id), ['old']);
  });
  it('is not a kind of source to place on the map', () => {
    assert.match(sourceProblem({ source: { type: 'Catch basin', ...center, address: '1 A St', crossStreet: '', exactSpot: 'NW corner' }, supportingIds: ['a'] }), /sewer manhole, tree well burrow or area/);
  });
});

describe('findSources', () => {
  const manhole = (id: string, over: Partial<MapActivityAreaItem> = {}) => area(id, { treatmentPoint: 'Sewer manhole', location: '', crossStreet: '', zipCode: '', complaintId: '', locationId: '', ...over });
  it('finds activity across the city, nearest first', () => {
    const areas = [manhole('across town', { latitude: 37.72 }), manhole('here')];
    assert.deepEqual(findSources(areas, center).map(item => item.id), ['here', 'across town']);
  });
  it('lists the newest first when there is no pin', () => {
    const areas = [manhole('old', { dateDay: '2026-11-01' }), manhole('new', { dateDay: '2026-12-19' })];
    assert.deepEqual(findSources(areas, null).map(item => item.id), ['new', 'old']);
  });
  it('leaves out what a request cannot start from, with or without a pin on the page', () => {
    const areas = [manhole('sent', { state: 'sent' }), manhole('none', { treatmentPoint: 'None' }), manhole('no pin', { latitude: null }), manhole('larvae', { otherPestsOnly: true }), manhole('covered', { coveredBy: { id: 'r1', requestNumber: 'SBR-1' } })];
    assert.deepEqual(findSources(areas, center), []);
    assert.deepEqual(findSources(areas, null), []);
  });
  it('matches every word against the address, cross street, ZIP, Complaint ID and what to treat', () => {
    const areas = [
      manhole('a', { location: '1455 Golden Gate Ave', crossStreet: 'Steiner St', zipCode: '94115', complaintId: '9-108001' }),
      manhole('b', { location: '20 Golden Gate Ave', treatmentPoint: 'Burrow' }),
    ];
    const ids = (search: string) => findSources(areas, null, search).map(item => item.id);
    assert.deepEqual(ids('golden gate'), ['a', 'b']);
    assert.deepEqual(ids(' STEINER  golden '), ['a']);
    assert.deepEqual(ids('94115'), ['a']);
    assert.deepEqual(ids('108001'), ['a']);
    assert.deepEqual(ids('burrow'), ['b']);
    assert.deepEqual(ids('valencia'), []);
  });
});

describe('sourceBlock', () => {
  const manhole = (over: Partial<MapActivityAreaItem> = {}) => area('a', { treatmentPoint: 'Sewer manhole', locationRecordId: 'l1', ...over });
  const reason = (over: Partial<MapActivityAreaItem>) => sourceBlock(manhole(over))?.reason;
  it('lets activity that can be sent through', () => assert.equal(sourceBlock(manhole()), null));
  it('says why the rest cannot be sent', () => {
    assert.match(reason({ noActivityObserved: true })!, /No activity was found/);
    assert.match(reason({ otherPestsOnly: true })!, /no rats or mice/);
    assert.equal(reason({ coveredBy: { id: 'r1', requestNumber: 'SBR-1' } }), 'SBR-1 already covers it.');
    assert.equal(reason({ state: 'sent', requestNumber: '' }), 'It is already on a baiting request.');
    assert.match(reason({ treatmentPoint: 'None' })!, /nothing for Pestec to treat/);
    assert.match(reason({ latitude: null })!, /no pin/);
  });
  it('points to Review for what Review can fix', () => {
    assert.equal(sourceBlock(manhole({ locationRecordId: '' }))?.fix, 'Choose its location in Review');
    assert.equal(sourceBlock(manhole({ treatmentPoint: '' }))?.fix, 'Choose what to treat in Review');
  });
});

describe('supportInReach', () => {
  it('drops ticks more than a quarter mile from the source and keeps ones the map no longer has', () => {
    const areas = [area('near'), area('far', { latitude: 37.80 })];
    assert.deepEqual(supportInReach(['near', 'far', 'gone'], areas, center), ['near', 'gone']);
  });
});

describe('supportingCandidates', () => {
  const options = { feet: 300, range: '90' as const, today: '2026-12-22', sourceId: 'source' };
  it('drops the source, "none found", no pin, too far and too old', () => {
    const areas = [
      area('source'), area('ok'), area('none', { noActivityObserved: true }), area('mosquitoes', { otherPestsOnly: true }), area('nopin', { latitude: null }),
      area('far', { latitude: 37.792 }), area('old', { dateDay: '2026-01-01' }),
    ];
    assert.deepEqual(supportingCandidates(areas, center, options).map(item => item.id), ['ok']);
    assert.deepEqual(supportingCandidates(areas, center, { ...options, range: 'all' }).map(item => item.id), ['ok', 'old']);
  });
  it('keeps activity that was already sent', () => {
    assert.equal(supportingCandidates([area('sent', { state: 'sent' })], center, options).length, 1);
  });
});

describe('supportSummary', () => {
  const item = (locationRecordId: string, activityLevel: string, location = '') => ({ locationRecordId, activityLevel, location });
  it('counts activities and distinct locations', () => {
    assert.equal(supportSummary([item('L1', 'Low'), item('L1', 'High'), item('L2', 'Moderate')]), 'Supported by 3 activities at 2 locations, highest level High');
    assert.equal(supportSummary([item('L1', '')]), 'Supported by 1 activity at 1 location');
    assert.equal(supportSummary([]), '');
  });
  it('uses the address when activity has no location yet', () => {
    assert.equal(supportSummary([item('', 'Low', '100 Main Street'), item('', 'Low', '100 MAIN ST'), item('', 'Low', '7 Oak St')]), 'Supported by 3 activities at 2 locations, highest level Low');
  });
});

describe('streetSpotAt', () => {
  it('finds a street spot within 25 feet, never a property', () => {
    assert.equal(streetSpotAt(center, [place('p'), place('s', { kind: 'Street spot' })])?.id, 's');
    assert.equal(streetSpotAt(center, [place('s', { kind: 'Street spot', latitude: 37.7905 })]), null);
  });
});

describe('sourceProblem', () => {
  const pin = { type: 'Sewer manhole', latitude: 37.79, longitude: -122.39, address: '100 Main St', crossStreet: '', exactSpot: 'NW corner' };
  const problem = (over: Partial<Omit<typeof pin, 'latitude'>> & { latitude?: number | null }, supportingIds = ['a']) => sourceProblem({ source: { ...pin, ...over }, supportingIds });
  it('says what is missing', () => {
    assert.equal(sourceProblem({ source: null, supportingIds: [] }), 'Choose what Pestec should treat.');
    assert.equal(problem({ type: 'None' }), 'Say whether this is a sewer manhole, tree well burrow or area.');
    assert.equal(problem({ latitude: null }), 'Drop a pin on the source.');
    assert.equal(problem({ address: ' ' }), 'Enter the nearest address.');
    assert.equal(problem({ exactSpot: '' }), 'Say where exactly, such as "NW corner".');
    assert.equal(problem({}, []), 'Tick at least one activity that supports this request.');
    assert.equal(problem({}), '');
  });
  it('asks an area for its intersection instead of an exact spot', () => {
    assert.equal(problem({ type: 'Area', exactSpot: '' }), 'Enter the nearest intersection.');
    assert.equal(problem({ type: 'Area', exactSpot: '', crossStreet: '16th St & Mission St' }), '');
  });
  it('needs no supporting activity when the source was logged', () => {
    assert.equal(sourceProblem({ source: { activityId: 'x' }, supportingIds: [] }), '');
  });
});

describe('recentlyBaited', () => {
  it('gives the latest baiting in the last 30 days', () => {
    assert.equal(recentlyBaited([bait('2026-11-30'), bait('2026-12-03')], center, 25, '2026-12-22'), '2026-12-03');
  });
  it('ignores older, unbaited and distant treatments', () => {
    const treatments = [bait('2026-11-01'), bait('2026-12-10', { treated: 'Not baited' }), bait('2026-12-11', { latitude: 37.7905 })];
    assert.equal(recentlyBaited(treatments, center, 25, '2026-12-22'), '');
    assert.equal(recentlyBaited(treatments, center, 250, '2026-12-22'), '2026-12-11');
  });
});

describe('supportProblem', () => {
  const found = (id: string, over: object = {}) => ({ id, ...center, noActivity: false, pests: ['Rats'], signs: [], otherActivity: '', ...over });
  const moved = 'Some of the supporting activity was moved or removed. Go back and check it again.';
  it('accepts activity within a quarter mile', () => {
    assert.equal(supportProblem([], [], center), '');
    assert.equal(supportProblem(['a', 'b'], [found('a'), found('b', { latitude: 37.7935 })], center), '');
  });
  it('refuses activity that is gone, empty or too far away', () => {
    assert.equal(supportProblem(['a', 'b'], [found('a')], center), moved);
    assert.equal(supportProblem(['a'], [found('a', { noActivity: true })], center), moved);
    assert.equal(supportProblem(['a'], [found('a', { pests: ['Mosquitoes'] })], center), moved);
    assert.equal(supportProblem(['a'], [found('a', { latitude: 37.795 })], center), 'Some of the supporting activity is too far from the source.');
    assert.equal(supportProblem(['a'], [found('a', { latitude: null })], center), 'Some of the supporting activity is too far from the source.');
  });
  it('takes up to 100', () => {
    const ids = Array.from({ length: 101 }, (_, index) => `a${index}`);
    assert.equal(supportProblem(ids, ids.map(id => found(id)), center), 'Choose up to 100 supporting activities.');
    assert.equal(supportProblem(ids.slice(1), ids.map(id => found(id)), center), '');
  });
});

describe('mainPoint', () => {
  const home = { latitude: 37.7, longitude: -122.4 };
  const spot = (treatmentPoint: string, latitude: number | null = 37.79) => ({ treatmentPoint, latitude, longitude: latitude === null ? null : -122.39 });
  it('is the pin of the only place to treat', () => {
    assert.deepEqual(mainPoint(home, [spot('Catch basin'), spot('None', 37.8)]), center);
  });
  it('is the location when there are several, none, or no pin', () => {
    assert.equal(mainPoint(home, [spot('Catch basin'), spot('Burrow')]), home);
    assert.equal(mainPoint(home, [spot('None')]), home);
    assert.equal(mainPoint(home, [spot('Catch basin', null)]), home);
    assert.equal(mainPoint(null, []), null);
  });
});

describe('areaInstruction', () => {
  it('names the area to search', () => {
    assert.equal(areaInstruction({ sourceType: 'Area', areaFeet: 150, crossStreet: '16th St & Mission St' }), 'Check sewer manholes within 150 feet of 16th St & Mission St. Add a card for each one you check.');
    assert.equal(areaInstruction({ sourceType: 'Area', areaFeet: null, crossStreet: '', locationOfSewer: '100 Main St' }), 'Check sewer manholes within 150 feet of 100 Main St. Add a card for each one you check.');
    assert.equal(areaInstruction({ sourceType: 'Catch basin' }), '');
  });
});

describe('supportByActivity', () => {
  const link = (id: string, over: Partial<SupportLink> = {}): SupportLink => ({
    id, requestNumber: `SBR-${id}`, supportingIds: ['a'], coveredIds: ['a'], sent: true, pestecStatus: 'Awaiting Pestec', baited: false, ...over,
  });
  const cover = (...links: SupportLink[]) => supportByActivity(links).get('a')?.coveredBy?.id ?? null;
  it('lists every request an activity supports', () => {
    const found = supportByActivity([link('1', { supportingIds: ['a', 'b'], coveredIds: [] }), link('2', { coveredIds: [] })]);
    assert.deepEqual(found.get('a'), { supports: [{ id: '1', requestNumber: 'SBR-1' }, { id: '2', requestNumber: 'SBR-2' }], coveredBy: null });
    assert.equal(found.get('b')?.supports.length, 1);
  });
  it('covers activity while Pestec has the request or has treated it', () => {
    for (const pestecStatus of ['Awaiting Pestec', 'Responded', 'Treated']) assert.equal(cover(link('1', { pestecStatus })), '1');
    assert.equal(cover(link('1', { pestecStatus: 'Closed', baited: true })), '1');
  });
  it('puts activity back when nothing was treated', () => {
    assert.equal(cover(link('1', { pestecStatus: 'Could not treat' })), null);
    assert.equal(cover(link('1', { pestecStatus: 'Closed' })), null);
    assert.equal(cover(link('1', { sent: false })), null);
  });
  it('keeps it covered when another request treated it', () => {
    assert.equal(cover(link('1', { pestecStatus: 'Could not treat' }), link('2', { pestecStatus: 'Treated' })), '2');
  });
});

describe('canCoverTogether', () => {
  it('leaves out tree well burrows, which need their own treatment', () => {
    assert.deepEqual(canCoverTogether([{ id: 'a', treatmentPoint: 'Sewer manhole' }, { id: 'b', treatmentPoint: 'Burrow' }, { id: 'c', treatmentPoint: '' }]), ['a', 'c']);
  });
});

describe('sendKey', () => {
  let made = 0;
  const make = () => `key-${++made}`;
  it('keeps the key when the same request is sent again, so it is never sent twice', () => {
    const first = sendKey(null, { source: 'a', message: '' }, make);
    assert.equal(sendKey(first, { source: 'a', message: '' }, make).key, first.key);
  });
  it('makes a new key once the request changed, so an edit is never reported as the first one', () => {
    const first = sendKey(null, { source: 'a', message: '' }, make);
    assert.notEqual(sendKey(first, { source: 'b', message: '' }, make).key, first.key);
    assert.notEqual(sendKey(first, { source: 'a', message: 'Behind the gate' }, make).key, first.key);
  });
});
