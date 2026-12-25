import { useContext, useId, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { FieldDescriptionContext, describeControl, moveRadioChoice, radioTabIndex, type FieldDescription } from '@project/components/lib/form-a11y';
import { Checkbox } from '@project/components/ui/checkbox';
import { Label } from '@project/components/ui/label';

/** A labelled question with its error under it. */
export function Field({ label, htmlFor, hint, error, children, className }: { label: string; htmlFor?: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  const id = useId();
  const description: FieldDescription = {
    'aria-describedby': [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
    ...(error ? { 'aria-invalid': true } : {}),
  };
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <Label htmlFor={htmlFor} className="text-sm font-semibold">{label}</Label>
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      <FieldDescriptionContext.Provider value={description}>{describeControl(children, htmlFor, description)}</FieldDescriptionContext.Provider>
      {error && <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

// The `active:` styles show a press while the finger is still down, so a gloved tap is seen to land.
const chipClass = (selected: boolean) => cn(
  'min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-medium transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  selected ? 'border-primary bg-primary text-primary-foreground shadow-sm active:bg-primary/85' : 'border-input bg-background hover:bg-muted active:bg-muted',
);
/**
 * On a picked answer, so it doesn't rest on the blue fill alone, which washes out in sunlight.
 * `corner` is for three across, where a mark beside the words would push "Not checked" out of its button on a small phone.
 */
const Picked = ({ corner }: { corner?: boolean }) => <Check aria-hidden="true" className={cn('shrink-0', corner ? 'absolute right-0.5 top-0.5 h-3 w-3' : 'h-4 w-4')} strokeWidth={3} />;

const gridClass = (columns: 2 | 3) => cn('grid gap-2', columns === 3 ? 'grid-cols-3' : 'grid-cols-1 min-[340px]:grid-cols-2');

/** Pick one. Big tap targets for gloves and phones. */
export function ChoiceChips<T extends string>({ options, value, onChange, name, columns = 2, labels }: { options: readonly T[]; value: T | null | undefined; onChange: (value: T) => void; name: string; columns?: 2 | 3; labels?: Partial<Record<T, string>> }) {
  const description = useContext(FieldDescriptionContext);
  return (
    <div role="radiogroup" aria-label={name} {...description} onKeyDown={moveRadioChoice} className={gridClass(columns)}>
      {options.map((option, index) => (
        <button key={option} type="button" role="radio" tabIndex={radioTabIndex(options, value, index)} aria-checked={value === option} className={cn(chipClass(value === option), 'flex items-center gap-1.5', columns === 3 ? 'relative justify-center px-1 text-center' : 'justify-between')} onClick={() => onChange(option)}>
          <span>{labels?.[option] ?? option}</span>
          {value === option && <Picked corner={columns === 3} />}
        </button>
      ))}
    </div>
  );
}

/** Pick any. Two columns on a phone, so long lists stay short. */
export function MultiChips<T extends string>({ options, value, onChange, name, exclusive, labels }: { options: readonly T[]; value: readonly T[]; onChange: (value: T[]) => void; name: string; labels?: Partial<Record<T, string>>; exclusive?: T }) {
  const { 'aria-describedby': describedBy } = useContext(FieldDescriptionContext);
  const toggle = (option: T) => {
    if (value.includes(option)) { onChange(value.filter(item => item !== option)); return; }
    // An exclusive answer such as "None" clears the others, and picking another clears it.
    if (exclusive && option === exclusive) { onChange([option]); return; }
    onChange([...value.filter(item => item !== exclusive), option]);
  };
  return (
    <div role="group" aria-label={name} aria-describedby={describedBy} className={gridClass(2)}>
      {options.map(option => (
        <button key={option} type="button" aria-pressed={value.includes(option)} className={cn(chipClass(value.includes(option)), 'flex items-center justify-between gap-1.5')} onClick={() => toggle(option)}>
          <span>{labels?.[option] ?? option}</span>
          {/* A box on every answer says more than one can be picked. It fills with a check once picked. */}
          <span aria-hidden="true" className={cn('grid h-5 w-5 shrink-0 place-items-center rounded border', value.includes(option) ? 'border-primary-foreground' : 'border-muted-foreground/60')}>
            {value.includes(option) && <Picked />}
          </span>
        </button>
      ))}
    </div>
  );
}

/** A whole-row yes/no switch with a big tap target. */
export function ToggleRow({ id, checked, onChange, label, description }: { id: string; checked: boolean; onChange: (checked: boolean) => void; label: string; description?: string }) {
  return (
    <label htmlFor={id} className={cn('flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-4 transition', checked ? 'border-primary bg-primary/5' : 'hover:bg-muted/50')}>
      <Checkbox id={id} className="mt-0.5 h-6 w-6 rounded-md" checked={checked} onCheckedChange={next => onChange(next === true)} />
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description && <span className="mt-1 block text-xs text-muted-foreground">{description}</span>}
      </span>
    </label>
  );
}

export const nativeSelectClass = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm';
/** Text inputs at 44px on phones; 16px text stops iOS from zooming in. */
export const fieldInputClass = 'h-11 text-base sm:text-sm';
export const fieldTextareaClass = 'text-base sm:text-sm';
