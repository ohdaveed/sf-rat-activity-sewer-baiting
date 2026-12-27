import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { RichTooltip } from './RichTooltip';

describe('RichTooltip', () => {
  it('renders nothing or bare children when title and description are empty', () => {
    expect(renderToStaticMarkup(<RichTooltip />)).toBe('');
    const bare = renderToStaticMarkup(
      <RichTooltip>
        <span>Badge</span>
      </RichTooltip>,
    );
    expect(bare).toBe('<span>Badge</span>');
  });

  it('renders an accessible Info icon trigger by default', () => {
    const html = renderToStaticMarkup(
      <RichTooltip
        title="Repeat catch basins"
        description="Shows catch basins with mosquito activity logged more than once in 12 months."
        label="About repeat catch basins"
      />,
    );
    expect(html).toContain('aria-label="About repeat catch basins"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('type="button"');
  });

  it('renders a custom trigger when children are provided', () => {
    const html = renderToStaticMarkup(
      <RichTooltip title="Test mode" description="Emails go to a test inbox.">
        <button type="button">Test mode</button>
      </RichTooltip>,
    );
    expect(html).toContain('>Test mode</button>');
    expect(html).toContain('aria-haspopup="dialog"');
  });
});
