import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Search, X } from 'lucide-react';

import { Input } from './input';
import { Textarea } from './textarea';
import { TextField } from './text-field';

describe('TextField', () => {
  test('renders static label above, control in middle, and hint + error + count below with aria wiring', () => {
    const html = renderToStaticMarkup(
      <TextField
        label="Notes"
        htmlFor="notes"
        hint="Pestec sees this."
        error="Add a note."
        count={{ current: 12, max: 500 }}
        required
      >
        <Input id="notes" />
      </TextField>,
    );

    const labelPos = html.indexOf('<label');
    const inputPos = html.indexOf('<input');
    const errorPos = html.indexOf('role="alert"');
    const hintPos = html.indexOf('Pestec sees this.');
    const countPos = html.indexOf('12 / 500');

    expect(labelPos).toBeGreaterThan(-1);
    expect(inputPos).toBeGreaterThan(labelPos);
    expect(errorPos).toBeGreaterThan(inputPos);
    expect(hintPos).toBeGreaterThan(inputPos);
    expect(countPos).toBeGreaterThan(inputPos);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-required="true"');
    expect(html).toContain('*');

    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1].split(' ') ?? [];
    expect(describedBy).toHaveLength(3);
    expect(describedBy[0]).toEndWith('-hint');
    expect(describedBy[1]).toEndWith('-error');
    expect(describedBy[2]).toEndWith('-count');
    expect(html).toContain(`id="${describedBy[2]}"`);
    expect(html).toContain('aria-label="12 of 500 characters"');
  });

  test('omits aria-invalid and aria-required when error and required are absent', () => {
    const html = renderToStaticMarkup(
      <TextField label="Notes" htmlFor="notes" hint="Optional note.">
        <Input id="notes" />
      </TextField>,
    );
    expect(html).not.toContain('aria-invalid');
    expect(html).not.toContain('aria-required');
  });

  test('wires aria-describedby and aria-invalid when input is nested in a div wrapper', () => {
    const html = renderToStaticMarkup(
      <TextField label="Complaint ID" htmlFor="cid" hint="HHP ID" error="Required" required>
        <div className="flex gap-2">
          <Input id="cid" />
          <button type="button">Generate</button>
        </div>
      </TextField>,
    );
    expect(html).toContain('<input');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-required="true"');
    expect(html).toContain('aria-describedby=');
  });

  test('renders character counter with tabular-nums and destructive styling at limit', () => {
    const under = renderToStaticMarkup(
      <TextField label="Notes" htmlFor="notes" count={{ current: 12, max: 500 }}>
        <Textarea id="notes" />
      </TextField>,
    );
    expect(under).toContain('tabular-nums');
    expect(under).toContain('12 / 500');
    expect(under).not.toContain('font-medium text-destructive');

    const atLimit = renderToStaticMarkup(
      <TextField label="Notes" htmlFor="notes" count={{ current: 500, max: 500 }}>
        <Textarea id="notes" />
      </TextField>,
    );
    expect(atLimit).toContain('500 / 500');
    expect(atLimit).toContain('text-destructive');
  });

  test('adds data-field attribute only when dataField is true', () => {
    const without = renderToStaticMarkup(
      <TextField label="Address" htmlFor="addr">
        <Input id="addr" />
      </TextField>,
    );
    expect(without).not.toContain('data-field');

    const withAttr = renderToStaticMarkup(
      <TextField label="Address" htmlFor="addr" dataField>
        <Input id="addr" />
      </TextField>,
    );
    expect(withAttr).toContain('data-field');
  });
});

describe('Input', () => {
  test('renders outlined variant by default without wrapper when no adornments are passed', () => {
    const html = renderToStaticMarkup(<Input placeholder="Search" />);
    expect(html.startsWith('<input')).toBe(true);
    expect(html).toContain('border-input');
    expect(html).toContain('bg-surface');
  });

  test('renders filled variant', () => {
    const html = renderToStaticMarkup(<Input variant="filled" placeholder="Filter" />);
    expect(html).toContain('border-transparent');
    expect(html).toContain('bg-muted');
  });

  test('renders leadingIcon, trailingIcon, prefix, and suffix inside an accessible wrapper', () => {
    const html = renderToStaticMarkup(
      <Input
        leadingIcon={<Search />}
        prefix="SF-"
        suffix="lbs"
        trailingIcon={<X />}
        aria-invalid="true"
      />,
    );
    expect(html.startsWith('<div')).toBe(true);
    expect(html).toContain('SF-');
    expect(html).toContain('lbs');
    expect(html).toContain('lucide-search');
    expect(html).toContain('lucide-x');
    expect(html).toContain('has-[[aria-invalid=true]]:border-destructive');
  });

  test('applies disabled styling on both non-adorned and adorned Input', () => {
    const plain = renderToStaticMarkup(<Input disabled />);
    expect(plain).toContain('disabled=""');
    expect(plain).toContain('disabled:text-muted-foreground');

    const adorned = renderToStaticMarkup(<Input leadingIcon={<Search />} disabled />);
    expect(adorned).toContain('disabled=""');
    expect(adorned).toContain('disabled:text-muted-foreground');
    expect(adorned).toContain('has-[:disabled]:bg-muted');
  });
});

describe('Textarea', () => {
  test('renders outlined variant by default and supports filled variant', () => {
    const outlined = renderToStaticMarkup(<Textarea />);
    expect(outlined).toContain('border-input');
    expect(outlined).toContain('bg-surface');

    const filled = renderToStaticMarkup(<Textarea variant="filled" />);
    expect(filled).toContain('border-transparent');
    expect(filled).toContain('bg-muted');
  });

  test('supports aria-invalid and disabled states', () => {
    const html = renderToStaticMarkup(<Textarea aria-invalid="true" disabled />);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-[invalid=true]:border-destructive');
    expect(html).toContain('disabled:bg-muted');
  });
});
