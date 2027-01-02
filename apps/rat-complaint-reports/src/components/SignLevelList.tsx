import { useContext, useEffect, useId, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { FieldDescriptionContext } from '@project/components/lib/form-a11y';
import { cn } from '@project/components/lib/utils';
import { SIGN_LEVELS, highestSignLevel, pickSignLevels, type SignLevel, type SignLevelMap } from '../lib/sign-levels';
import { ChoiceChips, FieldError } from './field-controls';

/** Tap a sign to add it to the list, then give it a level. The highest level becomes the overall one. */
export function SignLevelList<T extends string>({ options, signs, levels, onChange, labels, showMissing = false, counts }: {
  options: readonly T[];
  signs: readonly T[];
  levels: SignLevelMap;
  onChange: (signs: T[], levels: SignLevelMap) => void;
  /** Labels shown to technicians while stored values stay unchanged. */
  labels?: Partial<Record<T, string>>;
  /** Marks every sign that has no level yet, after a failed save. */
  showMissing?: boolean;
  /** Signs to count instead of rate, and what each level is called for them. */
  counts?: { signs: readonly string[]; labels: Record<SignLevel, string> };
}) {
  const errorId = useId();
  const { 'aria-describedby': describedBy } = useContext(FieldDescriptionContext);
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef<T | null>(null);
  const remaining = options.filter(option => !signs.includes(option));
  const overall = highestSignLevel(signs, levels);

  // The tapped button is gone after a sign moves, so follow it: to its level choices, or back to its add button.
  useEffect(() => {
    const sign = moved.current;
    if (!sign) return;
    moved.current = null;
    const box = [...(root.current?.querySelectorAll<HTMLElement>('[data-sign]') ?? [])].find(item => item.dataset.sign === sign);
    (box?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ?? box)?.focus({ preventScroll: true });
    box?.scrollIntoView({ block: 'nearest' });
  }, [signs]);

  const add = (sign: T) => { moved.current = sign; onChange([...signs, sign], levels); };
  const remove = (sign: T) => {
    const next = signs.filter(item => item !== sign);
    moved.current = sign;
    onChange(next, pickSignLevels(next, levels));
  };

  return (
    <div ref={root} className="space-y-3">
      {remaining.length > 0 && (
        <div role="group" aria-label="Add a sign" aria-describedby={describedBy} className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
          {remaining.map(sign => (
            <button
              key={sign}
              type="button"
              data-sign={sign}
              onClick={() => add(sign)}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-left text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />{labels?.[sign] ?? sign}
            </button>
          ))}
        </div>
      )}
      {signs.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Your list ({signs.length})</p>
          <ul className="space-y-2">
            {signs.map(sign => {
              const level = levels[sign];
              const missing = showMissing && !level;
              const counted = counts?.signs.includes(sign);
              return (
                <li key={sign} data-sign={sign} data-answer-here={missing || undefined} className={cn('scroll-mb-32 scroll-mt-20 rounded-lg border bg-background p-3 pt-1.5', missing && 'border-destructive')}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 break-words text-sm font-semibold">
                      {labels?.[sign] ?? sign}{!level && <span className="font-normal text-muted-foreground"> · {counted ? 'How many?' : 'How much activity?'}</span>}
                    </p>
                    <button
                      type="button"
                      aria-label={`Remove ${sign}`}
                      onClick={() => remove(sign)}
                      className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div role="group" aria-label={sign} aria-describedby={missing ? `${errorId}-${options.indexOf(sign)}` : undefined}>
                    <ChoiceChips name={counted ? `${sign}, how many` : `${sign} activity level`} columns={3} options={SIGN_LEVELS} labels={counted ? counts?.labels : undefined} value={level} onChange={value => onChange([...signs], { ...levels, [sign]: value })} />
                    {missing && <FieldError id={`${errorId}-${options.indexOf(sign)}`} className="mt-1.5">{counted ? `Choose how many for ${sign}.` : `Choose a level for ${sign}.`}</FieldError>}
                  </div>
                </li>
              );
            })}
          </ul>
          {overall && <p className="text-sm text-muted-foreground">Overall level: <span className="font-semibold text-foreground">{overall}</span>, the highest in your list.</p>}
        </div>
      )}
    </div>
  );
}
