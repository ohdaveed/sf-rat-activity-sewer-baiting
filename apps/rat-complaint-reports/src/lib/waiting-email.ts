import { APP_URL } from './app-id';
import type { WaitingCounts } from './attention';
import { formatFullDay } from './dates';
import { emailButton, emailPage, html, infoGrid, paragraph, strong } from './email-layout';

// The weekday morning email about waiting work. `automations/weekday-waiting-summary` counts and sends it.
// Counts and links only: nothing from any one complaint, request or place.

const LINES = [
  { key: 'toReview', label: 'Activity to review', path: '/review', link: 'Open Review' },
  { key: 'failures', label: 'Treatment failure notices to send', path: '/review#treatment-failures', link: 'Open treatment failures' },
  { key: 'overdue', label: 'Overdue: no Pestec report after 14 days', path: '/baiting-requests?pestecStatus=Overdue', link: 'Open overdue requests' },
  { key: 'notConfirmed', label: 'Not confirmed by Pestec', path: '/baiting-requests?pestecStatus=Not%20confirmed', link: 'Open unconfirmed requests' },
  { key: 'couldNotTreat', label: 'Pestec could not treat', path: '/baiting-requests?pestecStatus=Could%20not%20treat', link: 'Open untreated requests' },
  { key: 'missedPlaces', label: 'Partly treated: locations not baited', path: '/pestec?tab=unfinished', link: 'Open unfinished requests' },
] as const;

/** Null when nothing is waiting, so no email goes. `day` is today in San Francisco, YYYY-MM-DD. */
export function waitingEmail(counts: WaitingCounts, day: string): { subject: string; html: string } | null {
  // `late` counts a request once, so one that is both overdue and not confirmed isn't counted twice.
  const total = counts.toReview + counts.failures + counts.late + counts.couldNotTreat + counts.missedPlaces;
  if (!total) return null;
  const title = `${total} item${total === 1 ? '' : 's'} waiting`;
  const both = counts.overdue + counts.notConfirmed - counts.late;
  const note = both === 1
    ? '1 request is both overdue and not confirmed. It is on both lines and counts once in the total.'
    : `${both} requests are both overdue and not confirmed. Each is on both lines and counts once in the total.`;
  const cells = LINES.filter(line => counts[line.key] > 0)
    .map(line => [line.label, html(strong(String(counts[line.key])) + emailButton(`${APP_URL}${line.path}`, line.link, 'quiet'))] as const);
  return {
    subject: `${title} - SF Vector Activity and Treatment Tracker`,
    html: emailPage({
      preview: `Counted on the morning of ${formatFullDay(day)}.`,
      title,
      subtitle: `Please open each list and work through it. We counted these on the morning of ${formatFullDay(day)}.`,
      body: infoGrid(cells) + (both > 0 ? paragraph(note) : ''),
      footer: ['For staff only.', 'You get this email because your address is on the Daily summary list in Settings, or you are a supervisor and that list is empty.'],
    }),
  };
}

/** The Daily summary list, or every supervisor while it is empty. */
export function summaryRecipients(listed: readonly string[], supervisors: readonly string[]): string[] {
  const clean = (emails: readonly string[]) => [...new Set(emails.map(email => email.trim().toLowerCase()).filter(Boolean))];
  const chosen = clean(listed);
  return chosen.length ? chosen : clean(supervisors);
}
