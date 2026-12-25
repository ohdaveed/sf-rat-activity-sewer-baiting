import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findCrossStreet } from './cross-street.server';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const PIN = { latitude: 37.78, longitude: -122.41 };
/** Corners by how far north of the pin they are, in order. */
function corners(...streets: [string, string][]) {
  const rows = streets.map(([a, b], index) => ({ cnn: String(index), street_name_1: a, street_name_2: b, latitude: String(PIN.latitude + 0.0002 * (index + 1)), longitude: String(PIN.longitude) }));
  globalThis.fetch = (async () => new Response(JSON.stringify(rows))) as unknown as typeof fetch;
}
const crossOf = async (street: string) => (await findCrossStreet(PIN.latitude, PIN.longitude, street)).crossStreet;

describe('findCrossStreet', () => {
  it('takes the corner on the same street before a nearer one that only shares its name', async () => {
    corners(['LINCOLN BLVD', 'STOREY AVE'], ['LINCOLN WAY', '09TH AVE']);
    assert.equal(await crossOf('Lincoln Way'), '9th Ave');
  });
  it('keeps the other street when two streets at the corner share a name', async () => {
    corners(['03RD ST', '03RD AVE']);
    assert.equal(await crossOf('3rd Street'), '3rd Ave');
    assert.equal(await crossOf('3rd'), '3rd Ave');
  });
  it('still matches by name when the ending is missing or different', async () => {
    corners(['MARKET ST', '09TH ST']);
    assert.equal(await crossOf('Market'), '9th St');
  });
});
