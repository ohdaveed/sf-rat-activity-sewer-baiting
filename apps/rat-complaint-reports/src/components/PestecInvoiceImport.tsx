import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw } from 'lucide-react';
import { Banner } from '@project/components/ui/banner';
import { Button } from '@project/components/ui/button';
import { DialogFooter } from '@project/components/ui/dialog';
import { Disclosure } from '@project/components/ui/disclosure';
import { Input } from '@project/components/ui/input';
import { NativeSelect } from '@project/components/ui/native-select';
import { Progress } from '@project/components/ui/progress';
import { SearchBar } from '@project/components/ui/search-bar';
import { Spinner } from '@project/components/ui/spinner';
import { MOSQUITO_ALERT_DAYS, PESTEC_VISIT_TYPES } from '../lib/pestec-csv';
import { importPestecVisitsBatch } from '../lib/pestec-csv.functions';
import type { PestecCsvImportContext } from '../lib/pestec-csv.server';
import {
  blankRow, findRequests, invoiceKey, isBaited, listProblems, madeBy, ouncesFit, readEvidence, reasonNotBaited, reportedOnForm, requestAfterDayChange, requestsAt, rowProblems, stillNeeded, suggestedAnswers, toVisit, unitsIn,
  type InvoiceOrder, type InvoiceRow, type OrderAnswers, type RequestChoice, type RowProblem,
} from '../lib/pestec-invoice';
import { createInvoiceReadProgress, dropPictures, readPestecInvoice, type InvoiceReadProgress, type InvoiceStep, type ReadInvoice, type SheetPicture } from '../lib/read-pestec-invoice';
import { formatFullDay } from '../lib/dates';
import { sfDayOf } from '../lib/pestec-timing';
import { choiceRowsClass, RadioRow } from './ChoiceRows';
import { EditPencil } from './EditPencil';
import { Field, fieldInputClass, ToggleRow } from './field-controls';

const plural = (total: number, word: string) => `${total} ${word}${total === 1 ? '' : 's'}`;
const ounces = (amount: number) => amount.toLocaleString('en-US', { maximumFractionDigits: 4 });
const rowName = (row: InvoiceRow) => (row.number === null ? 'Row with no number' : `Row ${row.number}`);
const idLine = (row: InvoiceRow) => [row.nodeId && `Node ID ${row.nodeId}`, row.pucId && `PUC ID ${row.pucId}`].filter(Boolean).join(' · ') || 'No ID';
const baitLine = (row: InvoiceRow) => (row.applied || row.consumed ? `${row.applied || '–'} applied, ${row.consumed || '–'} consumed` : 'No bait');

type EditableField = RowProblem['field'];
const LABELS: Record<EditableField, string> = {
  nodeId: 'Node ID', pucId: 'PUC ID', address: 'Address or cross street', applied: 'Bait applied', consumed: 'Bait consumed', evidence: 'Evidence of activity',
};
const EVERY_FIELD: EditableField[] = ['nodeId', 'pucId', 'address', 'applied', 'consumed', 'evidence'];
const WIDE = new Set<EditableField>(['address', 'evidence']);

/** The boxes for one row. `only` keeps it to the answers that need a look. */
function RowFields({ row, only, onChange }: { row: InvoiceRow; only?: EditableField[]; onChange: (change: Partial<InvoiceRow>) => void }) {
  const problems = rowProblems(row);
  const fields = EVERY_FIELD.filter(field => !only || only.includes(field));
  return (
    <div className="grid grid-cols-2 gap-md">
      {fields.map(field => {
        const id = `${row.id}-${field}`;
        return (
          <Field key={field} label={LABELS[field]} htmlFor={id} className={WIDE.has(field) ? 'col-span-2' : undefined}
            error={problems.find(problem => problem.field === field)?.message} hint={row.unsure.includes(field as InvoiceRow['unsure'][number]) ? 'Hard to read. Check it against the sheet.' : undefined}>
            <Input id={id} value={row[field]} autoComplete="off" inputMode={field === 'nodeId' || field === 'applied' || field === 'consumed' ? 'numeric' : undefined} className={fieldInputClass} onChange={event => onChange({ [field]: event.target.value })} />
          </Field>
        );
      })}
    </div>
  );
}

