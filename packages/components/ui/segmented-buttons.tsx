import * as React from 'react';
import { segmentBarClass, segmentClass, segmentFilledGroupClass, segmentGroupClass } from '../lib/choice-styles';
import { cn } from '../lib/utils';
import { PickedCheck } from './picked-check';

export type SegmentedOption<T> = { value: T; label: React.ReactNode };

/**
 * Two to five connected buttons where one is always picked, such as Table or Cards. The choice applies at once.
 * The buttons are as wide as their words. For equal columns, pass a grid in `className`, such as `grid grid-cols-3`.
 */
export function SegmentedButtons<T extends string | number>({ label, options, value, onChange, mark = 'check', look = 'outline', disabled, className, optionClassName, wrap }: {
  /** What the choice is about, for a screen reader. */
  label: string;
  options: ReadonlyArray<SegmentedOption<NoInfer<T>>>;
  value: T;
  onChange: (value: NoInfer<T>) => void;
  /** `bar` is for a group with no room for a check, such as five dates on a phone. */
  mark?: 'check' | 'bar';
  /** `filled` is for a gray page, where the white fill shows the shape. */
  look?: 'outline' | 'filled';
  disabled?: boolean;
  className?: string;
  optionClassName?: string;
  /** Puts something around each button, such as a tooltip. */
  wrap?: (option: SegmentedOption<NoInfer<T>>, button: React.ReactElement) => React.ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex', look === 'filled' ? segmentFilledGroupClass : segmentGroupClass, className)}>
      {options.map(option => {
        const on = option.value === value;
        const button = (
          <button
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(mark === 'bar' ? segmentBarClass(on) : segmentClass(on), 'disabled:cursor-not-allowed disabled:opacity-50', optionClassName)}
          >
            {mark === 'check' && <PickedCheck on={on} />}
            {option.label}
          </button>
        );
        return <React.Fragment key={option.value}>{wrap ? wrap(option, button) : button}</React.Fragment>;
      })}
    </div>
  );
}
