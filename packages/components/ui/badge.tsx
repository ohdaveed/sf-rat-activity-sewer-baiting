import * as React from 'react';

import { BADGE_TONES, PILL_DOTS, isPillTone, type BadgeTone } from '../lib/badge-tones';
import { cn } from '../lib/utils';

// One component for every status. A pill tone (danger, caution, test) draws a white pill with a dot;
// the other tones are text (DESIGN.md, "Status badges"). The older `variant` names stay so existing
// badges keep working: destructive is the danger pill, secondary is gray text, the rest plain text.
const VARIANT_TONES = { default: 'plain', secondary: 'quiet', destructive: 'danger', outline: 'plain' } as const;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** How the status is shown. Wins over `variant`. */
  tone?: BadgeTone;
  variant?: keyof typeof VARIANT_TONES;
}

function Badge({ className, variant = 'default', tone, children, ...props }: BadgeProps) {
  const shown = tone ?? VARIANT_TONES[variant];
  return (
    <span data-badge={isPillTone(shown) ? 'pill' : 'text'} className={cn(BADGE_TONES[shown], className)} {...props}>
      {isPillTone(shown) && <span aria-hidden="true" className={PILL_DOTS[shown]} />}
      {children}
    </span>
  );
}

export { Badge };
