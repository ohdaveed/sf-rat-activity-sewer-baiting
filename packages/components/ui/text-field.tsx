import { useId, type ReactNode } from 'react';

import {
  FieldDescriptionContext,
  describeControl,
  type FieldDescription,
} from '../lib/form-a11y';
import { cn } from '../lib/utils';
import { Label } from './label';

export interface TextFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  count?: { current: number; max: number };
  dataField?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Labelled form field following SF.gov / M3 text-field conventions:
 * static label above, control in the middle, and supporting hint/error/count below.
 */
export function TextField({
  label,
  htmlFor,
  hint,
  error,
  required,
  count,
  dataField,
  className,
  children,
}: TextFieldProps) {
  const id = useId();
  const description: FieldDescription = {
    'aria-describedby':
      [hint && `${id}-hint`, error && `${id}-error`, count && `${id}-count`]
        .filter(Boolean)
        .join(' ') || undefined,
    ...(error ? { 'aria-invalid': true } : {}),
    ...(required ? { 'aria-required': true } : {}),
  };

  return (
    <div
      data-field={dataField ? '' : undefined}
      className={cn('min-w-0 space-y-1.5', className)}
    >
      <Label
        htmlFor={htmlFor}
        className="block font-label text-label-md font-medium text-foreground"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </Label>
      <FieldDescriptionContext.Provider value={description}>
        {describeControl(children, htmlFor, description)}
      </FieldDescriptionContext.Provider>
      {(hint || error || count) && (
        <div className="flex items-start justify-between gap-sm text-label-sm">
          <div className="min-w-0 flex-1 space-y-0.5">
            {error && (
              <p
                id={`${id}-error`}
                role="alert"
                className="font-medium text-destructive"
              >
                {error}
              </p>
            )}
            {hint && (
              <p id={`${id}-hint`} className="text-muted-foreground">
                {hint}
              </p>
            )}
          </div>
          {count && (
            <span
              id={`${id}-count`}
              aria-label={`${count.current} of ${count.max} characters`}
              className={cn(
                'shrink-0 tabular-nums',
                count.current >= count.max
                  ? 'font-medium text-destructive'
                  : 'text-muted-foreground',
              )}
            >
              {count.current} / {count.max}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export { TextField as Field };
