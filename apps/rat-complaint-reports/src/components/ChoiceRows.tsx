import type { ReactNode, Ref } from 'react';
import { cn } from '@project/components/lib/utils';

/** The outline around a list of choices, one per row. */
export const choiceRowsClass = 'divide-y divide-border overflow-hidden rounded border border-border bg-surface';

/** One row of a list where each row is a choice, with a radio button or a tick box at the start. */
export const choiceRowClass = (on: boolean) => cn(
  'flex min-h-14 cursor-pointer items-center gap-md px-md py-sm font-body text-body-sm transition-colors duration-state-change ease-state-change has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring',
  on ? 'bg-secondary text-on-secondary' : 'hover:bg-primary/[0.08] active:bg-primary/10',
);

/** The words in a row: what it is, and a smaller line under it. */
export const ChoiceWords = ({ title, detail }: { title: ReactNode; detail?: ReactNode }) => (
  <span className="min-w-0">
    <span className="block break-words font-medium">{title}</span>
    {detail && <span className="block font-body text-body-sm text-muted-foreground">{detail}</span>}
  </span>
);

/** One of several choices where only one can be picked. Tapping anywhere on the row picks it. */
export function RadioRow({ name, value, checked, required, title, detail, inputRef, onPick }: {
  name: string;
  value: string;
  checked: boolean;
  required?: boolean;
  title: ReactNode;
  detail?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  onPick: () => void;
}) {
  return (
    <label className={choiceRowClass(checked)}>
      <input ref={inputRef} type="radio" name={name} value={value} required={required} checked={checked} onChange={onPick} className="size-5 shrink-0 accent-primary focus-visible:outline-none" />
      <ChoiceWords title={title} detail={detail} />
    </label>
  );
}
