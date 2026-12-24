import type { PesticideCorrection } from '../lib/pesticide';

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });
const showTime = (value: string) => (Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) : 'Time not recorded');

/** What was corrected, by whom, when and, if it was given, why. */
export function CorrectionHistory({ items }: { items: readonly PesticideCorrection[] }) {
  if (!items.length) return null;
  return (
    <details className="w-full text-sm">
      <summary className="cursor-pointer py-3 text-muted-foreground">Corrected {items.length === 1 ? 'once' : `${items.length} times`}</summary>
      <ol className="space-y-2 pb-2">
        {items.map(change => <li key={change.at} className="break-words">{change.was} → {change.now}<span className="block text-muted-foreground">{[change.reason, change.by, showTime(change.at)].filter(Boolean).join(' · ')}</span></li>)}
      </ol>
    </details>
  );
}
