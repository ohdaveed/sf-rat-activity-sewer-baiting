import { sfDateTime } from '../lib/activity-row';
import type { PesticideCorrection } from '../lib/pesticide';
import { Disclosure } from '@project/components/ui/disclosure';

const showTime = (value: string) => sfDateTime(value) || 'Time not recorded';

/** What was corrected, by whom, when and, if it was given, why. */
export function CorrectionHistory({ items }: { items: readonly PesticideCorrection[] }) {
  if (!items.length) return null;
  return (
    <Disclosure look="plain" className="w-full text-sm" rowClassName="text-muted-foreground" label={`Corrected ${items.length === 1 ? 'once' : `${items.length} times`}`}>
      <ol className="space-y-2">
        {items.map(change => <li key={change.at} className="break-words">{change.was} → {change.now}<span className="block text-muted-foreground">{[change.reason, change.by, showTime(change.at)].filter(Boolean).join(' · ')}</span></li>)}
      </ol>
    </Disclosure>
  );
}
