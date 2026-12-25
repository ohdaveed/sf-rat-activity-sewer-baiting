import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { BADGE_BASE, BADGE_TONES, type BadgeTone } from '../lib/badge-tones';
import { cn } from '../lib/utils';

// Pass `tone` for the color (packages/components/lib/badge-tones.ts). The `variant` names draw as they did
// before the tones: a solid blue default, grey secondary, solid red destructive and a plain outline.
// No hover background here: a `hover:bg-*` in the variant outranks a plain
// `bg-*` passed through className (the :hover pseudo-class wins on specificity),
// so tinted badges would flip to the variant colour on hover.
const badgeVariants = cva(
  `${BADGE_BASE} transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2`,
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground shadow',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        destructive: 'border-transparent bg-destructive text-destructive-foreground shadow',
        outline: 'text-foreground',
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
