import { useContext, useId, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { FieldDescriptionContext, describeControl, moveRadioChoice, radioTabIndex, type FieldDescription } from '@project/components/lib/form-a11y';
import { Label } from '@project/components/ui/label';

/** A labelled question with its error under it. `data-field` lets a failed Send find the question to jump to. */
export function Field({ label, htmlFor, hint, error, children, className }: { label: string; htmlFor?: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  const id = useId();
  const description: FieldDescription = {
    'aria-describedby': [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
    ...(error ? { 'aria-invalid': true } : {}),
  };
  return (
    <div data-field className={cn('min-w-0 space-y-1.5', className)}>
      <Label htmlFor={htmlFor} className="text-sm font-semibold">{label}</Label>
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      <FieldDescriptionContext.Provider value={description}>{describeControl(children, htmlFor, description)}</FieldDescriptionContext.Provider>
      {error && <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

// The `active:` styles show a press while the finger is still down, so a gloved tap is seen to land.
export const pressedClass = 'active:scale-[0.97]';
const chipClass = (selected: boolean) => cn(
  'min-h-12 rounded-lg border px-3 py-2 text-left text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  pressedClass,
  selected ? 'border-primary bg-primary text-primary-foreground shadow-sm active:bg-primary/85' : 'border-input bg-background hover:bg-muted active:bg-muted',
);

/** Pick one. Big tap targets for gloves and phones. */
export function ChoiceChips<T extends string>({ options, value, onChange, name, columns = 2, labels }: { options: readonly T[]; value: T | null | undefined; onChange: (value: T) => void; name: string; columns?: 2 | 3; labels?: Partial<Record<T, string>> }) {
  const description = useContext(FieldDescriptionContext);
  return (
    <div role="radiogroup" aria-label={name} {...description} onKeyDown={moveRadioChoice} className={cn('grid gap-2', columns === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 min-[380px]:grid-cols-2')}>
      {options.map((option, index) => (
        <button key={option} type="button" role="radio" tabIndex={radioTabIndex(options, value, index)} aria-checked={value === option} className={cn(chipClass(value === option), 'flex items-center justify-between gap-3 text-base')} onClick={() => onChange(option)}>
          <span>{labels?.[option] ?? option}</span>{value === option && <Check aria-hidden="true" className="h-5 w-5 shrink-0" strokeWidth={3} />}
        </button>
      ))}
    </div>
  );
}

/** Pick any. */
export function MultiChips<T extends string>({ options, value, onChange, name, exclusive }: { options: readonly T[]; value: T[]; onChange: (value: T[]) => void; name: string; exclusive?: T }) {
  const { 'aria-describedby': describedBy } = useContext(FieldDescriptionContext);
  const toggle = (option: T) => {
    if (value.includes(option)) { onChange(value.filter(item => item !== option)); return; }
    // An exclusive answer such as "None" clears the others, and picking another clears it.
    if (exclusive && option === exclusive) { onChange([option]); return; }
    onChange([...value.filter(item => item !== exclusive), option]);
  };
  return (
    <div role="group" aria-label={name} aria-describedby={describedBy} className="flex flex-wrap gap-2">
      {options.map(option => (
        <button key={option} type="button" aria-pressed={value.includes(option)} className={cn(chipClass(value.includes(option)), 'inline-flex items-center gap-2')} onClick={() => toggle(option)}>
          {value.includes(option) && <Check aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={3} />}{option}
        </button>
      ))}
    </div>
  );
}

/** `null` shows neither picked, for a question nobody has answered. */
export function YesNo({ value, onChange, name }: { value: boolean | null; onChange: (value: boolean) => void; name: string }) {
  return <ChoiceChips name={name} options={['No', 'Yes'] as const} value={value === null ? null : value ? 'Yes' : 'No'} onChange={choice => onChange(choice === 'Yes')} />;
}

export const nativeSelectClass = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm';
