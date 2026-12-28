import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardMedia,
  CardTitle,
} from './card';

describe('Card', () => {
  test('renders outlined variant by default with 4px rounded corners and hairline shadow', () => {
    const html = renderToStaticMarkup(<Card>Body</Card>);
    expect(html).toContain('rounded');
    expect(html).toContain('border-border');
    expect(html).toContain('bg-card');
    expect(html).toContain('shadow-sm');
    expect(html).not.toContain('cursor-pointer');
  });

  test('renders filled and elevated variants', () => {
    const filled = renderToStaticMarkup(<Card variant="filled">Quiet</Card>);
    expect(filled).toContain('bg-muted');
    expect(filled).toContain('shadow-none');

    const elevated = renderToStaticMarkup(<Card variant="elevated">Floating</Card>);
    expect(elevated).toContain('bg-card');
    expect(elevated).toContain('shadow-md');
  });

  test('supports interactive state with 44px tap target and focus ring', () => {
    const html = renderToStaticMarkup(
      <Card interactive asChild>
        <button type="button">Open item</button>
      </Card>,
    );
    expect(html).toStartWith('<button');
    expect(html).toContain('min-h-tap');
    expect(html).toContain('focus-visible:ring-2');
    expect(html).toContain('hover:bg-secondary/60');
  });

  test('renders full M3 anatomy with DESIGN.md spacing and typography', () => {
    const html = renderToStaticMarkup(
      <Card>
        <CardMedia>
          <img src="/photo.jpg" alt="Catch basin" />
        </CardMedia>
        <CardHeader>
          <CardTitle>Catch basin #4</CardTitle>
          <CardDescription>Last baited Dec 12</CardDescription>
        </CardHeader>
        <CardContent>No bait left.</CardContent>
        <CardFooter>
          <button type="button">Edit</button>
        </CardFooter>
      </Card>,
    );
    expect(html).toContain('rounded-t');
    expect(html).toContain('p-4 sm:p-6');
    expect(html).toContain('<h3');
    expect(html).toContain('text-label-lg');
    expect(html).toContain('text-body-sm');
    expect(html).toContain('gap-sm');
  });
});
