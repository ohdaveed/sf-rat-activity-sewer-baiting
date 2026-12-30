/** The parts of the Settings page, in page order. The id is the heading's place in the address, such as /settings#supervisors. */
export const SETTINGS_SECTIONS = [
  { id: 'my-profile', label: 'My profile' },
  { id: 'emails', label: 'Who gets which email' },
  { id: 'bait-products', label: 'Bait products' },
  { id: 'map-link', label: 'Pestec map link', supervisorOnly: true },
  { id: 'supervisors', label: 'Supervisors' },
] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

/** The lists inside "Who gets which email". Each keeps its own place in the address, such as /settings#mosquito-alerts. */
export type EmailListId = 'pestec-recipients' | 'pestec-replies' | 'mosquito-alerts' | 'technician-emails';

/** Only what this person's page shows, so no link goes nowhere. */
export const settingsSections = (canEdit: boolean) => SETTINGS_SECTIONS.filter(section => canEdit || !('supervisorOnly' in section));
