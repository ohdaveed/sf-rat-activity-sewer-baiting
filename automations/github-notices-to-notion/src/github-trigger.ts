import { createProviderTrigger } from 'zitejs/start';
import { integrations } from 'zitejs/integrations';

const OWNER = 'ohdaveed';
const REPOSITORY = 'sf-rat-activity-sewer-baiting';
const HOOK_EVENTS = ['pull_request', 'pull_request_review', 'pull_request_review_comment', 'issues', 'issue_comment'];
const API = 'https://api.github.com';

type Hook = { id: number };

async function github(path: string, method: string, body?: unknown) {
  const { accessToken } = await integrations.get('github');
  return fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'zite-github-notices',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

const hookPath = `/repos/${OWNER}/${REPOSITORY}/hooks`;

export const githubRepoEvents = createProviderTrigger({
  integration: 'github',
  label: 'When pull requests, reviews, issues, or comments change',
  subscribe: async input => {
    const config = { url: input.notificationUrl, content_type: 'json', secret: input.secret, insecure_ssl: '0' };
    const body = { name: 'web', active: true, events: HOOK_EVENTS, config };
    const previousId = input.previous?.externalId;
    if (previousId) {
      const update = await github(`${hookPath}/${previousId}`, 'PATCH', body);
      if (update.ok) return { externalId: String(previousId), secret: input.secret, state: { owner: OWNER, repository: REPOSITORY } };
      if (update.status !== 404) throw new Error(`Could not update the GitHub webhook (${update.status}).`);
    }

    const response = await github(hookPath, 'POST', body);
    if (!response.ok) throw new Error(`Could not register the GitHub webhook (${response.status}): ${(await response.text()).slice(0, 300)}`);
    const hook = await response.json() as Hook;
    return { externalId: String(hook.id), secret: input.secret, state: { owner: OWNER, repository: REPOSITORY } };
  },
  unsubscribe: async input => {
    const response = await github(`${hookPath}/${input.externalId}`, 'DELETE');
    if (!response.ok && response.status !== 404) throw new Error(`Could not remove the GitHub webhook (${response.status}).`);
  },
});
