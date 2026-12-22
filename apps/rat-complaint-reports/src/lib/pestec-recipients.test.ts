import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedPestecRecipient, isTestRecipient } from './pestec-recipients';

describe('Pestec recipients', () => {
  it('accepts sfdph.org and Mailtrap addresses as test recipients', () => {
    for (const email of ['alex.rivera@sfdph.org', ' Alex.Rivera@SFDPH.org ', 'demo@inbox.mailtrap.io']) {
      assert.equal(isAllowedPestecRecipient(email), true, email);
      assert.equal(isTestRecipient(email), true, email);
    }
  });

  it('treats Pestec addresses as real', () => {
    assert.equal(isAllowedPestecRecipient('team@pestecipm.com'), true);
    assert.equal(isTestRecipient('team@pestecipm.com'), false);
  });

  it('rejects other and look-alike domains', () => {
    for (const email of ['a@gmail.com', 'a@notsfdph.org', 'a@sfdph.org.example.com', 'a@mail.sfdph.org']) {
      assert.equal(isAllowedPestecRecipient(email), false, email);
    }
  });
});
