import { loadSummaryRecipients, loadWaitingCounts } from './attention.server';
import { sendOutgoingEmail } from './outgoing-email.server';
import { sfDayOf } from './pestec-timing';
import { waitingEmail } from './waiting-email';

// The weekday automation's run. It is here, apart from the schedule, so it can be tested.

type Step = { run: <T>(name: string, work: () => Promise<T>) => Promise<T> };

export async function runWaitingSummary(step: Step) {
  // Saved as one step, so a retry or a resumed run sends exactly what was built first, under the same key.
  const { day, email, to } = await step.run('build-summary', async () => {
    const day = sfDayOf(new Date());
    const email = waitingEmail(await loadWaitingCounts(), day);
    return { day, email, to: email ? await loadSummaryRecipients() : [] };
  });
  if (!email) return { day, sent: false };
  const result = await step.run('send-summary', async () => {
    // Test mode covers this too: while it is on, the summary goes only to the test address.
    const sent = await sendOutgoingEmail({ to, ...email, fromAutomation: true, idempotencyKey: `waiting-summary-${day}` });
    // Thrown inside the step, so Zite tries again.
    if (!sent.success) throw new Error('The weekday waiting summary email could not be sent.');
    return sent;
  });
  if (result.warnings?.length) console.warn('Weekday waiting summary email warnings:', result.warnings);
  return { day, sent: true, testInbox: result.testInbox };
}
