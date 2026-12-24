import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { BADGE_BASE, BADGE_TONES, type BadgeTone } from '../lib/badge-tones';
import { cn } from '../lib/utils';

// Every badge is a bordered pill: an outline, a light tint and dark text (DESIGN.md, "Status badges").
// Pass `tone` for the color. The older `variant` names stay so existing badges keep working, and now
// draw in the matching tone.
// No hover background here: a `hover:bg-*` in the variant outranks a plain
// `bg-*` passed through className (the :hover pseudo-class wins on specificity),
// so tinted badges would flip to the variant colour on hover.
const badgeVariants = cva(
  `${BADGE_BASE} transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2`,
  {
    variants: {
      variant: {
        default: BADGE_TONES.neutral,
        secondary: BADGE_TONES.neutral,
        destructive: BADGE_TONES.danger,
        outline: BADGE_TONES.outline,
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {
  /** The badge's color. Wins over `variant`. */
  tone?: BadgeTone;
}

function Badge({ className, variant, tone, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), tone && BADGE_TONES[tone], className)} {...props} />
  );
}

export { Badge, badgeVariants };
