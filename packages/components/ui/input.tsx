import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../lib/utils';

const inputVariants = cva(
  'flex min-h-tap w-full rounded px-md py-xs font-body text-body-md text-foreground transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-75 aria-[invalid=true]:border-2 aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive',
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

const inputContainerVariants = cva(
  'flex min-h-tap w-full items-center gap-xs rounded px-md font-body text-body-md text-foreground transition-colors focus-within:ring-2 focus-within:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:border-border has-[:disabled]:bg-muted has-[:disabled]:text-muted-foreground has-[:disabled]:opacity-75 has-[[aria-invalid=true]]:border-2 has-[[aria-invalid=true]]:border-destructive has-[[aria-invalid=true]]:focus-within:ring-destructive',
  {
    variants: {
      variant: {
        outlined: 'border border-input bg-surface focus-within:border-ring',
        filled:
          'border border-transparent bg-muted focus-within:border-ring focus-within:bg-surface',
      },
    },
    defaultVariants: {
      variant: 'outlined',
    },
  },
);

export interface InputProps
  extends Omit<React.ComponentProps<'input'>, 'prefix'>,
    VariantProps<typeof inputVariants> {
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  containerClassName?: string;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      containerClassName,
      type,
      variant,
      leadingIcon,
      trailingIcon,
      prefix,
      suffix,
      ...props
    },
    ref,
  ) => {
    const hasAdornment = Boolean(
      leadingIcon || trailingIcon || prefix || suffix,
    );

    if (!hasAdornment) {
      return (
        <input
          type={type}
          className={cn(inputVariants({ variant }), className)}
          ref={ref}
          {...props}
        />
      );
    }

    return (
      <div
        className={cn(
          inputContainerVariants({ variant }),
          containerClassName,
        )}
      >
        {leadingIcon && (
          <span
            className="flex shrink-0 items-center text-muted-foreground [&_svg]:size-4"
            aria-hidden="true"
          >
            {leadingIcon}
          </span>
        )}
        {prefix && (
          <span className="shrink-0 select-none text-body-md text-muted-foreground">
            {prefix}
          </span>
        )}
        <input
          type={type}
          className={cn(
            'min-w-0 flex-1 bg-transparent py-xs font-body text-body-md text-foreground file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed disabled:text-muted-foreground',
            className,
          )}
          ref={ref}
          {...props}
        />
        {suffix && (
          <span className="shrink-0 select-none text-body-md text-muted-foreground">
            {suffix}
          </span>
        )}
        {trailingIcon && (
          <span className="flex shrink-0 items-center text-muted-foreground [&_svg]:size-4">
            {trailingIcon}
          </span>
        )}
      </div>
    );
  },
);
Input.displayName = 'Input';

export { Input, inputVariants };
