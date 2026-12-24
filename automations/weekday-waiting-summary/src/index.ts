import { createAutomation } from 'zitejs/start';
import { loadSummaryRecipients, loadWaitingCounts } from '../../../apps/rat-complaint-reports/src/lib/attention.server';
import { sendOutgoingEmail } from '../../../apps/rat-complaint-reports/src/lib/outgoing-email.server';
import { sfDayOf } from '../../../apps/rat-complaint-reports/src/lib/pestec-timing';
import { waitingEmail } from '../../../apps/rat-complaint-reports/src/lib/waiting-email';

export default createAutomation({
  description: 'Emails supervisors each weekday morning when work is waiting',
  on: {
    type: 'schedule',
    frequency: 'weekly',
    daysOfWeek: ['mon', 'tue', 'wed', 'thu', 'fri'],
    times: ['07:30'],
    timezone: 'America/Los_Angeles',
  },
  run: async ({ step }) => {
    const day = sfDayOf(new Date());
    const email = waitingEmail(await loadWaitingCounts(), day);
    if (!email) return { day, sent: false };
    const result = await step.run(`send-summary-${day}`, async () => {
      // Test mode covers this too: while it is on, the summary goes only to the test address.
      const sent = await sendOutgoingEmail({ to: await loadSummaryRecipients(), ...email, idempotencyKey: `waiting-summary-${day}` });
      // Thrown inside the step, so Zite tries again.
      if (!sent.success) throw new Error('The weekday waiting summary email could not be sent.');
      return sent;
    });
    if (result.warnings?.length) console.warn('Weekday waiting summary email warnings:', result.warnings);
    return { day, sent: true, testInbox: result.testInbox };
  },
});