/** Which baiting request the order answers. Requests at the job's own address come first. */
function RequestPicker({ order, requests: all, value, onPick }: { order: InvoiceOrder; requests: RequestChoice[]; value: string | null; onPick: (requestNumber: string) => void }) {
  const [search, setSearch] = useState('');
  const requests = useMemo(() => madeBy(all, order.day), [all, order.day]);
  const nearby = useMemo(() => requestsAt(requests, order.place), [requests, order.place]);
  const found = search.trim() ? findRequests(requests, search) : nearby;
  const picked = value && !found.some(item => item.requestNumber === value) ? requests.filter(item => item.requestNumber === value) : [];
  const name = `request-${order.orderNumber}`;
  return (
    <fieldset className="space-y-sm">
      <legend className="font-label text-label-md font-medium">Which baiting request is this for?</legend>
      {order.day && <p className="font-body text-body-sm text-muted-foreground">Requests made after {formatFullDay(order.day)} aren’t listed.</p>}
      <SearchBar value={search} onValueChange={setSearch} placeholder="Search address or request number" aria-label={`Search baiting requests for order ${order.orderNumber}`} />
      {search.trim() && !found.length && <p role="status" className="font-body text-body-sm text-muted-foreground">No baiting request matches.</p>}
      <div className={choiceRowsClass}>
        {[...picked, ...found].map(item => <RadioRow key={item.requestNumber} name={name} value={item.requestNumber} checked={value === item.requestNumber} title={item.address || 'No address'} detail={[item.requestNumber, item.day && `made ${formatFullDay(item.day)}`].filter(Boolean).join(' · ')} onPick={() => onPick(item.requestNumber)} />)}
        <RadioRow name={name} value="" checked={value === ''} title="Routine service" detail="Not for a baiting request" onPick={() => onPick('')} />
      </div>
    </fieldset>
  );
}

/** Pestec's own page, to check the rows against. */
function SheetPictures({ pictures, orderNumber }: { pictures: SheetPicture[]; orderNumber: string }) {
  if (!pictures.length) return null;
  return (
    <Disclosure label="Pestec’s log sheet">
      <div tabIndex={0} role="region" aria-label={`Log sheet for order ${orderNumber}`} className="max-h-[70vh] overflow-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {pictures.map(picture => <img key={picture.url} src={picture.url} width={picture.width} height={picture.height} alt={`Pestec’s log sheet for order ${orderNumber}. Its rows are listed on this page.`} className="h-auto w-[56rem] max-w-none" />)}
      </div>
    </Disclosure>
  );
}

