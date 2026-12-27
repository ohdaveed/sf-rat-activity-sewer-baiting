import * as React from 'react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@project/components/ui/tooltip';
import { cn } from '@project/components/lib/utils';

const TooltipProviderContext = React.createContext(false);

/**
 * Single root provider so at most one M3 plain tooltip appears on screen at a time
 * and moving between adjacent controls transitions without re-delaying.
 */
export function RootTooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProviderContext.Provider value={true}>
      <TooltipProvider delayDuration={300} skipDelayDuration={150}>
        {children}
      </TooltipProvider>
    </TooltipProviderContext.Provider>
  );
}

export interface PlainTooltipProps {
  /** Concise single-line label shown on hover/focus. Omit or pass `disabled` to render children bare. */
  label?: string | null;
  /** M3 default is `top` (use `bottom` in top app bars; `left`/`right` to avoid covering adjacent UI). */
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** Suppresses the tooltip while keeping children unchanged. */
  disabled?: boolean;
  /**
   * Wrap natively `disabled` controls in a focusable `<span>` so hover and keyboard focus still
   * surface the disabled-state explanation.
   */
  wrapDisabled?: boolean;
  className?: string;
  children: React.ReactElement;
}

/**
 * Material Design 3 Plain Tooltip.
 * Uses high-contrast inverse surface tokens (`bg-on-surface text-surface`), `4dp` offset,
 * and `12px` medium text.
 */
export function PlainTooltip({
  label,
  side = 'top',
  disabled = false,
  wrapDisabled = false,
  className,
  children,
}: PlainTooltipProps) {
  const hasRootProvider = React.useContext(TooltipProviderContext);
  const text = label?.trim();

  if (disabled || !text) {
    return children;
  }

  const trigger = wrapDisabled ? (
    <span className="inline-flex" tabIndex={0}>
      {children}
    </span>
  ) : (
    children
  );

  const tooltip = (
    <Tooltip>
      <TooltipTrigger asChild>{trigger}</TooltipTrigger>
      <TooltipContent
        side={side}
        sideOffset={4}
        className={cn(
          'max-w-[260px] rounded bg-on-surface px-2.5 py-1 text-xs font-medium text-surface shadow-sm',
          className,
        )}
      >
        {text}
      </TooltipContent>
    </Tooltip>
  );

  return hasRootProvider ? (
    tooltip
  ) : (
    <TooltipProvider delayDuration={300} skipDelayDuration={150}>
      {tooltip}
    </TooltipProvider>
  );
}
