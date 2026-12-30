import { emailLink, emailPhone, html, type Text } from './email-layout';

/** How Pestec reaches the office, for the end of every email to them. Staff emails leave it out. The program name before the address keeps it from reading as a place to treat. */
export const officeContact = (): Text[] => [
  html(`For questions, reply to this email or call ${emailPhone('415-252-3800')}.`),
  // The short words are for reading. The link opens the full address.
  html(`Healthy Housing and Vector Control | 49 South Van Ness Ave, Suite 600, San Francisco, CA 94103 | ${emailLink('https://www.sf.gov/department-healthy-housing-and-vector-control', 'sf.gov/hhvc')}`),
];
