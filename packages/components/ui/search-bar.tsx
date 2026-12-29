import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2, Search, X } from 'lucide-react';

import { cn } from '../lib/utils';

const searchBarVariants = cva(
  'relative flex min-h-12 w-full items-center rounded-full border transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50',
  {
    variants: {
      variant: {
        outlined: 'border-input bg-surface',
        filled: 'border-transparent bg-muted focus-within:bg-surface',
      },
    },
    defaultVariants: {
      variant: 'outlined',
    },
  },
);

export interface SearchBarProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>,
    VariantProps<typeof searchBarVariants> {
  onValueChange?: (value: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  loading?: boolean;
  leadingIcon?: React.ReactNode;
  trailing?: React.ReactNode;
  containerClassName?: string;
}

const SearchBar = React.forwardRef<HTMLInputElement, SearchBarProps>(
  (
    {
      className,
      containerClassName,
      variant,
      type = 'search',
      value,
      defaultValue,
      onChange,
      onInput,
      onKeyDown,
      onValueChange,
      onClear,
      clearLabel = 'Clear search',
      loading = false,
      leadingIcon,
      trailing,
      disabled,
      ...props
    },
    ref,
  ) => {
    const inputRef = React.useRef<HTMLInputElement | null>(null);
    const isControlled = value !== undefined;
    const [uncontrolledHasText, setUncontrolledHasText] = React.useState(
      () => defaultValue !== undefined && String(defaultValue).length > 0,
    );

    const setRefs = React.useCallback(
      (node: HTMLInputElement | null) => {
        inputRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref],
    );

    const hasText = isControlled ? String(value).length > 0 : uncontrolledHasText;
    const showClear = hasText && !disabled;

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      if (!isControlled) {
        setUncontrolledHasText(event.currentTarget.value.length > 0);
      }
      onChange?.(event);
      onValueChange?.(event.currentTarget.value);
    };

    const handleInput = (event: React.InputEvent<HTMLInputElement>) => {
      if (!isControlled) {
        setUncontrolledHasText(event.currentTarget.value.length > 0);
      }
      onInput?.(event);
    };

    const handleClear = () => {
      const input = inputRef.current;
      if (input) {
        if (!isControlled) {
          input.value = '';
        }
        input.focus();
      }
      if (!isControlled) {
        setUncontrolledHasText(false);
      }
      onValueChange?.('');
      onClear?.();
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Escape' && showClear) {
        event.preventDefault();
        event.stopPropagation();
        handleClear();
      }
      onKeyDown?.(event);
    };

    return (
      <div className={cn(searchBarVariants({ variant }), containerClassName)}>
        {leadingIcon !== null && (
          <span
            className="pointer-events-none flex shrink-0 items-center pl-lg text-muted-foreground"
            aria-hidden="true"
          >
            {leadingIcon ?? <Search className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />}
          </span>
        )}
        <input
          ref={setRefs}
          type={type}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          onChange={handleChange}
          onInput={handleInput}
          onKeyDown={handleKeyDown}
          className={cn(
            'min-h-tap w-full min-w-0 flex-1 bg-transparent py-xs pr-lg font-body text-base text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-body-sm [&::-webkit-search-cancel-button]:appearance-none',
            leadingIcon === null ? 'pl-lg' : 'pl-2',
            (showClear || loading || trailing) && 'pr-1',
            className,
          )}
          {...props}
        />
        {loading && (
          <span
            className={cn(
              'flex shrink-0 items-center text-muted-foreground',
              showClear || trailing ? 'pr-2' : 'pr-3',
            )}
            aria-hidden="true"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          </span>
        )}
        {showClear && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={clearLabel}
            className="inline-flex min-h-tap min-w-tap shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-primary/[0.08] hover:text-foreground active:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
          </button>
        )}
        {trailing}
      </div>
    );
  },
);
SearchBar.displayName = 'SearchBar';

export { SearchBar, searchBarVariants };
