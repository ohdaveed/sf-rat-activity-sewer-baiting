import * as React from 'react';
import { format, isValid, parse } from 'date-fns';
import { Calendar as CalendarIcon, X } from 'lucide-react';

import { cn } from '../lib/utils';
import { Calendar } from './calendar';
import { Input } from './input';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from './popover';

const DISPLAY_FORMAT = 'MMM d, yyyy';
const PARSE_FORMATS = [
  'MMM d, yyyy',
  'MMMM d, yyyy',
  // Two-digit years first: 'yyyy' reads 12/26/26 as the year 26.
  'M/d/yy',
  'M/d/yyyy',
  'yyyy-MM-dd',
];

const DATE_TEXT_ERROR = 'Enter a date like 12/26/2026.';

function parseDateText(text: string): Date | undefined {
  const trimmed = text.trim();
  // A one-digit year is a half-typed one.
  if (!trimmed || /\/\d$/.test(trimmed)) return undefined;
  for (const parseFormat of PARSE_FORMATS) {
    // Today, not the picked date, decides which century a short year is in.
    const parsed = parse(trimmed, parseFormat, new Date());
    if (isValid(parsed) && parsed.getFullYear() >= 1900) return parsed;
  }
  return undefined;
}

const dateTextError = (text: string): string =>
  !text.trim() || parseDateText(text) ? '' : DATE_TEXT_ERROR;

const validDate = (date: Date | undefined): Date | undefined =>
  date && isValid(date) ? date : undefined;

const COMPLETE_TIME = /^(\d{2}):(\d{2})/;

const formatTime = (date: Date | number | undefined): string =>
  date === undefined ? '' : format(date, 'HH:mm');

interface DatePickerProps {
  value?: Date;
  onChange?: (date: Date | undefined) => void;
  /** Told true while the box holds typing that `onChange` hasn't had yet, or can't be read. Pass a stable function. */
  onUncommitted?: (uncommitted: boolean) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Match this to a label's htmlFor. Without it, the placeholder is the box's name. */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
}

