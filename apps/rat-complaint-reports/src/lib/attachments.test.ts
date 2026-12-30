import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isOurUpload } from './attachments';

describe('isOurUpload', () => {
  it('takes only files uploaded through the app', () => {
    assert.equal(isOurUpload('https://uploads.zite.com/a/photo.jpg'), true);
    assert.equal(isOurUpload('https://eu-uploads.zite.com/a/photo.jpg'), true);
    assert.equal(isOurUpload('https://files.zite.com/a/photo.jpg'), true);
    for (const url of ['https://example.com/photo.jpg', 'http://uploads.zite.com/a.jpg', 'https://uploads.zite.com.example.com/a.jpg', 'javascript:alert(1)']) assert.equal(isOurUpload(url), false);
  });
});
