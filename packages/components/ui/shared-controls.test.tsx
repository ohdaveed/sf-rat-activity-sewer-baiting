import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './button';
import { Disclosure } from './disclosure';
import { FileButton } from './file-button';
import { NativeSelect } from './native-select';
import { Spinner } from './spinner';

describe('Disclosure', () => {
  test('always shows an arrow, and the row is 48px tall', () => {
    for (const look of ['outlined', 'filled', 'plain'] as const) {
      const html = renderToStaticMarkup(<Disclosure look={look} label="More details">Inside</Disclosure>);
      const row = html.match(/<summary[\s\S]*<\/summary>/)?.[0] ?? '';
      expect(row).toContain('More details');
      expect(row).toContain('<svg');
      expect(row).toContain('min-h-12');
    }
  });

  test('can start open', () => {
    expect(renderToStaticMarkup(<Disclosure label="Row" open>Inside</Disclosure>)).toMatch(/<details[^>]* open/);
  });
});

describe('Spinner', () => {
  test('is hidden from screen readers, and a new size replaces the old one', () => {
    const html = renderToStaticMarkup(<Spinner className="size-6" />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('size-6');
    expect(html).not.toContain('size-4');
  });
});

describe('NativeSelect', () => {
  test('keeps the 44px height and 16px phone text when a page adds a class', () => {
    const html = renderToStaticMarkup(<NativeSelect className="w-auto" />);
    expect(html).toContain('min-h-tap');
    expect(html).toContain('text-body-md');
    expect(html).toContain('w-auto');
    expect(html).not.toContain('w-full');
  });
});

describe('FileButton', () => {
  test('can’t be used while it uploads', () => {
    const html = renderToStaticMarkup(<FileButton busy onFiles={() => {}}>Uploading…</FileButton>);
    expect(html).toMatch(/<input[^>]*disabled/);
    expect(html).toContain('animate-spin');
  });

  test('passes the id and file types to the input', () => {
    const html = renderToStaticMarkup(<FileButton id="photos" accept="image/*" multiple onFiles={() => {}}>Add photos</FileButton>);
    expect(html).toMatch(/<input[^>]*id="photos"/);
    expect(html).toMatch(/<input[^>]*accept="image\/\*"/);
  });
});

test('an icon-only button is 48px with a 20px icon', () => {
  const html = renderToStaticMarkup(<Button size="icon" aria-label="Remove"><svg /></Button>);
  expect(html).toContain('min-h-12');
  expect(html).toContain('w-12');
  expect(html).toContain('size-5');
  expect(html).not.toContain('size-4');
});
