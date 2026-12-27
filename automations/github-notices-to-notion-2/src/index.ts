import { createAutomation } from 'zitejs/start';
import { githubRepoEvents } from './github-trigger';
import { summarizeGithubEvent } from './event-summary';
import { appendNotice } from './notion';

export default createAutomation({
  description: 'Saves pull request, review, issue, and comment notices from the selected GitHub repository to Notion',
  on: githubRepoEvents,
  run: async ({ input, step, trigger }) => {
    const eventName = trigger.headers['x-github-event'] ?? '';
    const notice = summarizeGithubEvent(eventName, input);
    if (!notice) return { skipped: `Ignored unsupported or incomplete GitHub event: ${eventName || 'unknown'}` };
    await step.run('save-notice-to-notion', () => appendNotice(notice));
    return { saved: true, event: eventName, item: `${notice.kind} #${notice.number}` };
  },
});
