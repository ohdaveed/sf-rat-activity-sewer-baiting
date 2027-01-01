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
});
