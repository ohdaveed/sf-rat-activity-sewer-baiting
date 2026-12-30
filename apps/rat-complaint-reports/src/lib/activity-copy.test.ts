import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LOG_ACTIVITY_COPY,
  REVIEW_ACTIVITY_COPY,
  mapPinsHeading,
  partialSaveMessage,
  restoredDraftMessage,
  reviewLocationsLabel,
  sendRequestsLabel,
} from './activity-copy';

describe('activity handoff copy', () => {
  it('distinguishes saving activity from sending requests to Pestec', () => {
    assert.deepEqual(LOG_ACTIVITY_COPY, {
      intro: 'Add one map pin for each place you checked. Saving records the activity in the staff app; it does not send a baiting request to Pestec.',
      noSignal: 'No signal. “Use my location” still works. Activity will be saved on this phone and synced when signal returns.',
      save: 'Save activity',
      saving: 'Saving…',
      saved: 'Activity saved.',
      savedOnPhone: 'Activity saved on this phone. It will sync when signal returns.',
      mosquitoAlert: 'Saving this emails the DPH mosquito alert list.',
      pestecVisible: 'Pestec will see this if a supervisor sends a baiting request.',
      staffOnly: 'Staff only. Pestec will not see this.',
    });
    assert.deepEqual(REVIEW_ACTIVITY_COPY, {
      intro: 'Select the locations that may need treatment. You can review each request before anything is sent to Pestec.',
      preparation: 'Review what Pestec will receive. Each location becomes a separate request and email. Nothing is sent until you press Send to Pestec.',
    });
  });

  it('uses plain singular and plural action labels', () => {
    assert.equal(mapPinsHeading(1), '1 map pin');
    assert.equal(mapPinsHeading(2), '2 map pins');
    assert.equal(restoredDraftMessage(1), 'Restored 1 unsaved map pin from this phone.');
    assert.equal(restoredDraftMessage(2), 'Restored 2 unsaved map pins from this phone.');
    assert.equal(reviewLocationsLabel(1), 'Review 1 location');
    assert.equal(reviewLocationsLabel(2), 'Review 2 locations');
    assert.equal(sendRequestsLabel(1), 'Send 1 request to Pestec');
    assert.equal(sendRequestsLabel(2), 'Send 2 requests to Pestec');
  });

  it('reports partial saves without calling them sends', () => {
    assert.equal(partialSaveMessage(1, 1, false), 'Saved 1 map pin; 1 left to save.');
    assert.equal(partialSaveMessage(1, 2, true), '1 map pin saved or waiting in this tab; 2 left to save.');
  });
});
