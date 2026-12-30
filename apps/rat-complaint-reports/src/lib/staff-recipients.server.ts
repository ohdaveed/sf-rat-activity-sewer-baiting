import { zite } from './db.server';

/** Each address once, in lowercase, in the order given. */
export const uniqueEmails = (emails: ReadonlyArray<string | null | undefined>) =>
  [...new Set(emails.map(email => email?.trim().toLowerCase()).filter((email): email is string => Boolean(email)))];

/** Everyone on the Technician emails list in Settings. A failed lookup never stops the email it is for. */
export async function technicianEmails(): Promise<string[]> {
  try {
    const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Technician emails' }, limit: 100 });
    return uniqueEmails(records.map(record => record.email));
  } catch (error) {
    console.error('Could not look up the Technician emails list.', error);
    return [];
  }
}
