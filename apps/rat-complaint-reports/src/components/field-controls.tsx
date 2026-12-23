import type { ReactNode } from 'react';
import { cn } from '@project/components/lib/utils';
import { Checkbox } from '@project/components/ui/checkbox';
import { Label } from '@project/components/ui/label';

/** A labelled question with its error under it. */
export function Field({ label, htmlFor, hint, error, children, className }: { label: string; htmlFor?: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <Label htmlFor={htmlFor} className="text-sm font-semibold">{label}</Label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {children}
      {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

const chipClass = (selected: boolean) => cn(
  'min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  selected ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'border-input bg-background hover:bg-muted',
);

const gridClass = (columns: 2 | 3) => cn('grid gap-2', columns === 3 ? 'grid-cols-3' : 'grid-cols-1 min-[340px]:grid-cols-2');

/** Pick one. Big tap targets for gloves and phones. */
export function ChoiceChips<T extends string>({ options, value, onChange, name, columns = 2, labels }: { options: readonly T[]; value: T | null | undefined; onChange: (value: T) => void; name: string; columns?: 2 | 3; labels?: Partial<Record<T, string>> }) {
  return (
    <div role="radiogroup" aria-label={name} className={gridClass(columns)}>
      {options.map(option => (
        <button key={option} type="button" role="radio" aria-checked={value === option} className={cn(chipClass(value === option), columns === 3 && 'px-1 text-center')} onClick={() => onChange(option)}>
          {labels?.[option] ?? option}
        </button>
      ))}
    </div>
  );
}

/** Pick any. Two columns on a phone, so long lists stay short. */
export function MultiChips<T extends string>({ options, value, onChange, name, exclusive, labels }: { options: readonly T[]; value: readonly T[]; onChange: (value: T[]) => void; name: string; labels?: Partial<Record<T, string>>; exclusive?: T }) {
  const toggle = (option: T) => {
    if (value.includes(option)) { onChange(value.filter(item => item !== option)); return; }
    // An exclusive answer such as "None" clears the others, and picking another clears it.
    if (exclusive && option === exclusive) { onChange([option]); return; }
    onChange([...value.filter(item => item !== exclusive), option]);
  };
  return (
    <div role="group" aria-label={name} className={gridClass(2)}>
      {options.map(option => (
        <button key={option} type="button" aria-pressed={value.includes(option)} className={chipClass(value.includes(option))} onClick={() => toggle(option)}>
          {labels?.[option] ?? option}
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
