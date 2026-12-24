import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isMissingRecord } from './missing-record';

describe('telling a missing record from a failed load', () => {
  it('knows the messages the server sends', () => {
    for (const message of ['No such complaint report', 'No such baiting request.', 'Record not found', 'That location no longer exists. Refresh the page and try again.']) assert.equal(isMissingRecord(new Error(message)), true, message);
  });
  it('treats anything else as worth another try', () => {
    for (const error of [new Error('Failed to fetch'), new Error('Something went wrong'), undefined, null]) assert.equal(isMissingRecord(error), false);
  });
});
