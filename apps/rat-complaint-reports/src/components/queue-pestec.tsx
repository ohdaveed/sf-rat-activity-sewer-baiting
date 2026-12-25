import type { ReactNode } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Badge } from '@project/components/ui/badge';
import { listPestecRecipients } from '../lib/reports.functions';
import { getEmailTestMode } from '../lib/pestec-staff.functions';
import { isTestRecipient } from '../lib/pestec-recipients';
import { PESTEC_ACK_BUSINESS_DAYS, PESTEC_RESPONSE_TARGET_DAYS } from '../lib/pestec-timing';
import { PESTEC_BADGES, pestecStatusLabel, pestecTone } from '../lib/status';
import type { QueuePestecSummary } from '../lib/reports.types';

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

/** Late, test and stored states all get their color from lib/status.ts. */

export const PESTEC_STATE_TITLE: Record<string, string> = {
  Overdue: `No Pestec treatment report ${PESTEC_RESPONSE_TARGET_DAYS} days after the request was sent`,
  'Not confirmed': `Pestec has not confirmed receipt within ${PESTEC_ACK_BUSINESS_DAYS} business days`,
  'Awaiting Pestec': 'Request sent; waiting for Pestec',
  Responded: 'Pestec reported, but some points are still waiting',
  'Could not treat': 'Pestec reported every point and baited none',
  'Test send': 'Sent to a test address only, not to Pestec',
  'Queued with Pestec': 'Pestec confirmed receipt; no treatment report yet',
  'Update pending': 'Waiting on DPH: a supervisor needs to send this request again',
  'Edited: resend': 'Edited since it was sent. Pestec has the earlier version until it is sent again',
  'No link: resend': 'Pestec has no working link until this request is sent again',
  'May be sent: resend': 'The app could not save whether the email went out, so Pestec may already have this',
  'Mosquito larvae': 'Staff saw mosquito larvae in this catch basin',
};

/** Pestec state of a complaint's baiting requests, plus a count of Pestec reports not yet marked Reviewed. */
export function QueuePestecBadges({ pestec, empty = null }: { pestec: QueuePestecSummary | null | undefined; empty?: ReactNode }) {
  if (!pestec || (!pestec.state && !pestec.unreviewed)) return <>{empty}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {pestec.state && <Badge tone={pestecTone(pestec.state)} title={PESTEC_STATE_TITLE[pestec.state]}>{pestecStatusLabel(pestec.state, pestec.baited)}</Badge>}
      {pestec.unreviewed > 0 && <Badge tone={PESTEC_BADGES.to_review.tone} title="Pestec reports not marked Reviewed, including follow-ups">{pestec.unreviewed} to review</Badge>}
    </span>
  );
}
