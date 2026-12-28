type JsonObject = Record<string, unknown>;

export type Notice = {
  kind: 'Pull request' | 'Issue';
  number: string;
  action: string;
  title: string;
  actor: string;
  timestamp: string;
  url: string;
};

const object = (value: unknown): JsonObject => value && typeof value === 'object' ? value as JsonObject : {};
const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const nested = (value: unknown, key: string) => object(object(value)[key]);
const actorName = (value: unknown) => text(object(value).login) || 'unknown actor';

function makeNotice(input: {
  kind: Notice['kind'];
  entity: JsonObject;
  action: string;
  actor: string;
  timestamp: string;
  linkEntity?: JsonObject;
  label?: string;
}): Notice | null {
  const number = text(input.entity.number);
  const title = text(input.entity.title).trim().slice(0, 400);
  const url = text((input.linkEntity ?? input.entity).html_url);
  if (!number || !url.startsWith('https://github.com/')) return null;
  return {
    kind: input.kind,
    number,
    action: input.label ?? input.action.replaceAll('_', ' '),
    title: title || '(untitled)',
    actor: input.actor,
    timestamp: input.timestamp || new Date().toISOString(),
    url,
  };
}

// Routine changes that would bury the useful entries. 'synchronize' is a push to an open pull request.
const SKIPPED_ACTIONS = new Set(['synchronize', 'labeled', 'unlabeled', 'assigned', 'unassigned']);

export function summarizeGithubEvent(eventName: string, payload: unknown): Notice | null {
  const body = object(payload);
  const action = text(body.action) || 'updated';
  if (SKIPPED_ACTIONS.has(action)) return null;
  const sender = actorName(body.sender);

  if (eventName === 'pull_request') {
    const pull = object(body.pull_request);
    const merged = action === 'closed' && pull.merged === true;
    return makeNotice({ kind: 'Pull request', entity: pull, action, actor: sender, timestamp: text(pull.updated_at) || text(pull.closed_at), label: merged ? 'merged' : undefined });
  }

  if (eventName === 'pull_request_review') {
    const pull = object(body.pull_request);
    const review = object(body.review);
    const state = text(review.state).replaceAll('_', ' ');
    return makeNotice({ kind: 'Pull request', entity: pull, action, actor: actorName(review.user) || sender, timestamp: text(review.submitted_at) || text(review.updated_at), linkEntity: review, label: state ? `review ${state}` : `review ${action.replaceAll('_', ' ')}` });
  }

  if (eventName === 'pull_request_review_comment') {
    const pull = object(body.pull_request);
    const comment = object(body.comment);
    return makeNotice({ kind: 'Pull request', entity: pull, action, actor: actorName(comment.user) || sender, timestamp: text(comment.updated_at) || text(comment.created_at), linkEntity: comment, label: `review comment ${action.replaceAll('_', ' ')}` });
  }

  if (eventName === 'issues') {
    const issue = object(body.issue);
    if (issue.pull_request) return null;
    return makeNotice({ kind: 'Issue', entity: issue, action, actor: sender, timestamp: text(issue.updated_at) || text(issue.closed_at) });
  }

  if (eventName === 'issue_comment') {
    const issue = object(body.issue);
    const comment = object(body.comment);
    const isPullRequest = Boolean(issue.pull_request);
    return makeNotice({
      kind: isPullRequest ? 'Pull request' : 'Issue',
      entity: issue,
      action,
      actor: actorName(comment.user) || sender,
      timestamp: text(comment.updated_at) || text(comment.created_at),
      linkEntity: comment,
      label: `comment ${action.replaceAll('_', ' ')}`,
    });
  }

  return null;
}
