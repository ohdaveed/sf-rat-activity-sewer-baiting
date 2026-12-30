import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { radioTabIndex, radioTarget } from './form-a11y';
import { Checkbox } from '../ui/checkbox';
import { DatePicker } from '../ui/date-picker';
import { ChoiceChips, Field } from '../../../apps/rat-complaint-reports/src/components/field-controls';
import { ChoiceChips as PestecChips, Field as PestecField } from '../../../apps/pestec-treatment-report/src/components/controls';

/** The hint and error are read out only if every ID in aria-describedby is on the page. An icon counts by its label. */
function describedText(html: string, tag: string): string[] {
  const ids = new RegExp(`<${tag}[^>]*aria-describedby="([^"]+)"`).exec(html)?.[1].split(' ') ?? [];
  return ids.map(id => html.split(`id="${id}"`)[1]?.replace(/^[^>]*>/, '').split('</p>')[0]!
    .replace(/<svg[^>]*aria-label="([^"]*)"[^>]*>.*?<\/svg>/g, '$1 ').replace(/<[^>]*>/g, '').trim() ?? 'missing');
}

for (const [app, F, Chips] of [['staff', Field, ChoiceChips], ['Pestec', PestecField, PestecChips]] as const) {
  describe(`${app} app fields`, () => {
    test('an error replaces the hint and describes the input', () => {
      const html = renderToStaticMarkup(<F label="Notes" htmlFor="notes" hint="Pestec sees this." error="Add a note."><input id="notes" /></F>);
      expect(describedText(html, 'input')).toEqual(['Error: Add a note.']);
      expect(html).not.toContain('Pestec sees this.');
      expect(html).toContain('aria-invalid="true"');
    });
    test('an input inside a wrapper is still found', () => {
      const html = renderToStaticMarkup(<F label="Notes" htmlFor="notes" hint="A hint."><div><input id="notes" /><button>x</button></div></F>);
      expect(describedText(html, 'input')).toEqual(['A hint.']);
      expect(html).not.toContain('aria-invalid');
    });
    test('a group of choices is described too', () => {
      const html = renderToStaticMarkup(<F label="Level" error="Choose one."><Chips name="Level" options={['Low', 'High']} value={null} onChange={() => {}} /></F>);
      expect(describedText(html, 'div role="radiogroup"')).toEqual(['Error: Choose one.']);
    });
    test('choices are one tab stop: the picked one, or the first', () => {
      const stops = (value: string | null) => [...renderToStaticMarkup(<Chips name="Level" options={['Low', 'Moderate', 'High']} value={value} onChange={() => {}} />).matchAll(/tabindex="(-?\d)"/gi)].map(m => m[1]);
      expect(stops('Moderate')).toEqual(['-1', '0', '-1']);
      expect(stops(null)).toEqual(['0', '-1', '-1']);
      expect(stops('Not an option')).toEqual(['0', '-1', '-1']);
    });
  });
}

test('arrow keys go around the choices', () => {
  expect(radioTarget('ArrowRight', 2, 3)).toBe(0);
  expect(radioTarget('ArrowUp', 0, 3)).toBe(2);
  expect(radioTarget('Tab', 0, 3)).toBeNull();
  expect(radioTabIndex(['a', 'b'], 'b', 1)).toBe(0);
});

test('the date picker takes its label from the form, or keeps its placeholder as its name', () => {
  const labelled = renderToStaticMarkup(<DatePicker id="when" aria-describedby="when-error" aria-invalid />);
  expect(labelled).toContain('id="when"');
  expect(labelled).toContain('aria-describedby="when-error"');
  expect(labelled).not.toContain('aria-label="Pick a date"');
  expect(renderToStaticMarkup(<DatePicker />)).toContain('aria-label="Pick a date"');
});

test('the checkbox renders a minus mark and primary fill when indeterminate', () => {
  const indeterminate = renderToStaticMarkup(<Checkbox checked="indeterminate" aria-label="Select all" />);
  expect(indeterminate).toContain('data-state="indeterminate"');
  expect(indeterminate).toContain('data-[state=indeterminate]:bg-primary');
  expect(indeterminate).toContain('lucide-minus');
  expect(indeterminate).not.toContain('lucide-check');

  const checked = renderToStaticMarkup(<Checkbox checked aria-label="Select all" />);
  expect(checked).toContain('lucide-check');
});
