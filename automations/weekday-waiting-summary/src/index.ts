import { createAutomation } from 'zitejs/start';
import { runWaitingSummary } from '../../../apps/rat-complaint-reports/src/lib/waiting-summary.server';

// The email's code is in the staff app. Zite rebuilds this automation only when a file in this folder or in packages/
// changes, so after changing that code, update this date in the same commit, then publish. Shared code as of: 2026-12-24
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
