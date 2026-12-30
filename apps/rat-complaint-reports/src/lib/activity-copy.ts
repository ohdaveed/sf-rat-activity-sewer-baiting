export const LOG_ACTIVITY_COPY = {
  intro: 'Add one map pin for each place you checked. Saving records the activity in the staff app; it does not send a baiting request to Pestec.',
  noSignal: 'No signal. “Use my location” still works. Activity will be saved on this phone and synced when signal returns.',
  save: 'Save activity',
  saving: 'Saving…',
  saved: 'Activity saved.',
  savedOnPhone: 'Activity saved on this phone. It will sync when signal returns.',
  mosquitoAlert: 'Saving this emails the DPH mosquito alert list.',
  pestecVisible: 'Pestec will see this if a supervisor sends a baiting request.',
  staffOnly: 'Staff only. Pestec will not see this.',
} as const;

export const REVIEW_ACTIVITY_COPY = {
  intro: 'Select the locations that may need treatment. You can review each request before anything is sent to Pestec.',
  preparation: 'Review what Pestec will receive. Each location becomes a separate request and email. Nothing is sent until you press Send to Pestec.',
} as const;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const mapPinsHeading = (count: number) => plural(count, 'map pin');

export const restoredDraftMessage = (count: number) => `Restored ${plural(count, 'unsaved map pin')} from this phone.`;

export const reviewLocationsLabel = (count: number) => `Review ${plural(count, 'location')}`;

export const sendRequestsLabel = (count: number) => `Send ${plural(count, 'request')} to Pestec`;

export const partialSaveMessage = (done: number, left: number, waitingInTab: boolean) => waitingInTab
  ? `${plural(done, 'map pin')} saved or waiting in this tab; ${left} left to save.`
  : `Saved ${plural(done, 'map pin')}; ${left} left to save.`;
