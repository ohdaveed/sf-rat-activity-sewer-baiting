import { useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Loader } from '@googlemaps/js-api-loader';
import { toast } from 'sonner';
import { BackLink, COMPLAINTS } from './BackLink';
import { withExcelMark } from '../lib/csv-file';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import {
  IMPORT_FIELD_LABELS,
  autoMapHeaders,
  buildProblemRowsCsv,
  isPiiBlockedHeader,
  isReportFooterOrBlankRow,
  parseCsvText,
  validateImportRows,
} from '../lib/complaints-csv';
import { checkFileSize, readXlsxRows } from '../lib/xlsx-reader';
import {
  IMPORT_FIELD_KEYS,
  type ColumnMappingTarget,
  type CsvImportContext,
  type GeocodeBatchItem,
  type ImportFieldKey,
} from '../lib/complaints-csv.types';
import {
  geocodeComplaintsBatch,
  importComplaintsBatch,
  saveGeocodedBatch,
} from '../lib/complaints-csv.functions';

const IMPORT_BATCH_SIZE = 40;
const GEOCODE_BATCH_SIZE = 15;
// Each saved pin also looks up its cross street and block/lot, so keep these requests small.
const GOOGLE_SAVE_BATCH_SIZE = 10;

function todaySfIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
}

function triggerCsvDownload(csv: string, filename: string) {
  const blob = new Blob([withExcelMark(csv)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ImportProgressState = {
  running: boolean;
  done: boolean;
  processed: number;
  total: number;
  createdCount: number;
  skippedCount: number;
  notesCreated: number;
  linkedBaitingRequests: number;
  failed: Array<{ rowNumber: number; complaintId: string; error: string }>;
  warnings: Array<{ rowNumber: number; complaintId: string; error: string }>;
};

type GeocodeProgressState = {
  running: boolean;
  paused: boolean;
  done: boolean;
  total: number;
  processed: number;
  mappedCount: number;
  needsPin: GeocodeBatchItem[];
  googleRunning: boolean;
};

export function ComplaintsCsvImportView({ context }: { context: CsvImportContext }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const geocodePauseRef = useRef(false);
  const geocodeQueueRef = useRef<GeocodeBatchItem[]>([]);

  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [parsingFile, setParsingFile] = useState(false);
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMappingTarget[]>([]);
  const [rodentOnly, setRodentOnly] = useState(false);
  const [showAllColumns, setShowAllColumns] = useState(false);

  const [importProgress, setImportProgress] = useState<ImportProgressState | null>(null);
  const [geocodeProgress, setGeocodeProgress] = useState<GeocodeProgressState | null>(null);

  const sampleRows = useMemo(
    () => dataRows.filter(row => !isReportFooterOrBlankRow(row)).slice(0, 2),
    [dataRows],
  );

  const validation = useMemo(() => {
    if (!headers.length) return null;
    return validateImportRows({
      rows: dataRows,
      mapping,
      existingComplaintIds: context.existingComplaintIds,
      staff: context.staff,
      currentUserId: context.currentUserId,
      currentUserName: context.currentUserName,
      isSupervisor: context.isSupervisor,
      todayIso: todaySfIso(),
    });
  }, [headers, dataRows, mapping, context]);

  const rowsToImport = useMemo(() => {
    if (!validation) return [];
    const items = validation.ready.map(entry => entry.record);
    return rodentOnly ? items.filter(r => r.isRodentRelated) : items;
  }, [validation, rodentOnly]);

  const hasComplaintIdMapped = mapping.includes('complaintId');
  const hasAddressMapped = mapping.includes('address') || mapping.includes('addressPermitted') || mapping.includes('publicRightOfWayDescription');
  const piiBlockedCount = mapping.filter(m => m === 'pii_blocked').length;

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setParseError('');
    setImportProgress(null);
    setGeocodeProgress(null);
    geocodePauseRef.current = false;
    geocodeQueueRef.current = [];

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setParseError('Choose a .csv or .xlsx spreadsheet exported from the complaint system.');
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
        const text = await file.text();
        parsedRows = parseCsvText(text);
      }

      const firstNonEmptyIdx = parsedRows.findIndex(row => row.some(cell => cell.trim() !== ''));
      if (firstNonEmptyIdx < 0) {
        setParseError('The uploaded file appears to be empty.');
        return;
      }

      const headerRow = (parsedRows[firstNonEmptyIdx] ?? []).map(cell => cell.trim());
      const bodyRows = parsedRows.slice(firstNonEmptyIdx + 1);
      if (headerRow.filter(Boolean).length === 0) {
        setParseError('Could not read column headers from the first row.');
        return;
      }

      setFileName(file.name);
      setHeaders(headerRow);
      setDataRows(bodyRows);
      setMapping(autoMapHeaders(headerRow));
      setRodentOnly(false);
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'Could not read that file. Save it as CSV and try again.');
    } finally {
      setParsingFile(false);
    }
  };

  const updateMapping = (colIndex: number, next: ColumnMappingTarget) => {
    setMapping(prev => {
      const updated = [...prev];
      if (updated[colIndex] === 'pii_blocked') return prev;
      // If another column already holds this unique target field, clear the older mapping.
      if (next !== 'ignore' && next !== 'pii_blocked') {
        for (let i = 0; i < updated.length; i += 1) {
          if (i !== colIndex && updated[i] === next) updated[i] = 'ignore';
        }
      }
      updated[colIndex] = next;
      return updated;
    });
  };

  const runGeocodeQueue = async (initialQueue?: GeocodeBatchItem[]) => {
    if (initialQueue) {
      geocodeQueueRef.current = [...initialQueue];
      setGeocodeProgress({
        running: true,
        paused: false,
        done: initialQueue.length === 0,
        total: initialQueue.length,
        processed: 0,
        mappedCount: 0,
        needsPin: [],
        googleRunning: false,
      });
    } else {
      setGeocodeProgress(prev => (prev ? { ...prev, running: true, paused: false } : prev));
    }

    geocodePauseRef.current = false;

    while (geocodeQueueRef.current.length > 0) {
      if (geocodePauseRef.current) {
        setGeocodeProgress(prev => (prev ? { ...prev, running: false, paused: true } : prev));
        return;
      }

      const batch = geocodeQueueRef.current.splice(0, GEOCODE_BATCH_SIZE);
      try {
        const res = await geocodeComplaintsBatch({ data: { items: batch } });
        setGeocodeProgress(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            processed: prev.processed + batch.length,
            mappedCount: prev.mappedCount + res.mappedIds.length,
            needsPin: [...prev.needsPin, ...res.needsPin],
          };
        });
      } catch (error) {
        console.warn('DataSF geocode batch failed', error);
        setGeocodeProgress(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            processed: prev.processed + batch.length,
            needsPin: [...prev.needsPin, ...batch],
          };
        });
      }
    }

    setGeocodeProgress(prev => (prev ? { ...prev, running: false, paused: false, done: true } : prev));
  };

  const runGoogleFallbackGeocode = async () => {
    if (!geocodeProgress?.needsPin.length) return;
    const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;
    if (!apiKey) {
      toast.error('Google Maps API key is not configured for fallback geocoding.');
      return;
    }

    setGeocodeProgress(prev => (prev ? { ...prev, googleRunning: true } : prev));
    try {
      const loader = new Loader({ apiKey, version: 'weekly' });
      const { Geocoder } = await loader.importLibrary('geocoding');
      const geocoder = new Geocoder();

      const remaining: GeocodeBatchItem[] = [];
      const pendingSaves: Array<{ id: string; latitude: number; longitude: number; zipCode?: string }> = [];

      for (const item of geocodeProgress.needsPin) {
        try {
          const query = /san\s+francisco/i.test(item.address)
            ? item.address
            : `${item.address}, San Francisco, CA`;
          const response = await geocoder.geocode({ address: query });
          const first = response.results[0];
          const lat = first?.geometry.location.lat();
          const lng = first?.geometry.location.lng();
          // An approximate match is the middle of an area, which would give the wrong block/lot.
          const isPrecise = String(first?.geometry.location_type) !== 'APPROXIMATE';
          if (isPrecise && typeof lat === 'number' && typeof lng === 'number' && lat > 37.6 && lat < 37.9 && lng < -122.3 && lng > -122.6) {
            const zipComp = first?.address_components.find(c => c.types.includes('postal_code'));
            pendingSaves.push({ id: item.id, latitude: lat, longitude: lng, zipCode: zipComp?.short_name });
          } else {
            remaining.push(item);
          }
        } catch {
          remaining.push(item);
        }
        // Small throttle between browser geocoder calls.
        await new Promise(resolve => setTimeout(resolve, 120));
      }

      let newlyMapped = 0;
      for (let i = 0; i < pendingSaves.length; i += GOOGLE_SAVE_BATCH_SIZE) {
        const chunk = pendingSaves.slice(i, i + GOOGLE_SAVE_BATCH_SIZE);
        const saved = await saveGeocodedBatch({ data: { updates: chunk } });
        newlyMapped += saved.updatedIds.length;
      }

      setGeocodeProgress(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          googleRunning: false,
          mappedCount: prev.mappedCount + newlyMapped,
          needsPin: remaining,
        };
      });

      toast.success(
        newlyMapped > 0
          ? `Pinned ${newlyMapped} additional complaint${newlyMapped === 1 ? '' : 's'} with Google Maps.`
          : 'No additional addresses could be geocoded automatically. Remaining rows stay marked Needs Pin.',
      );
    } catch (error) {
      setGeocodeProgress(prev => (prev ? { ...prev, googleRunning: false } : prev));
      toast.error(error instanceof Error ? error.message : 'Google Geocoder fallback failed.');
    }
  };

  const startImport = async () => {
    if (!rowsToImport.length) return;
    setImportProgress({
      running: true,
      done: false,
      processed: 0,
      total: rowsToImport.length,
      createdCount: 0,
      skippedCount: 0,
      notesCreated: 0,
      linkedBaitingRequests: 0,
      failed: [],
      warnings: [],
    });

    const toGeocode: GeocodeBatchItem[] = [];
    let createdCount = 0;
    let skippedCount = 0;
    let notesCreated = 0;
    let linkedBaitingRequests = 0;
    const failed: Array<{ rowNumber: number; complaintId: string; error: string }> = [];
    const warnings: typeof failed = [];

    for (let i = 0; i < rowsToImport.length; i += IMPORT_BATCH_SIZE) {
      const batch = rowsToImport.slice(i, i + IMPORT_BATCH_SIZE);
      try {
        const res = await importComplaintsBatch({ data: { rows: batch } });
        createdCount += res.created.length;
        skippedCount += res.skippedDuplicates.length;
        notesCreated += res.notesCreated;
        linkedBaitingRequests += res.linkedBaitingRequests;
        failed.push(...res.failed);
        warnings.push(...res.warnings);
        for (const item of res.created) {
          if (item.needsGeocode) {
            toGeocode.push({
              id: item.id,
              complaintId: item.complaintId,
              address: item.address,
              crossStreet: item.crossStreet,
              isIntersection: item.isIntersection,
            });
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Batch request failed.';
        for (const row of batch) {
          failed.push({ rowNumber: row.rowNumber, complaintId: row.complaintId, error: message });
        }
      }

      setImportProgress({
        running: i + batch.length < rowsToImport.length,
        done: i + batch.length >= rowsToImport.length,
        processed: Math.min(rowsToImport.length, i + batch.length),
        total: rowsToImport.length,
        createdCount,
        skippedCount,
        notesCreated,
        linkedBaitingRequests,
        failed: [...failed],
        warnings: [...warnings],
      });
    }

    toast.success(
      `Imported ${createdCount} complaint${createdCount === 1 ? '' : 's'}${notesCreated ? ` and ${notesCreated} notes` : ''}.`,
    );

    if (toGeocode.length > 0) {
      void runGeocodeQueue(toGeocode);
    }
  };

  const resetFile = () => {
    geocodePauseRef.current = true;
    geocodeQueueRef.current = [];
    setFileName('');
    setParseError('');
    setHeaders([]);
    setDataRows([]);
    setMapping([]);
    setImportProgress(null);
    setGeocodeProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const visibleColumns = useMemo(() => {
    const all = headers.map((header, idx) => ({
      idx,
      header: header || `Column ${idx + 1}`,
      target: mapping[idx] ?? 'ignore',
      samples: sampleRows.map(r => (r[idx] ?? '').trim()).filter(Boolean),
    }));
    if (showAllColumns || all.length <= 25) return all;
    return all.filter(col => col.target !== 'ignore');
  }, [headers, mapping, sampleRows, showAllColumns]);

  const ignoredCount = mapping.filter(m => m === 'ignore').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <BackLink record="/complaints/import" fallback={COMPLAINTS} className="mb-2" />
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Import existing complaints</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            Upload a CSV or Excel (.xlsx) export to batch-import complaints, split dated notes, link matching baiting requests, and geocode San Francisco locations.
          </p>
        </div>
        {fileName && (
          <Button variant="outline" className="min-h-11" onClick={resetFile} disabled={importProgress?.running}>
            <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
            Choose another file
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-3 rounded-xl border bg-secondary/40 p-4 text-sm text-foreground">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">Privacy &amp; assignment guardrails active</p>
          <p className="text-muted-foreground">
            Complainant identity columns (First Name, Last Name, Phone, Email, Complainant Address) are automatically blocked on import and stripped from problem-row downloads.{' '}
            {context.isSupervisor
              ? 'As a Supervisor, you can assign rows to any team member using the Assigned To / Inspector column.'
              : `All imported complaints will be assigned to you (${context.currentUserName}).`}
          </p>
        </div>
      </div>

      {/* Step 1: Upload */}
      {!headers.length && (
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
          <div className="mx-auto max-w-xl text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-primary">
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-semibold">Select a complaint CSV or Excel (.xlsx) file</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              DPH complaint export columns are matched automatically, and trailing report-filter footer rows are skipped.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={event => void handleFileSelected(event.target.files?.[0] ?? null)}
              className="sr-only"
              id="complaints-csv-file"
            />
            <div className="mt-5 flex justify-center">
              <Button
                type="button"
                className="min-h-11 px-6"
                disabled={parsingFile}
                onClick={() => fileInputRef.current?.click()}
              >
                {parsingFile ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                {parsingFile ? 'Reading spreadsheet...' : 'Choose CSV or Excel file'}
              </Button>
            </div>
            {parseError && (
              <p role="alert" className="mt-4 rounded-lg border border-destructive/40 bg-destructive-soft px-3 py-2 text-sm text-destructive">
                {parseError}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Step 2: Column Mapping */}
      {headers.length > 0 && validation && (
        <>
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
              <div>
                <h2 className="text-lg font-semibold">1. Review column mapping</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  File: <span className="font-mono text-foreground">{fileName}</span> ({headers.length} columns ·{' '}
                  {piiBlockedCount} complainant PII column{piiBlockedCount === 1 ? '' : 's'} blocked)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {headers.length > 25 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    onClick={() => setShowAllColumns(v => !v)}
                  >
                    {showAllColumns ? `Hide ${ignoredCount} ignored columns` : `Show all ${headers.length} columns`}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  onClick={() => setMapping(autoMapHeaders(headers))}
                >
                  Auto-match headers
                </Button>
              </div>
            </div>

            {(!hasComplaintIdMapped || !hasAddressMapped) && (
              <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Map at least <strong>Complaint ID</strong> and <strong>Address</strong> (or Address Permitted / Right-of-Way Description) before importing.
                </span>
              </div>
            )}

            <div
              tabIndex={0}
              role="region"
              aria-label="Column mapping table"
              className="mt-4 max-h-96 overflow-auto rounded-lg border"
            >
              <table className="w-full min-w-[680px] text-left text-sm">
                <caption className="sr-only">CSV column mapping and sample values</caption>
                <thead className="sticky top-0 border-b bg-muted text-xs font-semibold text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2.5">File column</th>
                    <th scope="col" className="px-3 py-2.5">Maps to complaint field</th>
                    <th scope="col" className="px-3 py-2.5">Sample values</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {visibleColumns.map(col => {
                    const blocked = col.target === 'pii_blocked' || isPiiBlockedHeader(col.header);
                    return (
                      <tr key={col.idx} className={blocked ? 'bg-muted/30' : ''}>
                        <td className="px-3 py-2 font-medium text-foreground">{col.header}</td>
                        <td className="px-3 py-2">
                          {blocked ? (
                            <Badge tone="neutral" className="font-normal">
                              Ignored (complainant PII)
                            </Badge>
                          ) : (
                            <select
                              aria-label={`Map column ${col.header}`}
                              value={col.target}
                              disabled={Boolean(importProgress?.running || importProgress?.done)}
                              onChange={event => updateMapping(col.idx, event.target.value as ColumnMappingTarget)}
                              className="h-10 w-full max-w-xs rounded-md border border-input bg-background px-2.5 text-sm"
                            >
                              <option value="ignore">Ignore column</option>
                              {IMPORT_FIELD_KEYS.map(key => (
                                <option key={key} value={key}>
                                  {IMPORT_FIELD_LABELS[key]}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="max-w-xs truncate px-3 py-2 text-xs text-muted-foreground">
                          {blocked
                            ? 'Hidden for privacy'
                            : col.samples.length
                              ? col.samples.join(' | ')
                              : 'Empty in sample rows'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Step 3: Validation summary & import */}
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">2. Validation summary</h2>
                <p className="mt-0.5 text-xs text-muted-foreground" aria-live="polite">
                  Checked {dataRows.length - validation.footerRowsIgnored} data rows
                  {validation.footerRowsIgnored > 0 ? ` (${validation.footerRowsIgnored} blank or report-footer rows ignored)` : ''}.
                </p>
              </div>
              {validation.problems.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    const csv = buildProblemRowsCsv(headers, mapping, validation.problems);
                    triggerCsvDownload(csv, `complaint-import-problem-rows-${todaySfIso()}.csv`);
                  }}
                >
                  <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                  Download problem rows ({validation.problems.length})
                </Button>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border bg-success-soft/40 p-4">
                <p className="text-xs font-semibold text-muted-foreground">Ready to import</p>
                <p className="mt-1 text-2xl font-semibold text-foreground">{rowsToImport.length}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {validation.rodentReadyCount} rodent (Rats / Mice) · {validation.otherReadyCount} other types
                </p>
              </div>
              <div className="rounded-xl border bg-muted/40 p-4">
                <p className="text-xs font-semibold text-muted-foreground">Already in app (skipped)</p>
                <p className="mt-1 text-2xl font-semibold text-foreground">{validation.skipped.length}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Duplicate Complaint IDs are never overwritten
                </p>
              </div>
              <div className="rounded-xl border bg-warning/15 p-4">
                <p className="text-xs font-semibold text-muted-foreground">Rows with problems</p>
                <p className="mt-1 text-2xl font-semibold text-foreground">{validation.problems.length}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Missing required fields, invalid dates, or unknown inspector
                </p>
              </div>
            </div>

            {validation.otherReadyCount > 0 && !importProgress && (
              <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border bg-background px-3.5 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={rodentOnly}
                  onChange={event => setRodentOnly(event.target.checked)}
                  className="h-4 w-4"
                />
                <span>
                  Import rodent complaints only (Rats / Mice: <strong>{validation.rodentReadyCount}</strong> rows; skips{' '}
                  {validation.otherReadyCount} non-rodent rows)
                </span>
              </label>
            )}

            {validation.problems.length > 0 && (
              <div className="mt-4 rounded-xl border p-3">
                <p className="text-xs font-semibold text-foreground">
                  First {Math.min(10, validation.problems.length)} problem rows
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                  {validation.problems.slice(0, 10).map(item => (
                    <li key={item.rowNumber}>
                      <span className="font-mono font-semibold text-foreground">Row {item.rowNumber}</span>
                      {item.complaintId ? ` (${item.complaintId})` : ''}: {item.reasons.join('; ')}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!importProgress && (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  className="min-h-11 px-6"
                  disabled={!rowsToImport.length || !hasComplaintIdMapped || !hasAddressMapped}
                  onClick={() => void startImport()}
                >
                  Import {rowsToImport.length} complaint{rowsToImport.length === 1 ? '' : 's'}
                </Button>
                <span className="text-xs text-muted-foreground">
                  Saves in batches of {IMPORT_BATCH_SIZE}, splits dated notes, auto-links matching baiting requests, and then geocodes pins in the background.
                </span>
              </div>
            )}

            {importProgress && (
              <div className="mt-5 space-y-3 rounded-xl border bg-background p-4" aria-live="polite">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 font-semibold">
                    {importProgress.running ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                    )}
                    {importProgress.running
                      ? `Importing complaints (${importProgress.processed} of ${importProgress.total})...`
                      : `Import complete: ${importProgress.createdCount} saved`}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {Math.round((importProgress.processed / Math.max(1, importProgress.total)) * 100)}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${Math.round((importProgress.processed / Math.max(1, importProgress.total)) * 100)}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {importProgress.createdCount} complaints created · {importProgress.notesCreated} dated notes added ·{' '}
                  {importProgress.linkedBaitingRequests} orphaned baiting request{importProgress.linkedBaitingRequests === 1 ? '' : 's'} linked
                  {importProgress.skippedCount > 0 ? ` · ${importProgress.skippedCount} duplicate skipped` : ''}
                  {importProgress.failed.length > 0 ? ` · ${importProgress.failed.length} failed` : ''}
                </p>
                {importProgress.warnings.length > 0 && (
                  <ul className="space-y-1 text-xs text-foreground">
                    {importProgress.warnings.slice(0, 8).map(item => (
                      <li key={`${item.rowNumber}-${item.complaintId}`}>
                        Row {item.rowNumber} ({item.complaintId}): {item.error}
                      </li>
                    ))}
                  </ul>
                )}
                {importProgress.failed.length > 0 && (
                  <ul className="space-y-1 text-xs text-destructive">
                    {importProgress.failed.slice(0, 8).map(f => (
                      <li key={`${f.rowNumber}-${f.complaintId}`}>
                        Row {f.rowNumber} ({f.complaintId}): {f.error}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Step 4: Background geocoding */}
          {geocodeProgress && (
            <div className="rounded-2xl border bg-card p-5 shadow-sm" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-semibold">
                    <MapPin className="h-5 w-5 text-primary" aria-hidden="true" />
                    3. Background San Francisco geocoding
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Geocoding {geocodeProgress.processed} of {geocodeProgress.total} imported locations via free DataSF addresses &amp; intersections.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {geocodeProgress.running && (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        geocodePauseRef.current = true;
                      }}
                    >
                      <Pause className="mr-2 h-4 w-4" aria-hidden="true" />
                      Pause
                    </Button>
                  )}
                  {geocodeProgress.paused && (
                    <Button
                      type="button"
                      className="min-h-11"
                      onClick={() => void runGeocodeQueue()}
                    >
                      <Play className="mr-2 h-4 w-4" aria-hidden="true" />
                      Resume geocoding
                    </Button>
                  )}
                  {geocodeProgress.done && geocodeProgress.needsPin.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={geocodeProgress.googleRunning}
                      onClick={() => void runGoogleFallbackGeocode()}
                    >
                      {geocodeProgress.googleRunning ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <MapPin className="mr-2 h-4 w-4" aria-hidden="true" />
                      )}
                      {geocodeProgress.googleRunning
                        ? 'Checking Google Maps...'
                        : `Try Google Maps on ${geocodeProgress.needsPin.length} Needs Pin`}
                    </Button>
                  )}
                </div>
              </div>

              <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${Math.round((geocodeProgress.processed / Math.max(1, geocodeProgress.total)) * 100)}%` }}
                />
              </div>

              <p className="mt-2.5 text-xs text-muted-foreground">
                <strong className="text-foreground">{geocodeProgress.mappedCount}</strong> mapped ·{' '}
                <strong className="text-foreground">{geocodeProgress.needsPin.length}</strong> marked Needs Pin (can be placed manually on each complaint page later).
              </p>

              {geocodeProgress.done && (
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button asChild className="min-h-11">
                    <Link to="/">Go to complaints</Link>
                  </Button>
                  <Button asChild variant="outline" className="min-h-11">
                    <Link to="/map" search={{ view: 'pins' }}>View on SF activity map</Link>
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
