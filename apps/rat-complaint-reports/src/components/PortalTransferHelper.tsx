import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { Input } from '@project/components/ui/input';
import { SegmentedButtons } from '@project/components/ui/segmented-buttons';
import { CopyButton } from './CopyButton';
import { usePur } from './PurStatus';
import { PESTICIDES } from '../lib/pesticide';
import type { listPortalTransfers } from '../lib/portal-transfer.functions';

type PageData = Awaited<ReturnType<typeof listPortalTransfers>>;
type Entry = PageData['records'][number];
const AGENCY = 'DPH | Sub-agency - DPH VECTOR CONTROL';
const TARGET = 'Insects-mosquitoes';
const APPLICATION_TYPE = 'CODE 50 - PUBLIC HEALTH PEST CONTROL';
const PRODUCTS = {
  oil: 'COCOBEAR - 8329-  93-AA (PRODNO63904)',
  fourstar: 'FOURSTAR BRIQUETS - 83362- 3-AA (PRODNO60711)',
  bti: 'FOURSTAR BTI BRIQUETS - 83362- 2-AA- 89459 (PRODNO67599)',
};
/** The first two parts of an EPA number name the product, so "83362-3" and "83362- 3-AA" are the same one. */
const epaProduct = (text: string) => text.match(/(\d+)\s*-\s*(\d+)/)?.slice(1).join('-') ?? '';
const dateLabel = (value: string) => {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) return `${dateOnly[2]}/${dateOnly[3]}/${dateOnly[1]}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date not recorded' : new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: '2-digit', day: '2-digit', year: 'numeric' }).format(date);
};
const amountText = (value: number | null) => value == null ? 'Amount not recorded' : String(value);

export function PortalTransferHelper({ data, all, onAllChange, onNext, onPrevious, canPrevious }: {
  data: PageData; all: boolean; onAllChange: (all: boolean) => void; onNext: () => void; onPrevious: () => void; canPrevious: boolean;
}) {
  return <section className="space-y-4" aria-labelledby="portal-transfer-title">
    <header className="space-y-1"><h2 id="portal-transfer-title" className="font-headline text-headline-sm">Pesticide portal transfer helper</h2><p className="font-body text-body-sm text-muted-foreground">Copy each application into the state portal. Choose the date from its calendar pop-up; it must be today or earlier and within the batch date range.</p></header>
    <SharedDefaults />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SegmentedButtons label="Show records" value={all ? 'all' : 'needs'} options={[{ value: 'needs', label: 'Needs Entry' }, { value: 'all', label: 'All' }]} onChange={value => onAllChange(value === 'all')} />
      <p className="font-body text-body-sm text-muted-foreground">{all ? 'Showing all matching applications.' : 'Showing applications not yet marked as entered in PUR.'}</p>
    </div>
    {data.records.length ? <ul className="space-y-4" aria-label="Pesticide applications">
      {data.records.map(entry => <TransferCard key={entry.id} entry={entry} />)}
    </ul> : <div className="rounded-lg border border-border bg-surface p-5 font-body text-body-sm text-muted-foreground">{all ? 'No Cocobear Oil or FourStar Briquet applications were found.' : 'No matching applications need entry.'}</div>}
    <nav aria-label="Transfer pages" className="flex justify-between gap-3 border-t border-border pt-3">
      <Button type="button" variant="outline" className="min-h-tap" disabled={!canPrevious} onClick={onPrevious}><ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />Previous</Button>
      <Button type="button" variant="outline" className="min-h-tap" disabled={!data.hasMore} onClick={onNext}>Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
    </nav>
  </section>;
}

function SharedDefaults() {
  return <aside aria-label="Shared portal defaults" className="sticky top-16 z-10 rounded-lg border border-primary/30 bg-secondary p-3 shadow-sm">
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-label text-label-md font-semibold">Shared defaults</h3><span className="font-body text-xs text-muted-foreground">Use these for every application</span></div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <DefaultValue number="1" label="Agency" value={AGENCY} />
      <DefaultValue number="8" label="Target pest" value={TARGET} />
      <DefaultValue number="9" label="Application type" value={APPLICATION_TYPE} />
      <div className="rounded border border-border bg-card p-2"><p className="font-label text-label-sm text-muted-foreground">Date rule</p><p className="font-body text-body-sm">mm/dd/yyyy · choose from calendar</p></div>
    </div>
  </aside>;
}

function DefaultValue({ number, label, value }: { number: string; label: string; value: string }) {
  return <div className="flex min-w-0 items-center justify-between gap-1 rounded border border-border bg-card p-2"><p className="min-w-0"><span className="font-label text-label-sm text-muted-foreground">{number}. {label}</span><span className="block break-words font-body text-xs">{value}</span></p><CopyButton className="min-h-11 shrink-0 px-2" aria-label={`Copy ${label}`} done={`${label} copied.`} text={() => value}>Copy</CopyButton></div>;
}

function TransferCard({ entry }: { entry: Entry }) {
  const oil = entry.product.toLowerCase().includes('cocobear');
  const pur = usePur([entry], entry.location);
  const accent = oil ? 'border-l-primary' : 'border-l-success';
  return <li className={`min-w-0 rounded-lg border border-border border-l-4 ${accent} bg-surface p-4 shadow-sm`}>
    <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="font-label text-label-sm text-muted-foreground">{oil ? 'Cocobear Oil' : 'FourStar Briquet'}</p><h3 className="font-label text-label-lg font-semibold">{entry.location || 'Location not recorded'}</h3><p className="font-body text-xs text-muted-foreground">Applied {dateLabel(entry.appliedAt)}</p></div><EntryStatus pur={pur} /></div>
    <ol className="space-y-2 border-t border-border pt-3">
      <PortalRow n="1" label="Agency" value={AGENCY} />
      <CopiedRow n="2" label="Applicator" value={entry.applicator} />
      <CopiedRow n="3" label="Location" value={entry.location || 'Location not recorded'} />
      <CopiedRow n="4" label="Location comments" value={entry.locationComments || 'None'} />
      <PortalRow n="5" label="Date applied" value={dateLabel(entry.appliedAt)} hint="Select this date in the portal calendar." />
      <ProductRow oil={oil} registration={entry.registration} />
      <PortalRow n="7" label="Application method" value={oil ? 'SPRAY (D0)' : 'BAIT (BAITS, PASTES) (E0)'} />
      <PortalRow n="8" label="Target pest" value={TARGET} />
      <PortalRow n="9" label="Application type" value={APPLICATION_TYPE} />
      {entry.unit !== PESTICIDES[oil ? 'CocoBear Oil' : 'FourStar Briquet'].unit ? <OtherUnitAmount amount={entry.amount} unit={entry.unit} portalUnit={oil ? 'fluid ounces' : 'ounces'} /> : oil ? <OilAmount amount={entry.amount} /> : <BriquetAmount amount={entry.amount} />}
      <PortalRow n="11" label="Units used" value={oil ? 'Fluid Ounces (liquid)' : 'Ounces (solid)'} />
    </ol>
  </li>;
}

function PortalRow({ n, label, value, hint }: { n: string; label: string; value: string; hint?: string }) {
  return <li className="grid min-w-0 grid-cols-1 items-center gap-x-2 border-b border-border/70 pb-2 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1fr)_auto]"><p className="col-span-1 min-w-0 sm:col-span-1"><span className="font-label text-label-sm font-medium">{n}. {label}</span>{hint && <span className="ml-2 text-xs text-muted-foreground">{hint}</span>}</p><p className="col-span-1 min-w-0 break-words font-body text-body-sm sm:col-span-1">{value}</p>{value !== 'Date not recorded' && <CopyButton className="min-h-11 px-2" aria-label={`Copy ${label}`} done={`${label} copied.`} text={() => value}>Copy</CopyButton>}</li>;
}

function CopiedRow({ n, label, value }: { n: string; label: string; value: string }) {
  return <li className="grid min-w-0 grid-cols-1 items-center gap-x-2 border-b border-border/70 pb-2 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1fr)_auto]"><span className="font-label text-label-sm font-medium">{n}. {label}</span><span className="min-w-0 break-words font-body text-body-sm">{value}</span><CopyButton className="min-h-11 px-2" aria-label={`Copy ${label}`} done={`${label} copied.`} text={() => value}>Copy</CopyButton></li>;
}

function ProductRow({ oil, registration }: { oil: boolean; registration: string }) {
  const choices = oil ? [PRODUCTS.oil] : [PRODUCTS.fourstar, PRODUCTS.bti];
  const logged = epaProduct(registration);
  const isLogged = (value: string) => logged !== '' && epaProduct(value) === logged;
  const registered = registration.trim() || 'not recorded';
  return <li className="grid min-w-0 grid-cols-1 items-start gap-x-2 border-b border-border/70 pb-2 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1fr)_auto]"><span className="font-label text-label-sm font-medium">6. Product applied</span><div className="min-w-0 space-y-2"><p className="font-body text-body-sm">Logged EPA number: {registered}</p>{!choices.some(isLogged) && <p className="font-body text-body-sm text-muted-foreground">This number matches no product here. Check the label before you choose.</p>}{choices.map((value, index) => <div key={value}><p className="break-all whitespace-pre-wrap font-mono text-xs">{value}</p>{!oil && isLogged(value) && <p className="font-label text-label-sm font-medium">Option {index + 1} matches the logged number.</p>}</div>)}</div><div className="flex flex-col gap-1">{choices.map((value, index) => <CopyButton key={value} className="min-h-11 px-2" aria-label={`Copy product option ${index + 1}`} done="Product copied." text={() => value}>{oil ? 'Copy' : `Copy ${index + 1}`}</CopyButton>)}</div></li>;
}

/** An application logged as "Other" can use any unit, such as mL. Its number is wrong in the portal's unit, so it can't be copied. */
function OtherUnitAmount({ amount, unit, portalUnit }: { amount: number | null; unit: string; portalUnit: string }) {
  return <li className="grid min-w-0 grid-cols-1 items-start gap-x-2 border-b border-border/70 pb-2 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1fr)]"><span className="font-label text-label-sm font-medium">10. Amount used</span><div className="min-w-0"><p className="font-body text-body-sm">Logged: {amountText(amount)} {unit || '(unit not recorded)'}</p><p className="font-body text-body-sm text-muted-foreground">The portal needs {portalUnit}. Convert this amount before you enter it.</p></div></li>;
}

function OilAmount({ amount }: { amount: number | null }) {
  return <li className="grid min-w-0 grid-cols-1 items-start gap-x-2 border-b border-border/70 pb-2 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1fr)_auto]"><span className="font-label text-label-sm font-medium">10. Amount used</span><div className="min-w-0"><p className="font-body text-body-sm">Logged: {amountText(amount)}</p><div className="mt-1 flex flex-wrap gap-1">{['0.33', '0.34', '0.50', '1.00'].map(value => <CopyButton key={value} className="min-h-11 px-2" done={`Dose ${value} copied.`} aria-label={`Copy common dose ${value}`} text={() => value}>{value}</CopyButton>)}</div></div><CopyButton className="min-h-11 px-2" disabled={amount === null} aria-label="Copy logged amount" done="Amount copied." text={() => amountText(amount)}>Copy</CopyButton></li>;
}

function BriquetAmount({ amount }: { amount: number | null }) {
  const [ozEach, setOzEach] = useState('0.12');
  const count = amount ?? 0;
  const rate = Number(ozEach);
  // An empty box reads as 0, which would copy 0 oz.
  const canCalculate = amount !== null && Number.isFinite(rate) && rate > 0;
  const calculated = useMemo(() => canCalculate ? String(Number((count * rate).toFixed(4))) : '', [count, rate, canCalculate]);
  return <li className="grid min-w-0 grid-cols-1 items-start gap-x-2 border-b border-border/70 pb-2 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1fr)_auto]"><span className="font-label text-label-sm font-medium">10. Amount used</span><div className="min-w-0 space-y-2"><p className="font-body text-body-sm">Logged briquet count: {amountText(amount)}</p><label className="flex flex-wrap items-center gap-2 font-body text-body-sm">Oz per briquet<Input type="number" inputMode="decimal" min="0" step="0.01" value={ozEach} onChange={event => setOzEach(event.target.value)} className="h-11 w-24" /></label><p className="font-label text-label-sm tabular-nums">{canCalculate ? `${amountText(amount)} × ${ozEach} = ${calculated} oz` : 'Enter a valid rate and logged count to calculate.'}</p></div><CopyButton className="min-h-11 px-2" disabled={!canCalculate} aria-label="Copy calculated ounces" done="Calculated amount copied." text={() => calculated}>Copy</CopyButton></li>;
}

function EntryStatus({ pur }: { pur: ReturnType<typeof usePur> }) {
  const disabled = pur.save.isPending || (!pur.inPur && !pur.due);
  return <label className="inline-flex min-h-11 items-center gap-2 font-label text-label-sm">
    <Checkbox checked={pur.inPur} disabled={disabled} aria-label="Mark as entered in portal" onCheckedChange={checked => {
      if (checked) pur.save.mutate(undefined);
      else if (pur.last) pur.save.mutate(pur.last.at);
    }} />
    {pur.save.isPending ? 'Saving…' : pur.inPur ? 'Entered in portal' : 'Mark as entered in portal'}
  </label>;
}
