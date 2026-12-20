import { Check, ExternalLink, Scale } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { ARTICLE_11_URL, SECTION_581_URL, SECTION_596_URL, findingCite, findingTitle, healthCodeFindingHelp, healthCodeFindings, type HealthCodeFinding } from '../lib/health-code';

const linkClass = 'inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline';

/** Inspection form: which Article 11 nuisance conditions the technician found on site. */
export function HealthCodeFindingsPicker({ value, suggested, onChange }: { value: readonly HealthCodeFinding[]; suggested: readonly HealthCodeFinding[]; onChange: (value: HealthCodeFinding[]) => void }) {
  const toggle = (finding: HealthCodeFinding) => onChange(value.includes(finding) ? value.filter(item => item !== finding) : [...value, finding]);
  return (
    <div role="group" aria-label="Health Code findings" className="grid gap-2 md:grid-cols-2">
      {healthCodeFindings.map(finding => {
        const selected = value.includes(finding);
        const hint = !selected && suggested.includes(finding);
        return (
          <button key={finding} type="button" aria-pressed={selected} onClick={() => toggle(finding)}
            className={cn('flex min-h-11 w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected ? 'border-primary bg-primary/5' : hint ? 'border-primary/50 border-dashed bg-background hover:bg-muted' : 'border-input bg-background hover:bg-muted')}>
            <span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border', selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>{selected && <Check className="h-3.5 w-3.5" />}</span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-mono text-xs font-semibold text-primary">{findingCite(finding)}</span>
                {hint && <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">Suggested</span>}
              </span>
              <span className="block text-sm font-semibold">{findingTitle(finding)}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{healthCodeFindingHelp[finding]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Complaint detail: the findings saved on one inspection. */
export function HealthCodeFindingsList({ findings }: { findings: readonly string[] }) {
  if (!findings.length) return null;
  return (
    <div className="mt-4 rounded-xl border bg-muted/40 p-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Scale className="h-3.5 w-3.5" />Health Code findings (Article 11)</p>
      <ul className="mt-2 space-y-1.5">
        {findings.map(finding => (
          <li key={finding} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-mono text-xs font-semibold text-primary">{findingCite(finding)}</span>
            <span className="min-w-0 break-words font-medium">{findingTitle(finding)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Complaint detail: why the complaint is inspected, with links to the code. */
export function HealthCodeBasis() {
  return (
    <div className="mt-4 rounded-xl border p-4 text-sm">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Scale className="h-3.5 w-3.5" />Health Code basis</p>
      <p className="mt-2 leading-6">SF Health Code Article 11, <a href={SECTION_596_URL} target="_blank" rel="noreferrer" className={linkClass}>Sec. 596(a)</a>: a complaint that a nuisance under <a href={SECTION_581_URL} target="_blank" rel="noreferrer" className={linkClass}>Sec. 581</a> exists is inspected to verify it. Record what you find under each inspection.</p>
      <a href={ARTICLE_11_URL} target="_blank" rel="noreferrer" className={cn(linkClass, 'mt-2 min-h-11 sm:min-h-0')}>Read Article 11<ExternalLink className="h-3.5 w-3.5" /></a>
    </div>
  );
}
