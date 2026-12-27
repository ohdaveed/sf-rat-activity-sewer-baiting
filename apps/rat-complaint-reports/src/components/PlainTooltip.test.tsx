import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlainTooltip, RootTooltipProvider } from './PlainTooltip';

describe('PlainTooltip', () => {
  it('renders children directly when label is empty or disabled', () => {
    const empty = renderToStaticMarkup(
      <PlainTooltip label="">
        <button type="button">Save</button>
      </PlainTooltip>,
    );
    expect(empty).toBe('<button type="button">Save</button>');

    const suppressed = renderToStaticMarkup(
      <PlainTooltip label="Save changes" disabled>
        <button type="button">Save</button>
      </PlainTooltip>,
    );
    expect(suppressed).toBe('<button type="button">Save</button>');
  });

  it('renders trigger cleanly inside RootTooltipProvider', () => {
    const html = renderToStaticMarkup(
      <RootTooltipProvider>
        <PlainTooltip label="Settings" side="bottom">
          <button type="button" aria-label="Settings">Icon</button>
        </PlainTooltip>
      </RootTooltipProvider>,
    );
    expect(html).toContain('aria-label="Settings"');
    expect(html).toContain('data-state="closed"');
  });

  it('wraps disabled controls in a focusable span when wrapDisabled is set', () => {
    const html = renderToStaticMarkup(
      <PlainTooltip label="Archived complaints cannot be selected" wrapDisabled>
        <button type="button" disabled>Close</button>
      </PlainTooltip>,
    );
    expect(html).toContain('<span class="inline-flex" tabindex="0"');
    expect(html).toContain('<button type="button" disabled="">Close</button>');
  });
});
