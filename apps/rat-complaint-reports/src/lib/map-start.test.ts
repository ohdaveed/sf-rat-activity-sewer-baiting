import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { metersPerPixel } from './map-areas';
import { FOUND_ZOOM, NEAR_ME_TIMEOUT_MS, NEAR_ME_ZOOM, PICKER_BLOCK_ZOOM, findPhone, nearMeHint, opensNearPhone, pickerAutoTarget, type PhoneLocator } from './map-start';

/** A phone that answers with these coordinates, or fails with this error code. */
function phoneAt(answer: { latitude: number; longitude: number } | { code: number }): PhoneLocator & { asked: PositionOptions[] } {
  const asked: PositionOptions[] = [];
  return {
    asked,
    getCurrentPosition(found, failed, options) {
      asked.push(options ?? {});
      if ('code' in answer) failed?.({ code: answer.code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' } as GeolocationPositionError);
      else found({ coords: answer } as GeolocationPosition);
    },
  };
}

describe('opensNearPhone', () => {
  it('opens around the phone on a phone, with no view in the link', () => {
    assert.equal(opensNearPhone({ phone: true, linkView: undefined }), true);
  });

  it('keeps the citywide Grid on a computer', () => {
    assert.equal(opensNearPhone({ phone: false, linkView: undefined }), false);
    assert.equal(opensNearPhone({ phone: false, linkView: 'pins' }), false);
  });

  it('opens Pins around the phone when a link asks for Pins', () => {
    assert.equal(opensNearPhone({ phone: true, linkView: 'pins' }), true);
  });

  it('leaves a link to a citywide view alone', () => {
    assert.equal(opensNearPhone({ phone: true, linkView: 'grid' }), false);
    assert.equal(opensNearPhone({ phone: true, linkView: 'neighborhoods' }), false);
  });
});

describe('findPhone', () => {
  it('gives the place when the phone is in San Francisco', async () => {
    assert.deepEqual(await findPhone(phoneAt({ latitude: 37.7599, longitude: -122.4148 })), { ok: true, place: { lat: 37.7599, lng: -122.4148 } });
  });

  it('gives up after the time limit, and takes a location the phone already had', async () => {
    const phone = phoneAt({ latitude: 37.7599, longitude: -122.4148 });
    await findPhone(phone);
    assert.equal(phone.asked[0].timeout, NEAR_ME_TIMEOUT_MS);
    assert.ok((phone.asked[0].maximumAge ?? 0) > 0);
  });

  it('says why there is no place', async () => {
    assert.deepEqual(await findPhone(phoneAt({ code: 1 })), { ok: false, problem: 'blocked' });
    assert.deepEqual(await findPhone(phoneAt({ code: 3 })), { ok: false, problem: 'slow' });
    assert.deepEqual(await findPhone(phoneAt({ code: 2 })), { ok: false, problem: 'unavailable' });
    assert.deepEqual(await findPhone(undefined), { ok: false, problem: 'unavailable' });
  });

  it('does not open on a place outside San Francisco', async () => {
    assert.deepEqual(await findPhone(phoneAt({ latitude: 37.8716, longitude: -122.2727 })), { ok: false, problem: 'outside' });
    assert.deepEqual(await findPhone(phoneAt({ latitude: 0, longitude: 0 })), { ok: false, problem: 'outside' });
  });

  it('counts the towns next to the city as outside', async () => {
    const towns = { 'South San Francisco': [37.6547, -122.4077], 'Daly City': [37.6879, -122.4702], 'San Bruno Mountain': [37.6866, -122.4350], Oakland: [37.8044, -122.2712], Sausalito: [37.8591, -122.4853] };
    for (const [town, [latitude, longitude]] of Object.entries(towns)) {
      assert.deepEqual(await findPhone(phoneAt({ latitude, longitude })), { ok: false, problem: 'outside' }, town);
    }
  });

  it('opens on the edges of the city', async () => {
    const edges = { 'Ocean Beach': [37.7594, -122.5107], 'Treasure Island': [37.8235, -122.3706], 'Hunters Point': [37.7272, -122.3572], 'Fort Funston': [37.7147, -122.5027], Candlestick: [37.712, -122.384], 'Fort Point': [37.8106, -122.4771] };
    for (const [edge, [latitude, longitude]] of Object.entries(edges)) {
      assert.deepEqual(await findPhone(phoneAt({ latitude, longitude })), { ok: true, place: { lat: latitude, lng: longitude } }, edge);
    }
  });

  it('treats a phone that throws as unavailable', async () => {
    const broken: PhoneLocator = { getCurrentPosition() { throw new Error('not allowed here'); } };
    assert.deepEqual(await findPhone(broken), { ok: false, problem: 'unavailable' });
  });
});

describe('nearMeHint', () => {
  it('is one short sentence that says the map shows the whole city', () => {
    for (const problem of ['blocked', 'slow', 'outside', 'unavailable'] as const) {
      const hint = nearMeHint(problem);
      assert.match(hint, /whole city\.$/);
      // Short enough for one line on a 390 pixel phone.
      assert.ok(hint.length <= 55, hint);
    }
  });

  it('says what went wrong', () => {
    assert.match(nearMeHint('blocked'), /Location is off/);
    assert.match(nearMeHint('slow'), /Location is slow/);
    assert.match(nearMeHint('outside'), /outside San Francisco/);
  });

  it('does not say the whole city shows while the map is at a searched address', () => {
    assert.equal(nearMeHint('blocked', true), 'Location is off.');
  });
});

describe('FOUND_ZOOM', () => {
  it('goes closer in Pins than in Grid, and closer in Grid than in Neighborhoods', () => {
    assert.ok(FOUND_ZOOM.pins > FOUND_ZOOM.grid && FOUND_ZOOM.grid > FOUND_ZOOM.neighborhoods);
  });
  it('is as close as Near me in Pins, so both show the same few blocks', () => {
    assert.equal(FOUND_ZOOM.pins, NEAR_ME_ZOOM);
  });
});

describe('NEAR_ME_ZOOM', () => {
  it('shows about 3 blocks in every direction on a phone', () => {
    // A grid cell is about 3 blocks across: 350 to 400 meters. The map is about 358 pixels wide on a 390 pixel phone.
    const metersEachWay = metersPerPixel(NEAR_ME_ZOOM) * (358 / 2);
    assert.ok(metersEachWay > 250 && metersEachWay < 450, String(metersEachWay));
  });
});

describe('PICKER_BLOCK_ZOOM', () => {
  it('zooms in closer than NEAR_ME_ZOOM to block level on a phone picker', () => {
    assert.ok(PICKER_BLOCK_ZOOM > NEAR_ME_ZOOM);
    // Inside the card padding, the picker is about 326 pixels wide on a 390 pixel phone.
    const metersEachWay = metersPerPixel(PICKER_BLOCK_ZOOM) * (326 / 2);
    assert.ok(metersEachWay > 100 && metersEachWay < 220, String(metersEachWay));
  });
});

describe('pickerAutoTarget', () => {
  const sfPlace = { lat: 37.7599, lng: -122.4148 };

  it('returns the device place when auto-locate is enabled with no existing point or movement', () => {
    assert.deepEqual(
      pickerAutoTarget({ autoLocate: true, hasInitialPoint: false, userMoved: false, result: { ok: true, place: sfPlace } }),
      sfPlace,
    );
  });

  it('returns null when auto-locate is off, a point exists, the user moved the map, or location failed', () => {
    assert.equal(pickerAutoTarget({ autoLocate: false, hasInitialPoint: false, userMoved: false, result: { ok: true, place: sfPlace } }), null);
    assert.equal(pickerAutoTarget({ autoLocate: true, hasInitialPoint: true, userMoved: false, result: { ok: true, place: sfPlace } }), null);
    assert.equal(pickerAutoTarget({ autoLocate: true, hasInitialPoint: false, userMoved: true, result: { ok: true, place: sfPlace } }), null);
    for (const problem of ['outside', 'blocked', 'slow', 'unavailable'] as const) {
      assert.equal(pickerAutoTarget({ autoLocate: true, hasInitialPoint: false, userMoved: false, result: { ok: false, problem } }), null, problem);
    }
  });
});

