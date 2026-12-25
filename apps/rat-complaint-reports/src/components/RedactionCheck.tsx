import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, Loader2, Plus, RotateCw, Trash2, Upload, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import type { BatchFileKind } from '../lib/batch-pdf-intake';
import { prepareComplaintFile, releasePrepared, rotatePage, type PreparedFile } from '../lib/redactComplaintPdf';
import type { RedactionBox } from '../lib/redaction-boxes';

/** A file waiting for its check. Kept by the parent, so boxes survive opening another file. */
export type FileCheck = { file: File; kind: BatchFileKind; prepared: PreparedFile | null; seen: Set<number>; /** Staff left the screen, so nothing should be kept. */ closed?: boolean };

const SMALLEST = 0.012;
const STEP = 0.005;
const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function moved(box: RedactionBox, x: number, y: number): RedactionBox {
  const dx = within(x, -box.left, 1 - box.right);
  const dy = within(y, -box.top, 1 - box.bottom);
  return { left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy };
}
const resized = (box: RedactionBox, x: number, y: number): RedactionBox => ({
  ...box, right: within(box.right + x, Math.min(1, box.left + SMALLEST), 1), bottom: within(box.bottom + y, Math.min(1, box.top + SMALLEST), 1),
});

/** Shows every page with its black boxes, before anything uploads. */
export function RedactionCheck({ check, fileName, onApprove, onFailed }: {
  check: FileCheck;
  fileName: string;
  onApprove: (prepared: PreparedFile) => Promise<void>;
  /** Staff gave up on opening the file, so it can't be checked or uploaded. */
  onFailed: (message: string) => void;
}) {
  const [prepared, setPrepared] = useState(check.prepared);
  const [pageIndex, setPageIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ index: number; resize: boolean; x: number; y: number; box: RedactionBox } | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (check.prepared) return;
    let current = true;
    prepareComplaintFile(check.file, check.kind).then(
      result => {
        // Opening another file and coming back can prepare it twice. Keep the first.
        if (check.closed || check.prepared) { releasePrepared(result); if (current && check.prepared) setPrepared(check.prepared); return; }
        check.prepared = result;
        if (current) setPrepared(result);
      },
      error => { if (current) setOpenError(error instanceof Error ? error.message : 'This file could not be opened. It was not uploaded.'); },
    );
    return () => { current = false; };
  }, [check, attempt]);

  if (!prepared && openError) {
    return (
      <div role="alert" className="space-y-3 rounded-md bg-destructive-soft p-3.5 text-sm text-destructive">
        <p className="font-medium">{openError}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11" onClick={() => { setOpenError(null); setAttempt(attempt + 1); }}>Try again</Button>
          <Button type="button" variant="outline" className="h-11 text-foreground" onClick={() => onFailed(openError)}>Enter it by hand</Button>
        </div>
      </div>
    );
  }
  if (!prepared) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-md border bg-muted/40 p-8 text-center" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">Opening this file on your device. Nothing is uploaded yet.</p>
      </div>
    );
  }

  const page = prepared.pages[pageIndex]!;
  const total = prepared.pages.length;
  const allSeen = prepared.pages.every((_, i) => i === pageIndex || check.seen.has(i));

  const save = (next: PreparedFile) => { check.prepared = next; setPrepared(next); };
  const setBoxes = (boxes: RedactionBox[]) => save({ ...prepared, pages: prepared.pages.map((item, i) => (i === pageIndex ? { ...item, boxes } : item)) });
  const changeBox = (index: number, box: RedactionBox) => setBoxes(page.boxes.map((item, i) => (i === index ? box : item)));
  const removeBox = (index: number) => { setBoxes(page.boxes.filter((_, i) => i !== index)); setSelected(null); };
  const goTo = (index: number) => { check.seen.add(pageIndex); setPageIndex(index); setSelected(null); };
  const addBox = () => {
    // Where staff are looking, which matters when the page is zoomed in.
    const frame = pageRef.current?.parentElement?.getBoundingClientRect();
    const sheet = pageRef.current?.getBoundingClientRect();
    const middle = (low: number, high: number, start: number, size: number) => within(((Math.max(0, low) + Math.min(high, start + size)) / 2 - start) / size, 0.2, 0.8);
    const x = frame && sheet ? middle(Math.max(frame.left, sheet.left), Math.min(frame.right, window.innerWidth), sheet.left, sheet.width) : 0.5;
    const y = frame && sheet ? middle(Math.max(frame.top, sheet.top), Math.min(frame.bottom, window.innerHeight), sheet.top, sheet.height) : 0.5;
    setBoxes([...page.boxes, { left: x - 0.15, right: x + 0.15, top: y - 0.015, bottom: y + 0.015 }]);
    setSelected(page.boxes.length);
  };
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } finally { setBusy(false); } };
  const rotate = () => run(async () => {
    const turned = await rotatePage(page);
    save({ ...prepared, pages: prepared.pages.map((item, i) => (i === pageIndex ? turned : item)) });
  });

  const startDrag = (event: PointerEvent<HTMLElement>, index: number, resize: boolean) => {
    if (busy) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { index, resize, x: event.clientX, y: event.clientY, box: page.boxes[index]! };
    setSelected(index);
  };
  const onDrag = (event: PointerEvent<HTMLElement>) => {
    const sheet = pageRef.current?.getBoundingClientRect();
    if (!drag.current || !sheet) return;
    const { index, resize, x, y, box } = drag.current;
    changeBox(index, (resize ? resized : moved)(box, (event.clientX - x) / sheet.width, (event.clientY - y) / sheet.height));
  };
  const endDrag = () => { drag.current = null; };
  const onKey = (event: KeyboardEvent, index: number) => {
    if (busy) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setSelected(current => current === index ? null : index);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeBox(index); return; }
    const by = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[event.key];
    if (!by) return;
    event.preventDefault();
    changeBox(index, (event.shiftKey ? resized : moved)(page.boxes[index]!, by[0]!, by[1]!));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h4 className="text-base font-semibold text-foreground">Check before upload</h4>
        <p className="text-sm text-muted-foreground">
          Nothing has uploaded yet. Make sure the complainant’s name, phone, email and address are covered on every page, and anything else that says who they are.
          Drag a box to move it, or drag its corner to resize it.
        </p>
      </div>

      {!prepared.labelsFound && (
        <p role="alert" className="rounded-md bg-warning p-3.5 text-sm font-medium text-warning-foreground">
          {prepared.kind === 'image'
            ? 'The app can’t read photos on your device. Move the black box over the complainant’s details yourself.'
            : 'Complainant details not found. Cover them yourself.'}
        </p>
      )}

      {prepared.labelsFound && page.unread && (
        <p role="alert" className="rounded-md bg-warning p-3.5 text-sm font-medium text-warning-foreground">The app couldn’t read this page. Cover any complainant details on it yourself.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={addBox}><Plus className="mr-2 h-4 w-4" aria-hidden="true" />Add black box</Button>
        <Button type="button" variant="outline" className="h-11" disabled={busy || selected === null} onClick={() => { if (selected !== null) removeBox(selected); }}>
          <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Remove box
        </Button>
        {prepared.kind === 'image' && (
          <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => void rotate()}><RotateCw className="mr-2 h-4 w-4" aria-hidden="true" />Rotate</Button>
        )}
        <Button type="button" variant="outline" className="h-11" aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>
          {zoomed ? <ZoomOut className="mr-2 h-4 w-4" aria-hidden="true" /> : <ZoomIn className="mr-2 h-4 w-4" aria-hidden="true" />}{zoomed ? 'Zoom out' : 'Zoom in'}
        </Button>
        <p className="ml-auto text-sm font-medium text-foreground" aria-live="polite">Page {pageIndex + 1} of {total}</p>
      </div>

      <div className="max-h-[75vh] overflow-auto rounded-md border bg-muted/30">
        <div ref={pageRef} className="relative select-none" style={{ width: zoomed ? '220%' : '100%' }} onPointerDown={() => setSelected(null)}>
          <img src={page.url} alt={`Page ${pageIndex + 1} of ${fileName}`} className="block w-full" draggable={false} />
          {page.boxes.map((box, index) => (
            <div
              key={index}
              role="button"
              tabIndex={0}
              aria-label={`Black box ${index + 1} of ${page.boxes.length}. Press Enter or Space to select or deselect it. Arrow keys move it, Shift with arrow keys resizes it, Delete removes it.`}
              aria-pressed={selected === index}
              onKeyDown={event => onKey(event, index)}
              onPointerDown={event => startDrag(event, index, false)}
              onPointerMove={onDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className={`absolute cursor-move touch-none before:absolute before:-inset-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${
                selected === index ? 'z-10 bg-black/70 ring-2 ring-primary ring-offset-1' : 'bg-black'
              }`}
              style={{ left: `${box.left * 100}%`, top: `${box.top * 100}%`, width: `${(box.right - box.left) * 100}%`, height: `${(box.bottom - box.top) * 100}%` }}
            >
              {selected === index && (
                <span
                  aria-hidden="true"
                  onPointerDown={event => startDrag(event, index, true)}
                  onPointerMove={onDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  className="absolute -bottom-[22px] -right-[22px] flex h-11 w-11 cursor-nwse-resize touch-none items-center justify-center"
                >
                  <span className="h-4 w-4 rounded-full border-2 border-white bg-primary" />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {total > 1 && (
          <>
            <Button type="button" variant="outline" className="h-11" disabled={busy || pageIndex === 0} onClick={() => goTo(pageIndex - 1)}><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />Previous page</Button>
            <Button type="button" variant={allSeen ? 'outline' : 'default'} className="h-11" disabled={busy || pageIndex === total - 1} onClick={() => goTo(pageIndex + 1)}>Next page<ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></Button>
          </>
        )}
        <Button type="button" className="h-11" disabled={busy || !allSeen} onClick={() => void run(() => onApprove(prepared))}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="mr-2 h-4 w-4" aria-hidden="true" />}Details are covered, upload
        </Button>
        {!allSeen && <p className="text-sm text-muted-foreground">Look at every page first.</p>}
      </div>
    </div>
  );
}
