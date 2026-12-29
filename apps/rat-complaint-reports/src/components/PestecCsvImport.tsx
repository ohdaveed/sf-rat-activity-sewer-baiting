import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { tableHeadClass } from '@project/components/lib/choice-styles';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@project/components/ui/dialog';
import {
  MOSQUITO_ALERT_DAYS,
  PESTEC_IMPORT_FIELD_KEYS,
  PESTEC_IMPORT_FIELD_LABELS,
  autoMapPestecHeaders,
  batchVisits,
  buildPestecProblemRowsCsv,
  isBlankRow,
  isPestecPiiBlockedHeader,
  validatePestecImportRows,
  type PestecColumnTarget,
} from '../lib/pestec-csv';
import { parseCsvText } from '../lib/complaints-csv';
import { decodeCsv } from '../lib/csv-file';
import {
  getPestecCsvImportContext,
  importPestecVisitsBatch,
} from '../lib/pestec-csv.functions';
import { checkFileSize, readXlsxRows } from '../lib/xlsx-reader';


function todaySfIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
}

function triggerCsvDownload(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ImportProgress = {
  running: boolean;
  done: boolean;
  processedVisits: number;
  totalVisits: number;
  visitsCreated: number;
  locationsCreated: number;
  skippedDuplicates: number;
  notesCreated: number;
  mosquitoAlertsSent: number;
  failed: Array<{ requestNumber: string; dateResponded: string; error: string }>;
};

export function PestecCsvImportDialog() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [parsingFile, setParsingFile] = useState(false);
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<PestecColumnTarget[]>([]);
  const [progress, setProgress] = useState<ImportProgress | null>(null);

  const contextQuery = useQuery({
    queryKey: ['pestecCsvImport', 'context'],
    queryFn: () => getPestecCsvImportContext(),
    enabled: open,
    staleTime: 30_000,
  });

  const sampleRows = useMemo(
    () => dataRows.filter(row => !isBlankRow(row)).slice(0, 2),
    [dataRows],
  );

  const validation = useMemo(() => {
    if (!headers.length || !contextQuery.data) return null;
    return validatePestecImportRows({
      rows: dataRows,
      mapping,
      knownRequestNumbers: contextQuery.data.knownRequestNumbers,
      savedVisits: contextQuery.data.savedVisits,
      todayIso: todaySfIso(),
    });
  }, [headers, dataRows, mapping, contextQuery.data]);

  const hasRequestMapped = mapping.includes('requestNumber');
  const hasDateMapped = mapping.includes('dateResponded');
  const hasLocationMapped = mapping.includes('location');
  const requiredMapped = hasRequestMapped && hasDateMapped && hasLocationMapped;
  const piiBlockedCount = mapping.filter(item => item === 'pii_blocked').length;

  const resetState = () => {
    setFileName('');
    setParseError('');
    setHeaders([]);
    setDataRows([]);
    setMapping([]);
    setProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && progress?.running) return;
    setOpen(next);
    if (!next) resetState();
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setParseError('');
    setProgress(null);

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setParseError('Choose a .csv or .xlsx file exported with Pestec treatment rows.');
      return;
    }

    setParsingFile(true);
    try {
      checkFileSize(file.size);
      let parsedRows: string[][];
      if (lower.endsWith('.xlsx')) {
        const buffer = await file.arrayBuffer();
        parsedRows = await readXlsxRows(buffer);
      } else {
        parsedRows = parseCsvText(decodeCsv(await file.arrayBuffer()));
      }

      const firstNonEmpty = parsedRows.findIndex(row => row.some(cell => cell.trim() !== ''));
      if (firstNonEmpty < 0) {
        setParseError('The uploaded file appears to be empty.');
        return;
      }

      const headerRow = (parsedRows[firstNonEmpty] ?? []).map(cell => cell.trim());
      const bodyRows = parsedRows.slice(firstNonEmpty + 1);
      if (headerRow.filter(Boolean).length === 0) {
        setParseError('Could not read column headers from the first row.');
        return;
      }

      setFileName(file.name);
      setHeaders(headerRow);
      setDataRows(bodyRows);
      setMapping(autoMapPestecHeaders(headerRow));
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'Could not read that file. Save it as CSV and try again.');
    } finally {
      setParsingFile(false);
    }
  };

  const updateMapping = (colIndex: number, next: PestecColumnTarget) => {
    setMapping(prev => {
      const updated = [...prev];
      if (updated[colIndex] === 'pii_blocked') return prev;
      if (next !== 'ignore' && next !== 'pii_blocked') {
        for (let i = 0; i < updated.length; i += 1) {
          if (i !== colIndex && updated[i] === next) updated[i] = 'ignore';
        }
      }
      updated[colIndex] = next;
      return updated;
    });
  };

  const startImport = async () => {
    if (!validation || !validation.readyVisits.length) return;
    const visits = validation.readyVisits;

    setProgress({
      running: true,
      done: false,
      processedVisits: 0,
      totalVisits: visits.length,
      visitsCreated: 0,
      locationsCreated: 0,
      skippedDuplicates: 0,
      notesCreated: 0,
      mosquitoAlertsSent: 0,
      failed: [],
    });

    let visitsCreated = 0;
    let locationsCreated = 0;
    let skippedDuplicates = 0;
    let notesCreated = 0;
    let mosquitoAlertsSent = 0;
    const failed: ImportProgress['failed'] = [];

    let processed = 0;
    for (const batch of batchVisits(visits)) {
      try {
        const res = await importPestecVisitsBatch({ data: { visits: batch } });
        visitsCreated += res.visitsCreated;
        locationsCreated += res.locationsCreated;
        skippedDuplicates += res.skippedDuplicates;
        notesCreated += res.notesCreated;
        mosquitoAlertsSent += res.mosquitoAlertsSent;
        failed.push(...res.failed);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Batch import failed.';
        for (const item of batch) {
          failed.push({
            requestNumber: item.requestNumber,
            dateResponded: item.dateResponded,
            error: message,
          });
        }
      }

      processed += batch.length;
      setProgress({
        running: processed < visits.length,
        done: processed >= visits.length,
        processedVisits: processed,
        totalVisits: visits.length,
        visitsCreated,
        locationsCreated,
        skippedDuplicates,
        notesCreated,
        mosquitoAlertsSent,
        failed: [...failed],
      });
    }

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pestecTreatmentVisits'] }),
      queryClient.invalidateQueries({ queryKey: ['activityMap'] }),
      queryClient.invalidateQueries({ queryKey: ['complaints'] }),
      queryClient.invalidateQueries({ queryKey: ['pestecCsvImport'] }),
    ]);

    toast.success(
      `Imported ${visitsCreated} treatment visit${visitsCreated === 1 ? '' : 's'} (${locationsCreated} location${locationsCreated === 1 ? '' : 's'}).`,
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11 gap-2">
          <Upload className="h-4 w-4" aria-hidden="true" />
          Import Pestec CSV
        </Button>
      </DialogTrigger>
      <DialogContent form className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import Pestec treatment data</DialogTitle>
          <DialogDescription>
            Upload a CSV or Excel (.xlsx) sheet of Pestec treatment rows. Rows match existing Baiting Requests by Request Number and deduplicate automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-lg border bg-secondary/40 p-3 text-xs text-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <p className="text-muted-foreground">
              Supervisors only. Complainant identity columns are blocked automatically, and imported visits are saved with source <span className="font-medium text-foreground">CSV import</span>.
            </p>
          </div>

          {contextQuery.isLoading && (
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-4 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
              Loading baiting request numbers...
            </div>
          )}

          {contextQuery.isError && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{contextQuery.error instanceof Error ? contextQuery.error.message : 'Could not load import context.'}</span>
            </div>
          )}

          {contextQuery.data && !headers.length && (
            <Card className="p-6 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-primary">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-foreground">Choose a Pestec CSV or Excel (.xlsx) file</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Expected columns: Request Number, Date Responded, Location, Visit Type, Pestec Technician, Structure Type, Treated, Bait Product, Bait Placed, Bait Consumed, Bait Eaten, Evidence of Activity, Obstructed, Obstruction Types, Obstruction Notes, Missing Hardware, Hardware Replaced, Standing Water, Mosquitoes Seen, Mosquito Level, Notes, Latitude, Longitude.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={event => void handleFileSelected(event.target.files?.[0] ?? null)}
                className="hidden"
                id="pestec-csv-file"
              />
              <div className="mt-4 flex justify-center">
                <Button
                  type="button"
                  className="min-h-11 px-5"
                  disabled={parsingFile}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {parsingFile ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
                  )}
                  {parsingFile ? 'Reading file...' : 'Choose CSV or Excel file'}
                </Button>
              </div>
              {parseError && (
                <p role="alert" className="mt-3 rounded-md border border-destructive/40 bg-destructive-soft px-3 py-2 text-xs text-destructive">
                  {parseError}
                </p>
              )}
            </Card>
          )}

          {contextQuery.data && headers.length > 0 && validation && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                <div>
                  <span className="font-mono font-semibold text-foreground">{fileName}</span>
                  <span className="ml-2 text-muted-foreground">
                    {headers.length} columns
                    {piiBlockedCount > 0 ? ` · ${piiBlockedCount} PII column${piiBlockedCount === 1 ? '' : 's'} blocked` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-9"
                    disabled={Boolean(progress?.running || progress?.done)}
                    onClick={() => setMapping(autoMapPestecHeaders(headers))}
                  >
                    Auto-match
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-9"
                    disabled={Boolean(progress?.running)}
                    onClick={resetState}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Change file
                  </Button>
                </div>
              </div>

              {!requiredMapped && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-xs text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Map <strong>Request Number</strong>, <strong>Date Responded</strong>, and <strong>Location</strong> before importing.
                  </span>
                </div>
              )}

              <div
                tabIndex={0}
                role="region"
                aria-label="Pestec CSV column mapping"
                className="max-h-60 overflow-auto rounded-lg border"
              >
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr className={tableHeadClass}>
                      <th scope="col" className="px-3 py-2 font-semibold">File column</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Maps to Pestec field</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Sample values</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {headers.map((header, idx) => {
                      const target = mapping[idx] ?? 'ignore';
                      const blocked = target === 'pii_blocked' || isPestecPiiBlockedHeader(header);
                      const samples = sampleRows.map(row => (row[idx] ?? '').trim()).filter(Boolean);
                      return (
                        <tr key={`${idx}-${header}`} className={blocked ? 'bg-muted/30' : ''}>
                          <td className="px-3 py-2 font-medium text-foreground">{header || `Column ${idx + 1}`}</td>
                          <td className="px-3 py-2">
                            {blocked ? (
                              <Badge tone="quiet">
                                Ignored (complainant PII)
                              </Badge>
                            ) : (
                              <select
                                aria-label={`Map column ${header || `Column ${idx + 1}`}`}
                                value={target}
                                disabled={Boolean(progress?.running || progress?.done)}
                                onChange={event => updateMapping(idx, event.target.value as PestecColumnTarget)}
                                className="h-9 w-full max-w-[230px] rounded-md border border-input bg-background px-2 text-xs text-foreground"
                              >
                                <option value="ignore">Ignore column</option>
                                {PESTEC_IMPORT_FIELD_KEYS.map(key => (
                                  <option key={key} value={key}>
                                    {PESTEC_IMPORT_FIELD_LABELS[key]}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="max-w-[200px] truncate px-3 py-2 text-muted-foreground">
                            {blocked ? 'Hidden for privacy' : samples.length ? samples.join(' | ') : 'Empty'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-3 gap-2.5" aria-live="polite">
                <div className="rounded-lg border bg-success-soft/50 p-3">
                  <p className="text-xs font-medium text-muted-foreground">Ready to import</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {validation.readyVisits.length} visit{validation.readyVisits.length === 1 ? '' : 's'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {validation.readyLocationCount} location row{validation.readyLocationCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs font-medium text-muted-foreground">Already imported</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {validation.skippedDuplicateVisits.length} visit{validation.skippedDuplicateVisits.length === 1 ? '' : 's'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {validation.skippedLocationCount} location row{validation.skippedLocationCount === 1 ? '' : 's'} already saved
                  </p>
                </div>
                <div className="rounded-lg border bg-accent/40 p-3">
                  <p className="text-xs font-medium text-muted-foreground">Problem rows</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {validation.problems.length}
                  </p>
                  <p className="text-xs text-muted-foreground">Skipped until fixed</p>
                </div>
              </div>

              {validation.problems.length > 0 && (
                <div className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-foreground">
                      First {Math.min(6, validation.problems.length)} problem rows
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9"
                      onClick={() => {
                        const csv = buildPestecProblemRowsCsv(headers, mapping, validation.problems);
                        triggerCsvDownload(csv, `pestec-import-problem-rows-${todaySfIso()}.csv`);
                      }}
                    >
                      <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Download problem rows
                    </Button>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {validation.problems.slice(0, 6).map(item => (
                      <li key={item.rowNumber}>
                        <span className="font-mono font-semibold text-foreground">Row {item.rowNumber}</span>
                        {item.requestNumber ? ` (${item.requestNumber})` : ''}: {item.reasons.join('; ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!progress && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-muted-foreground">
                    Updates linked request status, adds a Pestec note to linked complaints, and emails the Mosquito alerts list about mosquitoes seen in the last {MOSQUITO_ALERT_DAYS} days.
                  </p>
                  <Button
                    type="button"
                    className="min-h-11 px-5"
                    disabled={!requiredMapped || validation.readyVisits.length === 0}
                    onClick={() => void startImport()}
                  >
                    Import {validation.readyVisits.length} visit{validation.readyVisits.length === 1 ? '' : 's'}
                  </Button>
                </div>
              )}

              {progress && (
                <div className="space-y-2.5 rounded-lg border bg-background p-3.5" aria-live="polite">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-semibold">
                      {progress.running ? (
                        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                      )}
                      {progress.running
                        ? `Importing visits (${progress.processedVisits} of ${progress.totalVisits})...`
                        : `Import complete: ${progress.visitsCreated} visit${progress.visitsCreated === 1 ? '' : 's'} saved`}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {Math.round((progress.processedVisits / Math.max(1, progress.totalVisits)) * 100)}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{
                        width: `${Math.round((progress.processedVisits / Math.max(1, progress.totalVisits)) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {progress.visitsCreated} visits · {progress.locationsCreated} locations · {progress.notesCreated} complaint notes
                    {progress.mosquitoAlertsSent > 0 ? ` · ${progress.mosquitoAlertsSent} mosquito alert${progress.mosquitoAlertsSent === 1 ? '' : 's'} sent` : ''}
                    {progress.skippedDuplicates > 0 ? ` · ${progress.skippedDuplicates} duplicate skipped` : ''}
                    {progress.failed.length > 0 ? ` · ${progress.failed.length} to check` : ''}
                  </p>
                  {progress.failed.length > 0 && (
                    <ul className="space-y-1 text-xs text-destructive">
                      {progress.failed.slice(0, 6).map((item, index) => (
                        <li key={`${index}-${item.requestNumber}`}>
                          {item.requestNumber} ({item.dateResponded}): {item.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
