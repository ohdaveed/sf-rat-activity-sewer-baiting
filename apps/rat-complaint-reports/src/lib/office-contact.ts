import { emailPhone, html, type Text } from './email-layout';

/** How Pestec reaches the office, for the end of every email to them. Staff emails leave it out. "Office:" keeps the address from reading as a place to treat. */
export const officeContact = (before = ''): Text[] => [
  html(`${before}Questions? Reply to this email or call ${emailPhone('415-252-3800')}.`),
  'Office: 49 South Van Ness Ave, Suite 600, San Francisco, CA 94103',
];
