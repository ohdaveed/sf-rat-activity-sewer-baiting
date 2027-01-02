/** Mailtrap sandbox inboxes catch mail for testing and never deliver it to a person. */
export const DEMO_INBOX_DOMAIN = 'inbox.mailtrap.io';
/** Our own staff addresses, so staff can receive a referral themselves while testing. */
export const STAFF_DOMAIN = 'sfdph.org';

const domainOf = (email: string) => email.trim().toLowerCase().split('@').pop() ?? '';

/** Test addresses. While one is saved, referrals go only to test addresses and never count as sent. */
export const isTestRecipient = (email: string) => [DEMO_INBOX_DOMAIN, STAFF_DOMAIN].includes(domainOf(email));
