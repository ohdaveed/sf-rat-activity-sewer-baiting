/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { summarizeGithubEvent } from './event-summary';

describe('summarizeGithubEvent', () => {
  it('records a merged pull request without exposing its body', () => {
    const notice = summarizeGithubEvent('pull_request', {
      action: 'closed',
      sender: { login: 'dph-reviewer' },
      pull_request: {
        number: 17,
        title: 'Update complaint workflow',
        body: 'Private discussion text',
        merged: true,
        updated_at: '2026-12-25T15:00:00Z',
        html_url: 'https://github.com/ohdaveed/sf-rat-activity-sewer-baiting/pull/17',
      },
    });
    expect(notice).toMatchObject({ kind: 'Pull request', number: '17', action: 'merged', actor: 'dph-reviewer' });
    expect(JSON.stringify(notice)).not.toContain('Private discussion text');
  });

  it('records issue comments as summaries without copying comment text', () => {
    const notice = summarizeGithubEvent('issue_comment', {
      action: 'created',
      sender: { login: 'technician' },
      issue: { number: 42, title: 'Fix map filter', html_url: 'https://github.com/ohdaveed/sf-rat-activity-sewer-baiting/issues/42' },
      comment: {
        user: { login: 'technician' },
        body: 'Do not copy this comment',
        created_at: '2026-12-25T15:00:00Z',
        html_url: 'https://github.com/ohdaveed/sf-rat-activity-sewer-baiting/issues/42#issuecomment-1',
      },
    });
    expect(notice).toMatchObject({ kind: 'Issue', action: 'comment created', actor: 'technician' });
    expect(notice?.url).toContain('#issuecomment-1');
    expect(JSON.stringify(notice)).not.toContain('Do not copy this comment');
  });

  it('ignores issue events for pull requests and unrelated event types', () => {
    expect(summarizeGithubEvent('issues', { issue: { number: 1, pull_request: {} } })).toBeNull();
    expect(summarizeGithubEvent('push', {})).toBeNull();
  });

  it('skips pushes, label changes and assignments', () => {
    const item = { number: 7, title: 'Any', html_url: 'https://github.com/ohdaveed/sf-rat-activity-sewer-baiting/pull/7' };
    for (const action of ['synchronize', 'labeled', 'unlabeled', 'assigned', 'unassigned']) {
      expect(summarizeGithubEvent('pull_request', { action, pull_request: item })).toBeNull();
      expect(summarizeGithubEvent('issues', { action, issue: item })).toBeNull();
    }
    expect(summarizeGithubEvent('pull_request', { action: 'opened', pull_request: item })).toMatchObject({ action: 'opened' });
    expect(summarizeGithubEvent('issues', { action: 'reopened', issue: item })).toMatchObject({ action: 'reopened' });
  });
});
