import { createAutomation } from 'zitejs/start';
import { runWaitingSummary } from '../../../apps/rat-complaint-reports/src/lib/waiting-summary.server';

export default createAutomation({
  description: 'Emails supervisors each weekday morning when work is waiting',
  on: {
    type: 'schedule',
    frequency: 'weekly',
    daysOfWeek: ['mon', 'tue', 'wed', 'thu', 'fri'],
    times: ['07:30'],
    timezone: 'America/Los_Angeles',
  },
  run: ({ step }) => runWaitingSummary(step),
});
