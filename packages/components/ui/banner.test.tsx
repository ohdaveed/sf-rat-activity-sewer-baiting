import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup as html } from 'react-dom/server';

import { Banner } from './banner';
import { EmptyState } from './empty-state';

describe('Banner', () => {
  test('an error is read out at once and the rest wait', () => {
    expect(html(<Banner tone="error">Not saved</Banner>)).toContain('role="alert"');
    for (const tone of ['warning', 'success', 'info'] as const) expect(html(<Banner tone={tone}>Hi</Banner>)).toContain('role="status"');
  });

  test('the way it is read out can be changed', () => {
    expect(html(<Banner tone="error" announce="off">x</Banner>)).not.toContain('role=');
    expect(html(<Banner announce="now">x</Banner>)).toContain('role="alert"');
  });

  test('each tone has its own icon, so color is not the only sign', () => {
    const icons = (['warning', 'error', 'success', 'info'] as const).map(tone => /<svg.*<\/svg>/.exec(html(<Banner tone={tone}>x</Banner>))?.[0]);
    expect(new Set(icons).size).toBe(4);
  });

  test('has no empty box when there is no action', () => {
    expect(html(<Banner action={false}>x</Banner>)).not.toContain('ml-auto');
    expect(html(<Banner action={<button>Go</button>}>x</Banner>)).toContain('ml-auto');
  });
});

describe('EmptyState', () => {
  test('shows only the parts it is given', () => {
    const plain = html(<EmptyState>Nothing yet.</EmptyState>);
    expect(plain).toContain('Nothing yet.');
    expect(plain).not.toContain('mt-lg');
    expect(html(<EmptyState heading="h2" title="No reports" action={<button>Go</button>} />)).toMatch(/<h2[^>]*>No reports<\/h2>.*<button>Go<\/button>/);
  });
});
