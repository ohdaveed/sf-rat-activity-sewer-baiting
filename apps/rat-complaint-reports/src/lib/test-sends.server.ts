import { zite } from './db.server';
import { isEmailTestMode } from './outgoing-email.server';
import { isTestRecipient } from './pestec-recipients';

/** Whether Pestec emails are only tests now: email test mode is on, or a test address is saved. `pestecAddresses` follows the same rule. */
export async function isTestSending(): Promise<boolean> {
  if (isEmailTestMode()) return true;
  const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec' }, limit: 100 });
  return records.some(record => isTestRecipient(record.email ?? ''));
}

/** Whether a request counts as sent. A test send does only while Pestec emails are tests, so none of them count after go-live. */
export async function countsAsSent(request: { sentToPestecAt?: unknown; demoSentAt?: unknown }): Promise<boolean> {
  return Boolean(request.sentToPestecAt) || (Boolean(request.demoSentAt) && await isTestSending());
}
