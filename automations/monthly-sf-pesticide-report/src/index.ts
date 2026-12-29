import { createAutomation } from 'zitejs/start';
import { sendOutgoingEmail } from '../../../apps/rat-complaint-reports/src/lib/outgoing-email.server';
import { monthBefore, pesticideReportEmail } from '../../../apps/rat-complaint-reports/src/lib/pesticide-report-email';
import { sfDayOf } from '../../../apps/rat-complaint-reports/src/lib/pestec-timing';
import { loadApplications } from './applications';

const RECIPIENT = 'nader.shatara@sfdph.org';

export default createAutomation({
  description: 'Emails the previous month’s San Francisco pesticide applications on the 8th',
  on: {
    type: 'schedule',
    frequency: 'monthly',
    monthlyDay: { type: 'dayOfMonth', day: 8 },
    times: ['09:00'],
    timezone: 'America/Los_Angeles',
  },
  run: async ({ step }) => {
    const month = monthBefore(sfDayOf(new Date()));
    const applications = await loadApplications(month.start, month.end);
    const result = await step.run(`send-report-${month.start}`, async () => {
      // Test mode covers this too: while it is on, the report goes only to the test address.
      const sent = await sendOutgoingEmail({ to: [RECIPIENT], fromAutomation: true, ...pesticideReportEmail(month.label, applications), idempotencyKey: `sf-pesticide-report-${month.start}` });
      // Thrown inside the step, so Zite tries again.
      if (!sent.success) throw new Error('The monthly pesticide report email could not be sent.');
      return sent;
    });
    if (result.warnings?.length) console.warn('Monthly pesticide report email warnings:', result.warnings);
    return { month: month.label, applications: applications.length, testInbox: result.testInbox };
  },
});
