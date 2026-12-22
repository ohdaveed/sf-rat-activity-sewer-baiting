import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatBlockLot, parseStreetAddress, resolveSfLocation } from './sf-location.server';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const EAS = 'ramy-di5m';
const INTERSECTIONS = 'jfxm-zeee';
const PARCELS = 'sfplanninggis.org';

/** Answers each city service by URL and records what was asked. */
function mockCity(answers: Record<string, unknown>) {
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = decodeURIComponent(String(input)).replace(/\+/g, ' ');
    calls.push(url);
    const key = Object.keys(answers).find(part => url.includes(part));
    return new Response(JSON.stringify(key ? answers[key] : []));
  }) as typeof fetch;
  return calls;
}

const corner = (cnn: string, a: string, b: string, latitude: string, longitude: string) =>
  ({ cnn, street_name_1: a, street_name_2: b, latitude, longitude });
const parcel = { features: [{
  attributes: { block_num: '3776', lot_num: '115' },
  geometry: { rings: [[[-122.396, 37.781], [-122.395, 37.781], [-122.395, 37.782], [-122.396, 37.782], [-122.396, 37.781]]] },
}] };
const thirdSt = { address: '500 03RD ST', street_full_street_name: '03RD ST', zip_code: '94107', parcel_number: '3776115', latitude: '37.7811', longitude: '-122.3958' };
const thirdAve = { address: '500 03RD AVE', street_full_street_name: '03RD AVE', zip_code: '94118', parcel_number: '1547020', latitude: '37.7790', longitude: '-122.4610' };
const corners = [corner('1', '03RD ST', 'BRYANT ST', '37.7812', '-122.3957')];

describe('parseStreetAddress', () => {
  it('drops the city, ZIP and unit', () => {
    assert.deepEqual(parseStreetAddress('884 47th Ave Apt 3, San Francisco, CA 94121'), { number: '884', street: '47th Ave' });
    assert.deepEqual(parseStreetAddress('123-125 Main St #4'), { number: '123', street: 'Main St' });
    assert.equal(parseStreetAddress('Market St & 2nd St'), null);
  });
});

describe('formatBlockLot', () => {
  it('matches the block/lot format used by manual entry', () => {
    assert.equal(formatBlockLot('0811001'), '0811/001');
    assert.equal(formatBlockLot('0026T045A'), '0026T/045A');
    assert.equal(formatBlockLot('0811/001'), '0811/001');
  });
});

describe('resolveSfLocation', () => {
  it('finds 1st-9th streets, which the city stores with a leading zero', async () => {
    const calls = mockCity({ [EAS]: [thirdSt], [INTERSECTIONS]: corners });
    const found = await resolveSfLocation({ address: '500 3rd Street' });
    assert.ok(calls[0]?.includes("'03RD%'"), calls[0]);
    assert.equal(found?.crossStreet, 'Bryant St');
    assert.equal(found?.blockLot, '3776/115');
    assert.equal(found?.zipCode, '94107');
  });

  it('never confuses an avenue with the street of the same number', async () => {
    mockCity({ [EAS]: [thirdAve, thirdSt], [INTERSECTIONS]: corners });
    assert.equal((await resolveSfLocation({ address: '500 3rd St' }))?.blockLot, '3776/115');
    assert.equal(await resolveSfLocation({ address: '500 3rd' }), null);
    assert.equal((await resolveSfLocation({ address: '500 3rd', zipCode: '94107' }))?.blockLot, '3776/115');
  });

  it('uses the parcel map when the address has no parcel number', async () => {
    mockCity({ [EAS]: [{ ...thirdSt, parcel_number: undefined }], [INTERSECTIONS]: corners, [PARCELS]: parcel });
    assert.equal((await resolveSfLocation({ address: '500 3rd St' }))?.blockLot, '3776/115');
  });

  it('fills details for a row that already has a pin, without moving the pin', async () => {
    const calls = mockCity({ [INTERSECTIONS]: corners, [PARCELS]: parcel });
    const found = await resolveSfLocation({ address: '500 3rd St', latitude: 37.7815, longitude: -122.3955 });
    assert.deepEqual([found?.latitude, found?.longitude], [37.7815, -122.3955]);
    assert.equal(found?.crossStreet, 'Bryant St');
    assert.equal(found?.blockLot, '3776/115');
    assert.ok(!calls.some(url => url.includes(EAS)));
  });

  it('keeps values that came with the import', async () => {
    mockCity({ [EAS]: [thirdSt], [INTERSECTIONS]: corners });
    const found = await resolveSfLocation({ address: '500 3rd St', crossStreet: 'Brannan St', blockLot: '1/2' });
    assert.equal(found?.crossStreet, 'Brannan St');
    assert.equal(found?.blockLot, '1/2');
  });

  it('pins an intersection only on a real match and leaves block/lot blank', async () => {
    mockCity({ [INTERSECTIONS]: [corner('9', '23RD ST', 'MISSION ST', '37.7537', '-122.4187'), corner('8', '03RD ST', 'MISSION ST', '37.7862', '-122.4018')] });
    const found = await resolveSfLocation({ address: 'Mission & 3rd' });
    assert.equal(found?.latitude, 37.7862);
    assert.equal(found?.crossStreet, '3rd');
    assert.equal(found?.blockLot, undefined);
    assert.equal(await resolveSfLocation({ address: 'Mission & 4th' }), null);
  });
});
