import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadManholeHistory } from './manhole-history.server';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Answers each city list by its id. A list that is left out answers with an error. */
function mockCity(answers: Record<string, unknown[]>) {
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = decodeURIComponent(String(input)).replace(/\+/g, ' ');
    calls.push(url);
    if (url.includes('max(serviced_date)')) return new Response(JSON.stringify([{ newest: '2026-07-27T00:00:00.000' }]));
    const key = Object.keys(answers).find(part => url.includes(part));
    return key ? new Response(JSON.stringify(answers[key])) : new Response('', { status: 503 });
  }) as typeof fetch;
  return calls;
}
const visit = (day: string, placed: string, eaten: string, more = {}) => ({ cnn: '26944000', bait_applied: 'Take Down II', blocks_applied: placed, blocks_consumed: eaten, serviced_date: `${day}T00:00:00.000`, ...more });
const point = { type: 'Point', coordinates: [-122.45, 37.78] };

describe('a manhole’s past baiting', () => {
  it('lists visits and names the corner', async () => {
    const calls = mockCity({
      'pyt2-uhqw': [visit('2025-05-13', '12', '6', { point }), visit('2025-03-03', '6', '0', { point })],
      'jfxm-zeee': [{ street_name_1: 'SPRUCE ST', street_name_2: 'MAYFAIR DR', latitude: '37.7857', longitude: '-122.4532' }, { street_name_1: 'MAYFAIR DR', street_name_2: 'SPRUCE ST', latitude: '37.7857', longitude: '-122.4532' }],
    });
    const found = await loadManholeHistory('13160');
    assert.deepEqual(found, {
      nodeId: '13160', street: 'Spruce St & Mayfair Dr', spot: 'corner', latitude: 37.7857, longitude: -122.4532, recordsThrough: '2026-07-27',
      visits: [{ day: '2025-05-13', bait: 'Take Down II', placed: 12, eaten: 6 }, { day: '2025-03-03', bait: 'Take Down II', placed: 6, eaten: 0 }],
    });
    assert.ok(calls.some(url => url.includes("node_id='13160'")));
  });

  it('uses the middle of the block when the city gives no point, and the parts of a block that was split', async () => {
    const side = (cnn: string, name: string, latitude: string) => ({ cnn, mid_block_address: name, latitude, longitude: '-122.4' });
    mockCity({ 'pyt2-uhqw': [visit('2025-05-13', '6', '0', { cnn: '8175000' })], 'iqyu-pwpr': [side('8175000', '500 Block of LAUREL ST', '37.70'), side('8175000', '500 Block of LAUREL ST', '37.72'), side('8175001', '900 Block of OTHER ST', '37.9')] });
    const whole = await loadManholeHistory('13175');
    assert.deepEqual([whole.street, whole.spot, whole.latitude?.toFixed(2)], ['500 block of Laurel St', 'block', '37.71']);
    const calls = mockCity({ 'pyt2-uhqw': [visit('2020-05-13', '6', '0', { cnn: '1414000' })], 'iqyu-pwpr': [side('1414001', '1800 Block of 25TH ST', '37.75'), side('1414002', '1900 Block of 25TH ST', '37.75')] });
    assert.equal((await loadManholeHistory('1')).street, '1800 block of 25th St or 1900 block of 25th St');
    assert.ok(calls.some(url => url.includes("'1414001'")));
  });

  it('shows a visit the city lists twice only once', async () => {
    mockCity({ 'pyt2-uhqw': [visit('2025-05-13', '6', '0'), visit('2025-05-13', '6', '0'), visit('2025-05-13', '0', '6')], 'iqyu-pwpr': [] });
    assert.equal((await loadManholeHistory('13175')).visits.length, 2);
  });

  it('tells "no records" apart from a city site that didn’t answer', async () => {
    mockCity({ 'pyt2-uhqw': [] });
    assert.deepEqual((await loadManholeHistory('296807')).visits, []);
    mockCity({});
    await assert.rejects(loadManholeHistory('296807'), /didn’t answer/);
  });

  it('still lists the visits when only the street can’t be found', async () => {
    mockCity({ 'pyt2-uhqw': [visit('2025-05-13', '6', '0', { point })] });
    const found = await loadManholeHistory('13160');
    assert.deepEqual([found.visits.length, found.street, found.latitude], [1, '', null]);
  });
});
