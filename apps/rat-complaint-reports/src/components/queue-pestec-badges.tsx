import type { ReactNode } from 'react';
import { Badge } from '@project/components/ui/badge';
import { RichTooltip } from './RichTooltip';
import { PESTEC_ACK_BUSINESS_DAYS, PESTEC_RESPONSE_TARGET_DAYS } from '../lib/pestec-timing';
import { PESTEC_BADGES, pestecStatusLabel, pestecTone } from '../lib/status';
import type { QueuePestecSummary } from '../lib/reports.types';

export const PESTEC_STATE_TITLE: Record<string, string> = {
  Overdue: `No report ${PESTEC_RESPONSE_TARGET_DAYS} days after request sent`,
  'Not confirmed': `Receipt not confirmed within ${PESTEC_ACK_BUSINESS_DAYS} business days`,
  'Awaiting Pestec': 'Request sent; waiting for Pestec',
  Responded: 'Pestec reported, but some points are still waiting',
  'Could not treat': 'Pestec reported every point and baited none',
  'Test send': 'Sent to a test address only, not to Pestec',
  'Queued with Pestec': 'Pestec confirmed receipt; no treatment report yet',
  'Update pending': 'Waiting on DPH: supervisor must resend',
  'Edited: resend': 'Edited after send; Pestec has older version',
  'No link: resend': 'Pestec has no working link until this request is sent again',
  'May be sent: resend': 'Send status unsaved; Pestec may have this',
  'Mosquito larvae': 'Staff saw mosquito larvae in this catch basin',
};

/**
 * Pestec state of a complaint's baiting requests, plus a count of Pestec reports not yet marked Reviewed.
 * `plain` leaves out the explanations, for use inside a link or a button, which can't hold another button.
 */
export function QueuePestecBadges({ pestec, empty = null, plain = false }: { pestec: QueuePestecSummary | null | undefined; empty?: ReactNode; plain?: boolean }) {
  if (!pestec || (!pestec.state && !pestec.unreviewed)) return <>{empty}</>;
  const state = pestec.state && <Badge tone={pestecTone(pestec.state)}>{plain && pestec.state === 'Closed' ? 'Request closed' : pestecStatusLabel(pestec.state, pestec.baited)}</Badge>;
  const toReview = pestec.unreviewed > 0 && <Badge tone={PESTEC_BADGES.to_review.tone}>{pestec.unreviewed} to review</Badge>;
  if (plain) return <span className="inline-flex flex-wrap items-center gap-1.5">{state}{toReview}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {pestec.state && (
        <RichTooltip
          title={pestec.state}
          description={PESTEC_STATE_TITLE[pestec.state]}
          action={{ label: 'See Pestec results', to: '/pestec' }}
        >
          <button
            type="button"
            onClick={e => e.stopPropagation()}
            className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {state}
          </button>
        </RichTooltip>
      )}
      {pestec.unreviewed > 0 && (
        <RichTooltip
          title="Reports to review"
          description="Pestec reports not marked Reviewed, including follow-ups."
          action={{ label: 'See Pestec results', to: '/pestec' }}
        >
          <button
            type="button"
            onClick={e => e.stopPropagation()}
            className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {toReview}
          </button>
        </RichTooltip>
      )}
    </span>
  );
}
