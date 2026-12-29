import * as React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, type LucideIcon } from 'lucide-react';

import { cn } from '../lib/utils';

const TONES = {
  /** Someone needs to act or check something. */
  warning: { box: 'bg-warning text-warning-foreground', Icon: AlertTriangle },
  /** Something failed or stops the person from going on. */
  error: { box: 'bg-destructive-soft text-destructive', Icon: AlertCircle },
  success: { box: 'bg-success-soft text-success', Icon: CheckCircle2 },
  /** Good to know. Nothing to do. */
  info: { box: 'bg-secondary text-secondary-foreground', Icon: Info },
} as const satisfies Record<string, { box: string; Icon: LucideIcon }>;

/**
 * A message that stays on the page: an icon, what happened, and what to do about it.
 * Each tone has its own icon, so the color is never the only sign. 
 * Put buttons in `action`: they end the line, or go under the words at the right where the line is too narrow.
 */
export function Banner({ tone = 'warning', title, icon, action, announce = tone === 'error' ? 'now' : 'politely', className, children, ...props }: {
  tone?: keyof typeof TONES;
  title?: React.ReactNode;
  /** In place of the tone's own icon. */
  icon?: LucideIcon;
  action?: React.ReactNode;
  /**
   * How a screen reader reads it out: `now` for an error, `politely` for the rest.
   * `off` is for a message that is part of the page, or whose field already gets the focus.
   */
  announce?: 'now' | 'politely' | 'off';
} & Omit<React.ComponentProps<'div'>, 'title' | 'role'>) {
  const Icon = icon ?? TONES[tone].Icon;
  return (
    <div
      role={announce === 'off' ? undefined : announce === 'now' ? 'alert' : 'status'}
      className={cn('flex flex-wrap items-center gap-x-lg gap-y-md rounded-lg p-lg font-body text-body-sm', TONES[tone].box, className)}
      {...props}
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-md">
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-xs break-words">
          {title && <p className="font-semibold">{title}</p>}
          {children}
        </div>
      </div>
      {action && <div className="ml-auto flex flex-wrap justify-end gap-sm">{action}</div>}
    </div>
  );
}
