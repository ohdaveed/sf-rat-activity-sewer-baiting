import { describe, expect, it } from 'bun:test';
import { APP_URL } from './app-id';
import { summaryRecipients, waitingEmail } from './waiting-email';

const none = { toReview: 0, failures: 0, overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0, missedPlaces: 0 };
const every = { toReview: 2, failures: 1, overdue: 3, notConfirmed: 2, late: 5, couldNotTreat: 4, missedPlaces: 6 };
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the weekday summary of waiting work', () => {
  it('is not sent when nothing is waiting', () => expect(waitingEmail(none, '2026-12-24')).toBeNull());

  it('lists only what is waiting, with links', () => {
    const email = waitingEmail({ ...none, toReview: 1, overdue: 2, notConfirmed: 1, late: 2 }, '2026-12-24')!;
    expect(email.subject).toBe('3 items waiting - SF Vector Activity and Treatment Tracker');
    expect(email.html).toContain(`${APP_URL}/review`);
    expect(email.html).toContain(`${APP_URL}/baiting-requests?pestecStatus=Overdue`);
    expect(email.html).toContain(`${APP_URL}/baiting-requests?pestecStatus=Not%20confirmed`);
    expect(email.html).not.toContain('Pestec could not treat');
  });

  it('says item for one', () => expect(waitingEmail({ ...none, failures: 1 }, '2026-12-24')!.subject).toBe('1 item waiting - SF Vector Activity and Treatment Tracker'));

  it('adds missed places to the email', () => {
    const email = waitingEmail({ ...none, missedPlaces: 1 }, '2026-12-24')!;
    expect(email.subject).toStartWith('1 item waiting');
    expect(email.html).toContain('Partly treated: locations not baited');
    expect(email.html).toContain(`${APP_URL}/pestec?tab=unfinished`);
  });

  it('gives every line its count and its own link', () => {
    const { html, subject } = waitingEmail(every, '2026-12-24')!;
    expect(subject).toStartWith('18 items waiting');
    for (const [label, count, path] of [
      ['Activity to review', 2, '/review'],
      ['Treatment failure notices to send', 1, '/review#treatment-failures'],
      ['Overdue: no Pestec report after 14 days', 3, '/baiting-requests?pestecStatus=Overdue'],
      ['Not confirmed by Pestec', 2, '/baiting-requests?pestecStatus=Not%20confirmed'],
      ['Pestec could not treat', 4, '/baiting-requests?pestecStatus=Could%20not%20treat'],
      ['Partly treated: locations not baited', 6, '/pestec?tab=unfinished'],
    ] as const) {
      // The count and link sit under their own label, before the next one.
      const line = html.slice(html.indexOf(`>${label}</div>`)).split('</td>')[0]!;
      expect(line).toContain(`<strong>${count}</strong>`);
      expect(line).toContain(`href="${APP_URL}${path}"`);
    }
  });

  it('makes each link a button, so it is big enough to tap', () => {
    expect(waitingEmail(every, '2026-12-24')!.html.match(/<a class="button"/g)).toHaveLength(6);
  });

  it('says why the lists add up to more than the total', () => {
    const one = words(waitingEmail({ ...none, overdue: 2, notConfirmed: 1, late: 2 }, '2026-12-24')!.html);
    expect(one).toContain('1 request is overdue and not confirmed, so it is in both lists. The total counts it once.');
    expect(words(waitingEmail(every, '2026-12-24')!.html)).not.toContain('The total counts');
    expect(words(waitingEmail({ ...none, overdue: 2, notConfirmed: 2, late: 2 }, '2026-12-24')!.html))
      .toContain('2 requests are overdue and not confirmed, so they are in both lists. The total counts each one once.');
  });

  it('says which day it was counted', () => expect(words(waitingEmail(every, '2026-12-24')!.html)).toContain('Dec 24, 2026'));
});

describe('who gets the summary', () => {
  it('falls back to every supervisor and drops repeats', () => {
    expect(summaryRecipients([], ['A@sfdph.org ', 'a@sfdph.org', 'b@sfdph.org'])).toEqual(['a@sfdph.org', 'b@sfdph.org']);
    expect(summaryRecipients(['c@sfdph.org'], ['a@sfdph.org'])).toEqual(['c@sfdph.org']);
  });
  it('treats a list of blank addresses as unset, and can come up empty', () => {
    expect(summaryRecipients([' '], ['a@sfdph.org'])).toEqual(['a@sfdph.org']);
    expect(summaryRecipients([], [''])).toEqual([]);
  });
});
