/** The parts of the Settings page, in page order. The id is the heading's place in the address, such as /settings#supervisors. */
export const SETTINGS_SECTIONS = [
  { id: 'my-profile', label: 'My profile' },
  { id: 'pestec-recipients', label: 'Pestec recipients' },
  { id: 'pestec-replies', label: 'Pestec replies' },
  { id: 'mosquito-alerts', label: 'Mosquito alerts' },
  { id: 'technician-emails', label: 'Technician emails' },
  { id: 'daily-summary', label: 'Daily summary' },
  { id: 'bait-products', label: 'Bait products' },
  { id: 'map-link', label: 'Pestec map link', supervisorOnly: true },
  { id: 'supervisors', label: 'Supervisors' },
] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

/** Only what this person's page shows, so no link goes nowhere. */
export const settingsSections = (canEdit: boolean) => SETTINGS_SECTIONS.filter(section => canEdit || !('supervisorOnly' in section));
