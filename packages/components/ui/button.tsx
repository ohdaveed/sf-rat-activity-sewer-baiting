import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-sm whitespace-nowrap rounded font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-on-primary hover:bg-link',
        destructive:
          'bg-destructive text-on-destructive hover:opacity-90',
        outline:
          'border border-input bg-surface text-foreground hover:bg-muted',
        secondary:
          'border border-border bg-secondary text-on-secondary hover:bg-brand-soft',
        ghost: 'hover:bg-muted hover:text-foreground',
        link: 'text-link underline underline-offset-4',
      },
      size: {
        default: 'min-h-tap px-lg py-sm',
        sm: 'min-h-9 rounded px-md font-label text-label-md',
        lg: 'min-h-12 rounded px-xl',
        icon: 'min-h-tap w-tap',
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
