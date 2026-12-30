import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../lib/utils';

// The gap sets the space beside an icon, so a margin on the icon is dropped. Otherwise the two add up.
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-sm whitespace-nowrap rounded-full font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 [&>svg]:mx-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-on-primary hover:bg-link active:brightness-90',
        destructive:
          'bg-destructive text-on-destructive hover:brightness-90 active:brightness-75',
        outline:
          'border border-input bg-surface text-primary hover:bg-primary/[0.08] active:bg-primary/10',
        secondary:
          'bg-secondary text-on-secondary hover:bg-brand-soft active:brightness-95',
        ghost: 'text-primary hover:bg-primary/[0.08] active:bg-primary/10',
        link: 'text-link underline underline-offset-4',
      },
      size: {
        default: 'min-h-tap px-lg py-sm',
        sm: 'min-h-9 px-md font-label text-label-md',
        lg: 'min-h-12 px-xl',
        icon: 'min-h-12 w-12 [&_svg]:size-5',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