function OrderCard({ order, answers, context, pictures, disabled, onOrder, onAnswers }: {
  order: InvoiceOrder; answers: OrderAnswers; context: PestecCsvImportContext; pictures: SheetPicture[]; disabled: boolean;
  onOrder: (order: InvoiceOrder) => void; onAnswers: (change: Partial<OrderAnswers>) => void;
}) {
  // A row stays in the "to fix" list once it is there, so its box doesn't vanish while someone types in it.
  const [asked] = useState(() => new Map(order.rows.flatMap(row => {
    const fields = [...new Set<EditableField>([...rowProblems(row).map(problem => problem.field), ...row.unsure])];
    return fields.length ? [[row.id, fields] as const] : [];
  })));
  const [editing, setEditing] = useState<string | null>(null);
  const today = sfDayOf(new Date());
  const change = (id: string, next: Partial<InvoiceRow>) => onOrder({ ...order, rows: order.rows.map(row => (row.id === id ? { ...row, ...next } : row)) });
  const total = unitsIn(order.rows);
  const wrong = listProblems(order);
  const onForm = reportedOnForm(order, answers.requestNumber, context.formVisits);
  const mosquitoes = order.rows.some(row => readEvidence(row.evidence).mosquitoes);
  const needed = stillNeeded(order, answers, today);
  const toFix = order.rows.filter(row => asked.has(row.id));
  const later = order.rows.filter(row => !asked.has(row.id) && rowProblems(row).length && row.id !== editing).length;

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-lg">
      <p className="font-body text-body-sm tabular-nums text-muted-foreground">
        {plural(order.rows.length, 'manhole')}, {order.rows.filter(isBaited).length} baited. Location rows total: {total} each applied. Printed invoice total: {order.units === null ? 'not listed' : `${order.units} each`}{typeof order.ounces === 'number' && `, ${ounces(order.ounces)} oz undiluted`}.
        {!wrong.length && order.units !== null && ' Totals match.'}
        {typeof order.ounces !== 'number' ? ' The invoice’s ounces couldn’t be read, so only the count is saved.' : !ouncesFit(order) && ' The ounces are saved only when the totals match.'}
      </p>

      {wrong.length > 0 && (
        <Banner tone={answers.listChecked ? 'warning' : 'error'} announce="politely" title="These rows don’t match the sheet">
          {wrong.map(problem => <p key={problem}>{problem}</p>)}
          <p>Open the log sheet, then fix, add or remove a row.</p>
        </Banner>
      )}
      {wrong.length > 0 && <ToggleRow id={`checked-${order.orderNumber}`} checked={answers.listChecked} onChange={listChecked => onAnswers({ listChecked })} label="I checked every row" description="The rows are right, and the mistake is on Pestec’s sheet." />}

      {(!order.day || order.day > today) && (
        <Field label="Work date" htmlFor={`day-${order.orderNumber}`} required error={order.day ? 'This date is in the future.' : undefined}>
          <Input id={`day-${order.orderNumber}`} type="date" max={today} value={order.day} className={fieldInputClass} onChange={event => {
            const day = event.target.value;
            onOrder({ ...order, day });
            onAnswers({ requestNumber: requestAfterDayChange(context.requests, answers.requestNumber, day) });
          }} />
        </Field>
      )}
      {order.otherDay && <Banner>The log sheet says {formatFullDay(order.otherDay)}, but the report page says {formatFullDay(order.day)}. The report page’s date is saved.</Banner>}

      {toFix.length > 0 && (
        <section className="space-y-sm" aria-label={`Rows to check in order ${order.orderNumber}`}>
          <h4 className="font-label text-label-md font-medium">{plural(toFix.length, 'row')} to check</h4>
          <ul className="space-y-md">
            {toFix.map(row => (
              <li key={row.id} className="space-y-md rounded border border-border p-md">
                <RowWords row={row} />
                <RowFields row={row} only={asked.get(row.id)} onChange={next => change(row.id, next)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <RequestPicker order={order} requests={context.requests} value={answers.requestNumber} onPick={requestNumber => onAnswers({ requestNumber })} />
      {onForm && <Banner title="Pestec already reported this visit">Pestec’s own form has a report for {onForm.requestNumber} on {formatFullDay(onForm.dateResponded)}. Saving this order too counts the bait twice.</Banner>}

      <Field label="Visit type" htmlFor={`type-${order.orderNumber}`} required>
        <NativeSelect id={`type-${order.orderNumber}`} value={answers.visitType} onChange={event => onAnswers({ visitType: event.target.value as OrderAnswers['visitType'] })}>
          <option value="">Choose</option>
          {PESTEC_VISIT_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
        </NativeSelect>
      </Field>
      {mosquitoes && answers.requestNumber !== null && (
        <p className="font-body text-body-sm text-muted-foreground">
          {answers.requestNumber ? `Saving emails the Mosquito alerts list if the visit was in the last ${MOSQUITO_ALERT_DAYS} days.` : 'The mosquitoes are saved, but no alert email goes out for routine service.'}
        </p>
      )}

      <SheetPictures pictures={pictures} orderNumber={order.orderNumber} />
      <ToggleRow id={`count-${order.orderNumber}`} checked={answers.rowCount === order.rows.length} onChange={checked => onAnswers({ rowCount: checked ? order.rows.length : null })}
        label={`The log sheet has ${plural(order.rows.length, 'row')}`} description="Open it and look at the last row’s number. A row missed at the end can’t be found any other way." />
      <Disclosure label={`All ${plural(order.rows.length, 'row')}${later ? `, ${later} to fix` : ''}`} bodyClassName="p-0">
        <ul className="divide-y divide-border">
          {order.rows.map(row => (
            <li key={row.id} className="p-md">
              <div className="flex items-start justify-between gap-sm">
                <RowWords row={row} />
                {editing !== row.id && <EditPencil label={`Edit ${rowName(row).toLowerCase()}`} className="-mr-sm -mt-sm" onClick={() => setEditing(row.id)} />}
              </div>
              {editing === row.id && (
                <div className="mt-md space-y-md">
                  <RowFields row={row} onChange={next => change(row.id, next)} />
                  <div className="flex flex-wrap justify-end gap-sm">
                    <Button type="button" variant="ghost" className="h-11 text-destructive" onClick={() => { setEditing(null); onOrder({ ...order, rows: order.rows.filter(item => item.id !== row.id) }); }}>Remove row</Button>
                    <Button type="button" variant="outline" className="h-11" onClick={() => setEditing(null)}>Done</Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="border-t border-border p-md">
          <Button type="button" variant="outline" className="h-11" onClick={() => {
            // A new row takes the first number that is missing.
            const have = new Set(order.rows.map(row => row.number));
            let number = 1;
            while (have.has(number)) number += 1;
            const row = { ...blankRow(), number };
            onOrder({ ...order, rows: [...order.rows, row].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity)) });
            setEditing(row.id);
          }}><Plus aria-hidden="true" />Add a row</Button>
        </div>
      </Disclosure>
      <p role="status" className="font-body text-body-sm">{needed.length ? `Still needed: ${needed.join(', ')}.` : 'Ready to save.'}</p>
    </fieldset>
  );
}

const RowWords = ({ row }: { row: InvoiceRow }) => {
  const reason = reasonNotBaited(row);
  return (
    <div className="min-w-0 break-words font-body text-body-sm tabular-nums">
      <p className="font-medium">{rowName(row)}{row.address && `: ${row.address}`}</p>
      <p className="text-muted-foreground">{idLine(row)}</p>
      <p className="text-muted-foreground">{baitLine(row)}{row.evidence && ` · ${row.evidence}`}{reason && ` · Not baited: ${reason}`}</p>
    </div>
  );
};

type Saved = { state: 'saved' | 'failed'; message: string };

export function PestecInvoiceReview({ invoice, context, onBusy, onApproved }: { invoice: ReadInvoice; context: PestecCsvImportContext; onBusy: (busy: boolean) => void; onApproved?: (orders: InvoiceOrder[]) => Promise<void> }) {
  const queryClient = useQueryClient();
  const [orders, setOrders] = useState(invoice.orders);
  const [answers, setAnswers] = useState<Record<string, OrderAnswers>>({});
  const [results, setResults] = useState<Record<string, Saved>>({});
  const [saving, setSaving] = useState('');
  // As it was when the file was read. A save on this page shows its own result.
  const [savedBefore] = useState(() => new Map(context.savedVisits.map(visit => [visit.submissionKey, visit])));
  const top = useRef<HTMLDivElement>(null);
  const today = sfDayOf(new Date());

  const stateOf = (order: InvoiceOrder) => {
    const before = savedBefore.get(invoiceKey(order.orderNumber));
    if (results[order.orderNumber]?.state === 'saved') return 'saved';
    if (before?.finished && before.rows.length >= order.rows.length && order.rows.length) return 'before';
    if (!order.orderNumber || !order.rows.length) return 'unread';
    return stillNeeded(order, answers[order.orderNumber] ?? suggestedAnswers(order), today).length ? 'open' : 'ready';
  };
  const ready = orders.filter(order => stateOf(order) === 'ready');
  const open = orders.filter(order => stateOf(order) === 'open').length;
  const wholeInvoiceReady = orders.every(order => ['ready', 'before', 'saved'].includes(stateOf(order)));

  const save = async () => {
    onBusy(true);
    let failed = false;
    try {
      for (const order of ready) {
        const { requestNumber, visitType } = answers[order.orderNumber] ?? suggestedAnswers(order);
        setSaving(order.orderNumber);
        let result: Saved;
        try {
          const saved = await importPestecVisitsBatch({ data: { visits: [toVisit(order, { requestNumber: requestNumber ?? '', visitType: visitType || 'Other' })] } });
          const done = saved.visitsCreated + saved.skippedDuplicates > 0;
          result = {
            state: done ? 'saved' : 'failed',
            message: [done && (saved.visitsCreated ? `Saved ${plural(saved.locationsCreated, 'manhole')}.` : 'This order was already saved.'), ...saved.failed.map(item => item.error)].filter(Boolean).join(' ') || 'This order was not saved. Try again.',
          };
        } catch (error) {
          result = { state: 'failed', message: error instanceof Error ? error.message : 'This order was not saved. Try again.' };
        }
        if (result.state === 'failed') failed = true;
        setResults(before => ({ ...before, [order.orderNumber]: result }));
      }
      if (wholeInvoiceReady && !failed) await onApproved?.(orders);
      await Promise.all(['pestecTreatmentVisits', 'activityMap', 'complaints', 'pestecCsvImport'].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
    } finally {
      setSaving('');
      onBusy(false);
      top.current?.focus();
    }
  };

  const card = (order: InvoiceOrder): ReactNode => {
    const state = stateOf(order);
    const result = results[order.orderNumber];
    if (state === 'saved') return <Banner tone="success" announce="off">{result!.message}</Banner>;
    if (state === 'before') return <p className="font-body text-body-sm text-muted-foreground">Already saved from an earlier upload. Nothing to do.</p>;
    if (state === 'unread') return <Banner tone="error" announce="off">{order.rows.length ? 'The order number on this log sheet couldn’t be read, so it can’t be saved here.' : 'The log sheet for this order couldn’t be read, so it can’t be saved here.'} Ask Pestec for a clearer copy, or import a spreadsheet.</Banner>;
    return (
      <>
        {result?.state === 'failed' && <Banner tone="error" announce="off">{result.message}</Banner>}
        <OrderCard
          order={order} answers={answers[order.orderNumber] ?? suggestedAnswers(order)} context={context} disabled={Boolean(saving)}
          pictures={invoice.pictures.filter(picture => picture.orderNumber === order.orderNumber)}
          onOrder={next => setOrders(before => before.map(item => (item.orderNumber === order.orderNumber ? next : item)))}
          onAnswers={change => setAnswers(before => ({ ...before, [order.orderNumber]: { ...(before[order.orderNumber] ?? suggestedAnswers(order)), ...change } }))}
        />
      </>
    );
  };

  const savedNow = orders.filter(order => stateOf(order) === 'saved').length;
  return (
    <>
      <div ref={top} tabIndex={-1} role="status" className="font-body text-body-sm focus:outline-none">
        {saving ? `Saving order ${saving}…` : savedNow ? `Saved ${savedNow} of ${plural(orders.length, 'order')}.` : `This invoice has ${plural(orders.length, 'order')}. Each one is saved as its own visit.`}
      </div>
      <ul className="space-y-lg">
        {orders.map((order, index) => (
          <li key={order.orderNumber || `unread-${index}`} className="space-y-md rounded border border-border bg-surface p-lg">
            <div>
              <h3 className="font-label text-label-lg font-semibold tabular-nums">Order {order.orderNumber || 'with no number'}</h3>
              <p className="break-words font-body text-body-sm text-muted-foreground">{[formatFullDay(order.day), order.place].filter(Boolean).join(' · ')}</p>
            </div>
            {card(order)}
          </li>
        ))}
      </ul>
      {(ready.length > 0 || open > 0 || wholeInvoiceReady) && (
        <DialogFooter className="items-center">
          <p className="mr-auto font-body text-body-sm text-muted-foreground">{open ? `${plural(open, 'order')} not ready` : ''}</p>
          <Button type="button" className="h-11" disabled={open > 0 || Boolean(saving) || Boolean(onApproved && !wholeInvoiceReady)} onClick={() => void save()}>
            {saving && <Spinner />}{saving ? 'Saving…' : ready.length ? `Save ${plural(ready.length, 'order')}` : 'Approve invoice'}
          </Button>
        </DialogFooter>
      )}
    </>
  );
}

/** Reads the PDF on the device, then lets a supervisor check it order by order. */
export function PestecInvoiceImport({ file, context, onBusy, onReset }: { file: File; context: PestecCsvImportContext; onBusy: (busy: boolean) => void; onReset: () => void }) {
  const [step, setStep] = useState<InvoiceStep>({ doing: 'Opening the PDF', done: 0, total: 1 });
  const [invoice, setInvoice] = useState<ReadInvoice | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const progressRef = useRef<{ file: File; progress: InvoiceReadProgress } | null>(null);

  const runRead = useCallback(async () => {
    const current = progressRef.current;
    if (!current || current.file !== file) return;
    setProblem('');
    setReading(true);
    try {
      const result = await readPestecInvoice(file, next => { if (progressRef.current === current) setStep(next); }, current.progress);
      if (progressRef.current === current) setInvoice(result);
      else dropPictures(result.pictures);
    } catch (error) {
      console.error('The invoice could not be read.', error);
      if (progressRef.current === current) setProblem(error instanceof Error ? error.message : 'This PDF could not be read. Try again.');
    } finally {
      if (progressRef.current === current) setReading(false);
      else dropPictures(current.progress.pictures);
    }
  }, [file]);

  useEffect(() => {
    const current = { file, progress: createInvoiceReadProgress() };
    progressRef.current = current;
    setStep({ doing: 'Opening the PDF', done: 0, total: 1 });
    setInvoice(null);
    setProblem('');
    void runRead();
    return () => {
      if (progressRef.current === current) {
        dropPictures(current.progress.pictures);
        progressRef.current = null;
      }
    };
  }, [file, runRead]);

  const progress = progressRef.current?.file === file ? progressRef.current.progress : null;
  const retryLabel = progress?.totalPages ? `Retry from page ${progress.nextPage}` : 'Try reading again';
  return (
    <div className="space-y-lg">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <p className="min-w-0 break-all font-body text-body-sm font-medium">{file.name}</p>
        <Button type="button" variant="ghost" className="h-11" disabled={busy || reading} onClick={onReset}><RotateCcw aria-hidden="true" />Change file</Button>
      </div>
      {problem && (
        <div className="space-y-sm">
          <Banner tone="error">{problem}</Banner>
          {progress && !progress.finished && <Button type="button" variant="outline" className="h-11" disabled={reading} onClick={() => void runRead()}><RotateCcw aria-hidden="true" />{retryLabel}</Button>}
        </div>
      )}
      {!problem && !invoice && (
        <div className="space-y-md rounded border border-border p-lg">
          <p role="status" className="flex items-center gap-sm font-body text-body-sm"><Spinner className="text-primary" />{step.doing}…</p>
          <Progress value={(step.done / step.total) * 100} aria-label="Reading the invoice" />
          <p className="font-body text-body-sm text-muted-foreground">The PDF is read on this device and isn’t uploaded.</p>
        </div>
      )}
      {invoice && <PestecInvoiceReview invoice={invoice} context={context} onBusy={next => { setBusy(next); onBusy(next); }} />}
    </div>
  );
}
