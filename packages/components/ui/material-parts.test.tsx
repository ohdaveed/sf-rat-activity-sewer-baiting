import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AlertDialogFooter, AlertDialogHeader } from './alert-dialog';
import { Calendar } from './calendar';
import { DialogFooter, DialogHeader } from './dialog';
import { ExtendedFab } from './extended-fab';
import { Progress } from './progress';

const DAY = new Date(2026, 11, 21);
// The last match: a day number can also show in the gray days of the month before.
const dayButton = (html: string, day: number) => html.match(new RegExp(`<button[^>]*name="day"[^>]*>${day}</button>`, 'g'))?.at(-1) ?? '';

describe('dialogs', () => {
  test('start at the left and keep the buttons side by side at the right on every width', () => {
    for (const Header of [AlertDialogHeader, DialogHeader]) {
      const html = renderToStaticMarkup(<Header />);
      expect(html).toContain('text-left');
      expect(html).not.toContain('text-center');
    }
    for (const Footer of [AlertDialogFooter, DialogFooter]) {
      const html = renderToStaticMarkup(<Footer />);
      expect(html).toContain('justify-end');
      expect(html).toContain('flex-wrap-reverse');
      expect(html).not.toContain('flex-col-reverse');
    }
  });
});

describe('Calendar', () => {
  test('never uses yellow, which means "needs attention"', () => {
    const html = renderToStaticMarkup(<Calendar mode="single" selected={DAY} defaultMonth={DAY} today={new Date(2026, 11, 29)} />);
    expect(html).not.toContain('bg-accent');
  });

  test('fills the picked day and outlines today', () => {
    const html = renderToStaticMarkup(<Calendar mode="single" selected={DAY} defaultMonth={DAY} today={new Date(2026, 11, 29)} />);
    expect(dayButton(html, 21)).toContain('aria-selected="true"');
    expect(dayButton(html, 21)).toContain('aria-selected:bg-primary');
    expect(dayButton(html, 21)).not.toContain('border-primary');
    expect(dayButton(html, 29)).toContain('border-primary');
  });
});

describe('Progress', () => {
  const dot = 'h-1 w-1 rounded-full bg-primary';

  test('marks the end of the track until it is full', () => {
    expect(renderToStaticMarkup(<Progress value={0} />)).toContain(dot);
    const half = renderToStaticMarkup(<Progress value={50} />);
    expect(half).toContain('width:50%');
    expect(half).toContain('aria-valuenow="50"');
    expect(half).toContain(dot);
    const full = renderToStaticMarkup(<Progress value={100} />);
    expect(full).toContain('width:100%');
    expect(full).not.toContain(dot);
  });
});

test('the extended FAB is 56px tall with 16px corners', () => {
  const classes = /class="([^"]*)"/.exec(renderToStaticMarkup(<ExtendedFab>Check and send</ExtendedFab>))![1]!.split(' ');
  expect(classes).toContain('min-h-14');
  expect(classes).toContain('rounded-[16px]');
  expect(classes).not.toContain('min-h-tap');
  expect(classes).not.toContain('rounded-full');
});