function DatePicker({
  value: rawValue,
  onChange,
  onUncommitted,
  placeholder = 'Pick a date',
  disabled,
  className,
  id,
  ...aria
}: DatePickerProps) {
  const value = validDate(rawValue);
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState(() =>
    value ? format(value, DISPLAY_FORMAT) : '',
  );
  const [month, setMonth] = React.useState(() => value ?? new Date());
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const valueRef = React.useRef(value);
  const [error, setError] = React.useState('');
  const errorId = React.useId();

  // The browser won't submit a form while the box holds text it can't read.
  const checkText = (typed: string) => {
    const message = dateTextError(typed);
    inputRef.current?.setCustomValidity(message);
    return message;
  };

  const showSaved = (date: Date | undefined) => {
    setText(date ? format(date, DISPLAY_FORMAT) : '');
    inputRef.current?.setCustomValidity('');
    setError('');
  };

  React.useEffect(() => {
    if (value?.getTime() === valueRef.current?.getTime()) return;
    // Only the time changed, as DateTimePicker's time box does. Typing that isn't a date yet stays, so it is never
    // swapped for the last good day.
    const sameDay = value && valueRef.current && format(value, DISPLAY_FORMAT) === format(valueRef.current, DISPLAY_FORMAT);
    valueRef.current = value;
    if (sameDay) return;
    showSaved(value);
    if (value) setMonth(value);
  }, [value]);

  const uncommitted = text !== (value ? format(value, DISPLAY_FORMAT) : '');
  React.useEffect(() => {
    onUncommitted?.(uncommitted);
    return () => onUncommitted?.(false);
  }, [uncommitted, onUncommitted]);

  const commit = (date: Date | undefined) => {
    showSaved(date);
    if (date) setMonth(date);
    if (date?.getTime() !== valueRef.current?.getTime()) {
      valueRef.current = date;
      onChange?.(date);
    }
  };

  const commitTyped = () => {
    // A saved date that nobody retyped is left alone, however old it looks.
    if (value && text === format(value, DISPLAY_FORMAT)) {
      showSaved(value);
      return;
    }
    const message = checkText(text);
    // Text that can't be read stays in the box, with the reason under it.
    setError(message);
    if (!message) commit(parseDateText(text));
  };

  const close = () => {
    commitTyped();
    setOpen(false);
  };

  const dropTyped = () => {
    showSaved(value);
    // Typing moved the calendar to the typed month.
    setMonth(value ?? new Date());
    setOpen(false);
  };

  return (
    <>
    <Popover
      open={open}
      onOpenChange={isOpen => (isOpen ? setOpen(true) : close())}
    >
      <PopoverAnchor asChild>
        <div
          ref={wrapperRef}
          className={cn(
            'flex h-11 w-full items-center rounded border border-input bg-surface transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring',
            disabled && 'cursor-not-allowed opacity-50',
            error && 'border-2 border-destructive focus-within:border-destructive focus-within:ring-destructive',
            className,
          )}
        >
          <input
            ref={inputRef}
            value={text}
            placeholder={placeholder}
            disabled={disabled}
            role="combobox"
            aria-expanded={open}
            aria-haspopup="dialog"
            id={id}
            aria-label={id ? undefined : placeholder}
            {...aria}
            aria-describedby={
              [aria['aria-describedby'], error && errorId].filter(Boolean).join(' ') ||
              undefined
            }
            aria-invalid={error ? true : aria['aria-invalid']}
            className="h-full w-full min-w-0 flex-1 bg-transparent px-md py-1 text-base outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            onFocus={() => {
              if (!open) setOpen(true);
            }}
            onChange={event => {
              setText(event.target.value);
              // Reopen so that leaving the box saves what is typed now.
              if (!open) setOpen(true);
              if (!checkText(event.target.value)) setError('');
              const parsed = parseDateText(event.target.value);
              if (parsed) setMonth(parsed);
            }}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                close();
              }
            }}
          />
          {text && !disabled ? (
            <button
              type="button"
              aria-label="Clear date"
              className="flex h-full min-w-tap shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => commit(undefined)}
            >
              <X className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Open calendar"
              disabled={disabled}
              className="flex h-full min-w-tap shrink-0 items-center justify-center text-muted-foreground disabled:cursor-not-allowed"
              onMouseDown={event => {
                // Keep focus on the input so the popover doesn't close and reopen
                event.preventDefault();
                setOpen(true);
                inputRef.current?.focus();
              }}
            >
              <CalendarIcon className="size-4" />
            </button>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        className="w-auto p-0"
        align="start"
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}
        // The calendar hears Escape before the box does, and would close as if the date were finished.
        onEscapeKeyDown={event => {
          event.preventDefault();
          dropTyped();
        }}
        onInteractOutside={event => {
          if (wrapperRef.current?.contains(event.target as Node)) {
            event.preventDefault();
          }
        }}
        onFocusOutside={event => {
          if (wrapperRef.current?.contains(event.target as Node)) {
            event.preventDefault();
          }
        }}
      >
        <Calendar
          mode="single"
          selected={value}
          month={month}
          onMonthChange={setMonth}
          onSelect={date => {
            commit(date ?? undefined);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
    {error && (
      <p id={errorId} role="alert" className="mt-1 text-sm font-medium text-destructive">
        {error}
      </p>
    )}
    </>
  );
}

function DateTimePicker({
  value: rawValue,
  onChange,
  onUncommitted,
  placeholder = 'Pick a date',
  disabled,
  className,
  id,
  ...aria
}: DatePickerProps) {
  const value = validDate(rawValue);
  const valueTime = value?.getTime();
  // The time box keeps its own text: a half-typed or cleared native time
  // input reports '', and a controlled input would be reset to the prop's
  // time after every keystroke.
  const [timeText, setTimeText] = React.useState(() => formatTime(value));

  const [previousValueTime, setPreviousValueTime] = React.useState(valueTime);
  if (valueTime !== previousValueTime) {
    setPreviousValueTime(valueTime);
    setTimeText(formatTime(valueTime));
  }

  const dateHalfTyped = React.useRef(false);
  const handleUncommitted = React.useCallback((uncommitted: boolean) => {
    dateHalfTyped.current = uncommitted;
    onUncommitted?.(uncommitted);
  }, [onUncommitted]);

  const handleDateChange = (date: Date | undefined) => {
    if (!date) {
      onChange?.(undefined);
      return;
    }
    const next = new Date(date);
    // Keep the already-chosen time when only the day changes, or the one typed while the day couldn't be read
    const time = COMPLETE_TIME.exec(value ? formatTime(value) : timeText);
    if (time) next.setHours(Number(time[1]), Number(time[2]), 0, 0);
    onChange?.(next);
  };

  const handleTimeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const match = COMPLETE_TIME.exec(event.target.value);
    // With no day yet, a time alone means today, but not while the day box holds something else.
    if (!match || (!value && dateHalfTyped.current)) {
      setTimeText(event.target.value);
      return;
    }
    const next = value ? new Date(value) : new Date();
    next.setHours(Number(match[1]), Number(match[2]), 0, 0);
    // A time a DST change skips lands on the next real one; show that one
    setTimeText(formatTime(next));
    if (next.getTime() !== valueTime) onChange?.(next);
  };

  return (
    <div className={cn('flex gap-2', className)}>
      <div className="min-w-0 flex-1">
        <DatePicker
          value={value}
          onChange={handleDateChange}
          onUncommitted={handleUncommitted}
          placeholder={placeholder}
          disabled={disabled}
          id={id}
          {...aria}
        />
      </div>
      <Input
        type="time"
        aria-label="Time"
        value={timeText}
        onChange={handleTimeChange}
        // A time typed beside a day that can't be read waits for that day to be fixed.
        onBlur={() => { if (value || !dateHalfTyped.current) setTimeText(formatTime(value)); }}
        disabled={disabled}
        className="w-auto shrink-0"
      />
    </div>
  );
}

export { DATE_TEXT_ERROR, DatePicker, DateTimePicker, parseDateText };
export type { DatePickerProps };
