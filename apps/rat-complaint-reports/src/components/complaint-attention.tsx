import type { MouseEvent, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, Bug, ChevronRight, ClipboardCheck, FlaskConical, Link2Off } from 'lucide-react';
import { Card } from '@project/components/ui/card';
import { resendReason } from '../lib/baiting-logic';
import { formatDay } from '../lib/dates';
import { PESTEC_ACK_BUSINESS_DAYS, pestecTiming } from '../lib/pestec-timing';
import type { RequestView } from '../lib/reports.types';
import { mosquitoesToReview } from '../lib/visit-review';
import { scrollBehavior } from '../lib/motion';

/** The DOM id of a request card, so other parts of the page can jump to it. */
export const requestAnchor = (requestId: string) => `request-${requestId}`;

/** Sent to a Mailtrap test inbox (test mode or a demo inbox), and never really sent to Pestec. */
export const isDemoOnly = (request: Pick<RequestView, 'demoSentAt' | 'sentToPestecAt' | 'status'>) =>
  Boolean(request.demoSentAt) && !request.sentToPestecAt && request.status !== 'Sent to Pestec';

export const scrollToRequest = (requestId: string) => (event: MouseEvent<HTMLAnchorElement>) => {
  const target = document.getElementById(requestAnchor(requestId));
  if (!target) return;
  event.preventDefault();
  target.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
};

type Tone = 'late' | 'action';
type Item = { key: string; requestId: string; label: string; tone: Tone; icon: ReactNode; /** Opens the request's own page, where the buttons are. */ openPage?: boolean };

function attentionItems(requests: RequestView[]): Item[] {
  const items: Item[] = [];
  const many = requests.length > 1;
  for (const request of requests) {
    const ref = many ? ` · ${request.requestNumber || 'request'}` : '';
    const timing = pestecTiming(request);
    const unreviewed = request.pestecVisits.filter(visit => visit.reviewStatus !== 'Reviewed').length;
    const add = (kind: string, label: string, tone: Tone, icon: ReactNode, openPage = false) => items.push({ key: `${request.id}-${kind}`, requestId: request.id, label: label + ref, tone, icon, openPage });
    if (timing.acknowledgementLate) add('ack', `Pestec hasn’t confirmed receipt (${PESTEC_ACK_BUSINESS_DAYS}+ business days)`, 'late', <AlertTriangle />);
    if (timing.overdue) add('overdue', `Treatment report overdue since ${formatDay(timing.dueBy)}`, 'late', <AlertTriangle />);
    if (request.pestecStatus === 'Could not treat') add('untreated', 'Pestec couldn’t treat this. Decide what’s next.', 'action', <AlertTriangle />, true);
    if (request.pestecStatus === 'Responded') add('partial', 'Pestec hasn’t finished every point', 'action', <AlertTriangle />);
    if (mosquitoesToReview(request.pestecVisits)) add('mosquito', 'Mosquitoes reported', 'late', <Bug />);
    if (unreviewed) add('review', `${unreviewed} Pestec report${unreviewed === 1 ? '' : 's'} to review`, 'action', <ClipboardCheck />);
    if (isDemoOnly(request)) add('demo', 'Test send only. Not sent to Pestec.', 'action', <FlaskConical />);
    const resend = resendReason(request);
    if (resend === 'no_link') add('resend', 'Pestec has no working link. Send again.', 'action', <Link2Off />);
    if (resend === 'not_saved') add('resend', 'Pestec may already have this. Send again to make sure.', 'action', <AlertTriangle />);
    if (resend === 'edited') add('resend', 'Edited since last sent. Send again.', 'action', <AlertTriangle />);
  }
  return items;
}

/** Things on this complaint someone should act on. Renders nothing when all is well. */
export function NeedsAttention({ requests }: { requests: RequestView[] }) {
  const items = attentionItems(requests);
  if (!items.length) return null;
  return (
    <Card asChild className="p-2">
      <section aria-labelledby="needs-attention">
        <h2 id="needs-attention" className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Needs attention</h2>
        <ul className="space-y-1">
          {items.map(item => {
            const look = `flex min-h-11 items-center gap-3 rounded px-3 py-2 text-sm font-medium transition-colors [&>svg:first-child]:h-4 [&>svg:first-child]:w-4 [&>svg:first-child]:shrink-0 ${item.tone === 'late' ? 'bg-destructive/10 text-destructive hover:bg-destructive/15' : 'bg-accent text-accent-foreground hover:bg-accent/80'}`;
            const content = <>{item.icon}<span className="min-w-0 flex-1">{item.label}</span><ChevronRight className="h-4 w-4 shrink-0 opacity-60" /></>;
            return (
              <li key={item.key}>
                {item.openPage
                  ? <Link to="/baiting-requests/$id" params={{ id: item.requestId }} className={look}>{content}</Link>
                  : <a href={`#${requestAnchor(item.requestId)}`} onClick={scrollToRequest(item.requestId)} className={look}>{content}</a>}
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
