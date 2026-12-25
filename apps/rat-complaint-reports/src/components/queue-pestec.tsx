import { queryOptions, useQuery } from '@tanstack/react-query';
import { listPestecRecipients } from '../lib/reports.functions';
import { getEmailTestMode } from '../lib/pestec-staff.functions';
import { isTestRecipient } from '../lib/pestec-recipients';

export { PESTEC_STATE_TITLE, QueuePestecBadges } from './queue-pestec-badges';

/** Same key and function as Settings, so adding or removing a recipient there updates every screen. */
export const pestecRecipientsQuery = queryOptions({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients(), staleTime: 30_000 });

/** Same key as Settings' test-mode banner. */
export const emailTestModeQuery = queryOptions({ queryKey: ['pestec', 'email-mode'], queryFn: () => getEmailTestMode(), staleTime: 30_000 });

/**
 * True while baiting request emails can't reach Pestec: Mailtrap email test mode is on (workspace Secrets),
 * or Settings lists a test address. Sends then go only to test addresses and never count as sent.
 */
export function useDemoMode() {
  const recipients = useQuery(pestecRecipientsQuery);
  const emailMode = useQuery(emailTestModeQuery);
  const demoMode = Boolean(emailMode.data?.testMode) || (recipients.data ?? []).some(recipient => isTestRecipient(recipient.email));
  return { recipients, demoMode };
}
