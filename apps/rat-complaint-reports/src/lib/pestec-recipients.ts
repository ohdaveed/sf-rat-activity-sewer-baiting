/** Real Pestec staff addresses. */
export const PESTEC_DOMAIN = 'pestecipm.com';
/** Mailtrap sandbox inboxes catch mail for testing and never deliver it to a person. */
export const DEMO_INBOX_DOMAIN = 'inbox.mailtrap.io';

const domainOf = (email: string) => email.trim().toLowerCase().split('@').pop() ?? '';

export const isDemoInbox = (email: string) => domainOf(email) === DEMO_INBOX_DOMAIN;
export const isAllowedPestecRecipient = (email: string) => [PESTEC_DOMAIN, DEMO_INBOX_DOMAIN].includes(domainOf(email));
export const RECIPIENT_RULE = `Use an address at @${PESTEC_DOMAIN}, or a Mailtrap demo inbox at @${DEMO_INBOX_DOMAIN}.`;
