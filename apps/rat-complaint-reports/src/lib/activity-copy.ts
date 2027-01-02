export const LOG_ACTIVITY_COPY = {
  intro: 'Drop a pin, then record rodent activity or a pesticide application. Each entry is saved in the staff tracker.',
  noSignal: 'No signal. “Use my location” still works. Activity will be saved on this phone and synced when signal returns.',
  save: 'Save activity',
  saving: 'Saving…',
  saved: 'Activity saved.',
  savedOnPhone: 'Activity saved on this phone. It will sync when signal returns.',
  mosquitoAlert: 'Saving this emails the DPH mosquito alert list.',
  staffOnly: 'Staff only.',
} as const;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const mapPinsHeading = (count: number) => plural(count, 'map pin');

export const restoredDraftMessage = (count: number) => `Restored ${plural(count, 'unsaved map pin')} from this phone.`;

export const partialSaveMessage = (done: number, left: number, waitingInTab: boolean) => waitingInTab
  ? `${plural(done, 'map pin')} saved or waiting in this tab; ${left} left to save.`
  : `Saved ${plural(done, 'map pin')}; ${left} left to save.`;
