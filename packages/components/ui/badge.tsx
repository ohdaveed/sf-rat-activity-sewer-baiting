import * as React from 'react';

import { BADGE_TONES, PILL_DOTS, isPillTone, type BadgeTone } from '../lib/badge-tones';
import { cn } from '../lib/utils';

// One component for every status. A pill tone draws a white pill, with a dot when it asks for action (danger, caution);
// the other tones are text (DESIGN.md, "Status badges"). The older `variant` names stay so existing
// badges keep working: destructive is the danger pill, secondary is gray text, the rest plain text.
const VARIANT_TONES = { default: 'plain', secondary: 'quiet', destructive: 'danger', outline: 'plain' } as const;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** How the status is shown. Wins over `variant`. */
  tone?: BadgeTone;
  variant?: keyof typeof VARIANT_TONES;
  /** Drawn in a pill in place of its dot. */
  icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: 'true' }>;
}

function Badge({ className, variant = 'default', tone, icon: Icon, children, ...props }: BadgeProps) {
  const shown = tone ?? VARIANT_TONES[variant];
  const dot = isPillTone(shown) ? PILL_DOTS[shown] : undefined;
  return (
    <span data-badge={isPillTone(shown) ? 'pill' : 'text'} className={cn(BADGE_TONES[shown], className)} {...props}>
      {Icon && isPillTone(shown) ? <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> : dot && <span aria-hidden="true" className={dot} />}
      {children}
    </span>
  );
}

export { Badge };
