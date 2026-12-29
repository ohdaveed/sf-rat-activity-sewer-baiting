import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { SearchBar } from './search-bar';

describe('SearchBar', () => {
  test('renders type="search", leading icon, 48px height, round ends, and text-base phone font', () => {
    const html = renderToStaticMarkup(
      <SearchBar aria-label="Search complaints" placeholder="Search..." />,
    );
    expect(html).toContain('type="search"');
    expect(html).toContain('lucide-search');
    expect(html).toContain('min-h-12');
    expect(html).toContain('rounded-full');
    expect(html).toContain('text-base');
    expect(html).toContain('sm:text-body-sm');
    expect(html).toContain('[&amp;::-webkit-search-cancel-button]:appearance-none');
  });

  test('renders outlined (default) and filled variants', () => {
    const outlined = renderToStaticMarkup(<SearchBar aria-label="Outlined" />);
    expect(outlined).toContain('border-input');
    expect(outlined).toContain('bg-surface');

    const filled = renderToStaticMarkup(<SearchBar variant="filled" aria-label="Filled" />);
    expect(filled).toContain('border-transparent');
    expect(filled).toContain('bg-muted');
  });

  test('shows Clear button with min-h-tap min-w-tap only when value is non-empty', () => {
    const empty = renderToStaticMarkup(
      <SearchBar value="" onChange={() => {}} aria-label="Search" />,
    );
    expect(empty).not.toContain('aria-label="Clear search"');

    const filled = renderToStaticMarkup(
      <SearchBar value="Mission" onChange={() => {}} aria-label="Search" clearLabel="Clear query" />,
    );
    expect(filled).toContain('aria-label="Clear query"');
    expect(filled).toContain('min-h-tap');
    expect(filled).toContain('min-w-tap');
    expect(filled).toContain('lucide-x');
  });

  test('shows Clear button when uncontrolled defaultValue is non-empty', () => {
    const html = renderToStaticMarkup(<SearchBar defaultValue="rats" aria-label="Search" />);
    expect(html).toContain('aria-label="Clear search"');
    expect(html).toContain('value="rats"');
  });

  test('hides Clear button and disables input when disabled', () => {
    const html = renderToStaticMarkup(
      <SearchBar value="Mission" onChange={() => {}} disabled aria-label="Search" />,
    );
    expect(html).toContain('disabled=""');
    expect(html).toContain('has-[:disabled]:opacity-50');
    expect(html).not.toContain('aria-label="Clear search"');
  });

  test('supports leadingIcon={null}, custom leadingIcon, and trailing content', () => {
    const noIcon = renderToStaticMarkup(<SearchBar leadingIcon={null} aria-label="Search" />);
    expect(noIcon).not.toContain('lucide-search');
    expect(noIcon).toContain('pl-lg');

    const custom = renderToStaticMarkup(
      <SearchBar
        leadingIcon={<span data-testid="custom-icon">Go</span>}
        trailing={<span data-testid="trailing-slot">12 results</span>}
        aria-label="Search"
      />,
    );
    expect(custom).not.toContain('lucide-search');
    expect(custom).toContain('data-testid="custom-icon"');
    expect(custom).toContain('data-testid="trailing-slot"');
  });

  test('renders loading spinner with symmetric pr-3 when loading without clear or trailing', () => {
    const loadingOnly = renderToStaticMarkup(<SearchBar loading aria-label="Search" />);
    expect(loadingOnly).toContain('lucide-loader-circle');
    expect(loadingOnly).toContain('animate-spin');
    expect(loadingOnly).toContain('pr-3');

    const loadingWithClear = renderToStaticMarkup(
      <SearchBar loading value="Mission" onChange={() => {}} aria-label="Search" />,
    );
    expect(loadingWithClear).toContain('lucide-loader-circle');
    expect(loadingWithClear).toContain('pr-2');
    expect(loadingWithClear).toContain('aria-label="Clear search"');
  });
});
