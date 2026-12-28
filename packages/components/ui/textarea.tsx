import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../lib/utils';

const textareaVariants = cva(
  'flex min-h-[60px] w-full rounded px-md py-sm font-body text-body-md text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-75 aria-[invalid=true]:border-2 aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive',
  {
    variants: {
      variant: {
        outlined: 'border border-input bg-surface focus-visible:border-ring',
        filled:
          'border border-transparent bg-muted focus-visible:border-ring focus-visible:bg-surface',
      },
    },
    defaultVariants: {
      variant: 'outlined',
    },
  },
);

export interface TextareaProps
  extends React.ComponentProps<'textarea'>,
    VariantProps<typeof textareaVariants> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, variant, ...props }, ref) => {
    return (
      <textarea
        className={cn(textareaVariants({ variant }), className)}
        ref={ref}
        {...props}
      />
    );
  },
);
Textarea.displayName = 'Textarea';

export { Textarea, textareaVariants };
