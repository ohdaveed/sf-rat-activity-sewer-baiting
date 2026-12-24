import type { ReactNode } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Badge } from '@project/components/ui/badge';
import { listPestecRecipients } from '../lib/reports.functions';
import { getEmailTestMode } from '../lib/pestec-staff.functions';
import { isTestRecipient } from '../lib/pestec-recipients';
import { PESTEC_ACK_BUSINESS_DAYS, PESTEC_RESPONSE_TARGET_DAYS } from '../lib/pestec-timing';
import { pestecStatusLabel } from '../lib/status';
import { pestecStatusClass } from './PestecResponses';
import type { QueuePestecSummary } from '../lib/reports.types';

/** Same key and function as Settings, so adding or removing a recipient there updates every screen. */
export const pestecRecipientsQuery = queryOptions({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() });

/** Same key as Settings' test-mode banner. */
export const emailTestModeQuery = queryOptions({ queryKey: ['pestec', 'email-mode'], queryFn: () => getEmailTestMode() });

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

const pill = 'shadow-none border-transparent whitespace-nowrap';
const LATE = `${pill} bg-destructive/10 text-destructive`;
const DEMO = 'shadow-none whitespace-nowrap border-dashed border-muted-foreground/40 bg-transparent text-muted-foreground';
const UNREVIEWED = `${pill} bg-primary/10 text-primary`;

export const pestecStateClass = (state: string) =>
  state === 'Overdue' || state === 'Not confirmed' ? LATE : state === 'Test send' ? DEMO : `${pestecStatusClass(state)} whitespace-nowrap`;

export const PESTEC_STATE_TITLE: Record<string, string> = {
  Overdue: `No Pestec treatment report ${PESTEC_RESPONSE_TARGET_DAYS} days after the request was sent`,
  'Not confirmed': `Pestec has not confirmed receipt within ${PESTEC_ACK_BUSINESS_DAYS} business days`,
  'Awaiting Pestec': 'Request sent; waiting for Pestec',
  Responded: 'Pestec reported, but some points are still waiting',
  'Could not treat': 'Pestec reported every point and baited none',
  'Test send': 'Sent to a test address only, not to Pestec',
};

/** Pestec state of a complaint's baiting requests, plus a count of Pestec reports not yet marked Reviewed. */
export function QueuePestecBadges({ pestec, empty = null }: { pestec: QueuePestecSummary | null | undefined; empty?: ReactNode }) {
  if (!pestec || (!pestec.state && !pestec.unreviewed)) return <>{empty}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {pestec.state && <Badge className={pestecStateClass(pestec.state)} title={PESTEC_STATE_TITLE[pestec.state]}>{pestecStatusLabel(pestec.state, pestec.baited)}</Badge>}
      {pestec.unreviewed > 0 && <Badge className={UNREVIEWED} title="Pestec reports not marked Reviewed, including follow-ups">{pestec.unreviewed} to review</Badge>}
    </span>
  );
}
