import { describe, expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

mock.module('../lib/locations.functions', () => ({ assignActivityLocation: () => {}, listLocationChoices: () => {} }));
const { PinLocation } = await import('./LocationChoice');

const near = { value: 'id:l1', title: '12 Placeholder Way', detail: 'LOC-0101 · Private property · right here' };
const fresh = { value: 'new:p1', title: 'New location: 14 Placeholder Way', detail: 'Private property' };
const render = (options: typeof near[], value: string) => renderToStaticMarkup(<PinLocation name="place" options={options} value={value} onChange={() => {}} />);

describe('PinLocation', () => {
  test('shows the answer on one line, with the list behind a button', () => {
    const html = render([near, fresh], near.value);
    expect(html).toContain('12 Placeholder Way');
    expect(html).toContain('LOC-0101');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('type="radio"');
  });

  test('has no button when there is nothing else to choose', () => {
    expect(render([fresh], fresh.value)).not.toContain('<button');
  });

  test('keeps the list open, with nothing picked, while the technician has to answer', () => {
    const html = render([near, fresh], '');
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html).not.toContain('checked');
  });

  test('ties the message to the list, so a screen reader reads it with the first answer', () => {
    const html = renderToStaticMarkup(<PinLocation name="place" options={[near, fresh]} value="" error="Choose a location for this pin." onChange={() => {}} />);
    const id = html.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<p id="${id}" role="alert"`);
  });
});
