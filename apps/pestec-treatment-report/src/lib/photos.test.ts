import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { showsAsPicture } from './photos';

describe('which attachments get a small picture', () => {
  it('shows photos', () => {
    assert.equal(showsAsPicture('IMG_4821.jpg'), true);
    assert.equal(showsAsPicture('basin.HEIC', 'image/heic'), true);
    assert.equal(showsAsPicture('photo', 'image/png'), true);
  });
  it('shows a PDF by its name', () => {
    assert.equal(showsAsPicture('service-ticket.pdf'), false);
    assert.equal(showsAsPicture('scan', 'application/pdf'), false);
    assert.equal(showsAsPicture('Ticket.PDF', ''), false);
  });
});
