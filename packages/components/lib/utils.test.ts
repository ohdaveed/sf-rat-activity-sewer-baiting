import { describe, expect, test } from 'bun:test';
import pestecConfig from '../../../apps/pestec-treatment-report/tailwind.config';
import staffConfig from '../../../apps/rat-complaint-reports/tailwind.config';
import { buttonVariants } from '../ui/button';
import { cn, TEXT_SIZES } from './utils';

describe('cn', () => {
  test('keeps a named text size and a text color together, in either order', () => {
    expect(cn('text-label-lg', 'text-on-primary')).toBe('text-label-lg text-on-primary');
    expect(cn('text-on-primary', 'text-label-lg')).toBe('text-on-primary text-label-lg');
  });

  test('the last text size wins, named or not', () => {
    expect(cn('text-label-lg', 'text-label-md')).toBe('text-label-md');
    expect(cn('text-label-lg', 'text-sm')).toBe('text-sm');
  });

  test('blue buttons keep their white text at every size', () => {
    for (const size of ['default', 'sm', 'lg'] as const) {
      expect(cn(buttonVariants({ size }), 'w-full text-label-lg').split(' ')).toContain('text-on-primary');
    }
  });

  test('a taller button is taller, not held at the tap size', () => {
    expect(cn(buttonVariants(), 'min-h-14').split(' ')).not.toContain('min-h-tap');
    expect(cn('min-h-9', 'min-h-tap')).toBe('min-h-tap');
  });

  test.each([['staff', staffConfig], ['Pestec', pestecConfig]])('knows every named text size in the %s app', (_app, config) => {
    const sizes = config.theme?.extend?.fontSize ?? config.theme?.fontSize ?? {};
    expect(Object.keys(sizes).filter(name => name.includes('-')).sort()).toEqual([...TEXT_SIZES].sort());
  });
});
