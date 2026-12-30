import { cn } from '@project/components/lib/utils';
import { NativeSelect } from '@project/components/ui/native-select';

/** A filter or sort list. Its label is always above it, on every page and at every width. */
export function FilterSelect({ id, label, value, onChange, all, options, disabled, className }: {
  id?: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  /** The first choice, which turns the filter off, such as "All levels". */
  all?: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label className={cn('block min-w-0', className)}>
      <span className="mb-1 block font-label text-label-sm font-medium text-muted-foreground">{label}</span>
      <NativeSelect id={id} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
        {all && <option value="">{all}</option>}
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </NativeSelect>
    </label>
  );
}
