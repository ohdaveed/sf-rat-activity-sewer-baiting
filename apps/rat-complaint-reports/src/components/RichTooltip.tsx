import * as React from 'react';
import { Link } from '@tanstack/react-router';
import { Info } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@project/components/ui/popover';
import { cn } from '@project/components/lib/utils';

export interface RichTooltipAction {
  label: string;
  to?: string;
  onClick?: () => void;
}

export interface RichTooltipProps {
  /** Optional M3 subhead. */
  title?: string;
  /** 1–2 sentence explanation shown in the tooltip body. */
  description?: React.ReactNode;
  /** Optional navigation link or callback action button. */
  action?: RichTooltipAction;
  /** M3 default is `bottom` + `start` (bottom-right of trigger). */
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  /** Accessible label for the default Info icon button when `children` is omitted. */
  label?: string;
  /** Optional custom trigger element (e.g., a status Badge or button). */
  children?: React.ReactElement;
  className?: string;
  triggerClassName?: string;
}

/**
 * Material Design 3 Rich Tooltip (click/tap Popover).
 * Works identically on desktop and mobile touchscreens, supports keyboard Tab
 * into action links/buttons, and positions bottom-right by default without
 * covering the parent element.
 */
export function RichTooltip({
  title,
  description,
  action,
  side = 'bottom',
  align = 'start',
  label = 'More information',
  children,
  className,
  triggerClassName,
}: RichTooltipProps) {
  const [open, setOpen] = React.useState(false);

  if (!title && !description) {
    return children ?? null;
  }

  const trigger = children ?? (
    <button
      type="button"
      aria-label={label}
      onClick={event => event.stopPropagation()}
      className={cn(
        'relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:-inset-2 after:content-[""]',
        triggerClassName,
      )}
    >
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        side={side}
        align={align}
        sideOffset={6}
        onClick={event => event.stopPropagation()}
        className={cn(
          'z-50 w-[min(312px,calc(100vw-2rem))] rounded-xl border border-border/70 bg-surface-container p-4 text-on-surface shadow-md outline-none',
          className,
        )}
      >
        {title && <div className="text-sm font-semibold leading-snug text-on-surface">{title}</div>}
        {description && (
          <div className={cn('text-xs leading-relaxed text-on-surface-variant', title && 'mt-1')}>
            {description}
          </div>
        )}
        {action && (
          <div className="mt-2.5 flex items-center gap-3">
            {action.to ? (
              <Link
                to={action.to}
                onClick={() => setOpen(false)}
                className="text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {action.label}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  action.onClick?.();
                }}
                className="text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {action.label}
              </button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
