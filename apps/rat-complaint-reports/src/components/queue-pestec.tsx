import type { ReactNode } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Badge } from '@project/components/ui/badge';
import { listPestecRecipients } from '../lib/reports.functions';
import { getEmailTestMode } from '../lib/pestec-staff.functions';
import { isDemoInbox } from '../lib/pestec-recipients';
import { pestecStatusClass } from './PestecResponses';
import type { QueuePestecSummary } from '../lib/reports.types';

/** Same key and function as Settings, so adding or removing a recipient there updates every screen. */
export const pestecRecipientsQuery = queryOptions({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() });

/** Same key as Settings' test-mode banner. */
export const emailTestModeQuery = queryOptions({ queryKey: ['pestec', 'email-mode'], queryFn: () => getEmailTestMode() });

/**
 * True while referral emails can't reach Pestec: Mailtrap email test mode is on (workspace Secrets),
 * or Settings lists a Mailtrap demo inbox. Sends then go only to a test inbox and never count as sent.
 */
export function useDemoMode() {
  const recipients = useQuery(pestecRecipientsQuery);
  const emailMode = useQuery(emailTestModeQuery);
  const demoMode = Boolean(emailMode.data?.testMode) || (recipients.data ?? []).some(recipient => isDemoInbox(recipient.email));
  return { recipients, demoMode };
}

const pill = 'shadow-none border-transparent whitespace-nowrap';
const LATE = `${pill} bg-destructive/10 text-destructive`;
const DEMO = 'shadow-none whitespace-nowrap border-dashed border-muted-foreground/40 bg-transparent text-muted-foreground';
const UNREVIEWED = `${pill} bg-primary/10 text-primary`;

const stateClass = (state: string) =>
  state === 'Overdue' || state === 'Not acknowledged' ? LATE : state === 'Test send' ? DEMO : `${pestecStatusClass(state)} whitespace-nowrap`;

const STATE_TITLE: Record<string, string> = {
  Overdue: 'No Pestec treatment report 14 days after the referral was sent',
  'Not acknowledged': 'Pestec has not confirmed receipt within 2 business days',
  'Awaiting Pestec': 'Referral sent; waiting for Pestec',
  'Test send': 'Sent to a Mailtrap test inbox only, not to Pestec',
};

/** Pestec state of a complaint's baiting requests, plus a count of Pestec reports nobody has reviewed. */
export function QueuePestecBadges({ pestec, empty = null }: { pestec: QueuePestecSummary | null | undefined; empty?: ReactNode }) {
  if (!pestec || (!pestec.state && !pestec.unreviewed)) return <>{empty}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {pestec.state && <Badge className={stateClass(pestec.state)} title={STATE_TITLE[pestec.state]}>{pestec.state}</Badge>}
      {pestec.unreviewed > 0 && <Badge className={UNREVIEWED} title="Pestec reports marked New">{pestec.unreviewed} unreviewed</Badge>}
    </span>
  );
}
