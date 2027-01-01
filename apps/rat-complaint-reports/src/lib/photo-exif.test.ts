import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeExif, photoExifDateTime, photoExifPoint } from './photo-exif';

describe('normalizeExif', () => {
  it('keeps dates, GPS numbers, nested values, and binary MakerNote data in JSON-safe form', () => {
    const metadata = normalizeExif({
      DateTimeOriginal: new Date('2026-12-31T19:00:00.000Z'),
      GPSLatitude: [37, 46, 12],
      Camera: { Make: 'Example', Model: 'Field camera' },
      MakerNote: new Uint8Array([1, 2, 3]),
      Missing: undefined,
    });
    assert.deepEqual(metadata, {
      DateTimeOriginal: '2026-12-31T19:00:00.000Z',
      GPSLatitude: [37, 46, 12],
      Camera: { Make: 'Example', Model: 'Field camera' },
      MakerNote: { encoding: 'base64', value: 'AQID' },
    });
    assert.doesNotThrow(() => JSON.stringify(metadata));
  });

  it('returns an empty object when a photo has no readable EXIF object', () => {
    assert.deepEqual(normalizeExif(undefined), {});
    assert.deepEqual(normalizeExif('no metadata'), {});
  });
});

describe('photo details for Log Activity', () => {
  it('uses valid decimal EXIF GPS coordinates and rejects out-of-range values', () => {
    assert.deepEqual(photoExifPoint({ latitude: 37.76, longitude: -122.42 }), { latitude: 37.76, longitude: -122.42 });
    assert.equal(photoExifPoint({ latitude: 91, longitude: -122.42 }), null);
    assert.equal(photoExifPoint({ latitude: 37.76 }), null);
  });

  it('reads EXIF capture date and time as local form values', () => {
    assert.equal(photoExifDateTime({ DateTimeOriginal: '2026:12:31 10:24:59' }), '2026-12-31T10:24');
    assert.equal(photoExifDateTime({ CreateDate: 'not a date' }), null);
    assert.equal(photoExifDateTime({}), null);
  });

  it('leaves the date to the person when the camera gave none or an impossible one', () => {
    for (const value of ['2026:02:30 10:24:59', '2026:13:01 10:24:59', '2026:12:31 25:00:00', '0000:00:00 00:00:00']) assert.equal(photoExifDateTime({ DateTimeOriginal: value }), null);
    // What exifr makes of 0000:00:00 before this function sees it.
    assert.equal(photoExifDateTime({ DateTimeOriginal: new Date(0, -1, 0).toISOString() }), null);
  });
  it('reads a saved UTC time as the same moment here', () => {
    const taken = new Date(2026, 11, 31, 10, 24);
    assert.equal(photoExifDateTime({ DateTimeOriginal: taken.toISOString() }), '2026-12-31T10:24');
  });
});
