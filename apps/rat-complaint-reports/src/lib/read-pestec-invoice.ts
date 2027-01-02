import { buildOrders, readLogSheet, readReportPage, type InvoiceOrder, type LogSheet, type ReportPage, type Word } from './pestec-invoice';
import { checkFileSize } from './xlsx-reader';
import type { Worker } from 'tesseract.js';

// Reads Pestec's invoice on the device. Its log sheets are pictures, so their words are read with Tesseract, whose code and
// English data come with the app. OCR runs locally; the portal separately saves the original PDF and extracted draft to Zite for supervisor review.

export type InvoiceStep = { doing: string; done: number; total: number };
export type SheetPicture = { orderNumber: string; url: string; width: number; height: number };
export type ReadInvoice = { orders: InvoiceOrder[]; pictures: SheetPicture[] };

/** In-memory progress kept while a supervisor retries a failed read of the same selected PDF. */
export type InvoiceReadProgress = {
  pages: ReportPage[];
  sheets: LogSheet[];
  pictures: SheetPicture[];
  seen: Set<string>;
  nextPage: number;
  totalPages: number;
  finished: boolean;
};

export const createInvoiceReadProgress = (): InvoiceReadProgress => ({
  pages: [], sheets: [], pictures: [], seen: new Set(), nextPage: 1, totalPages: 0, finished: false,
});

/** A page with a log sheet picture has no text of its own. */
const FEW_WORDS = 5;
/** Smaller pictures are logos and signatures. */
const SHEET_WIDTH = 1000;
const NOT_READ = 'No log sheets were found in this PDF. Check that it is Pestec’s invoice with the “Pestec Manhole Log Sheet” pages.';

type PdfImage = { width: number; height: number; data?: Uint8Array | Uint8ClampedArray };

/** The same picture is drawn on two pages when a sheet runs over the page break. */
function pictureKey({ width, height, data }: PdfImage) {
  let hash = 0;
  if (data) for (let index = 0; index < data.length; index += 997) hash = (Math.imul(hash, 31) + data[index]!) | 0;
  return `${width}x${height}-${hash}`;
}

function drawPicture({ width, height, data }: PdfImage): HTMLCanvasElement | null {
  const channels = data ? data.length / (width * height) : 0;
  if (!data || (channels !== 3 && channels !== 4)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return null;
  const pixels = context.createImageData(width, height);
  if (channels === 4) pixels.data.set(data);
  else for (let from = 0, to = 0; from < data.length; from += 3, to += 4) {
    pixels.data[to] = data[from]!;
    pixels.data[to + 1] = data[from + 1]!;
    pixels.data[to + 2] = data[from + 2]!;
    pixels.data[to + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

const partsFailed = (reason: unknown): never => {
  console.error('A part that reads the invoice did not load.', reason);
  throw new Error('The invoice reader didn’t load. Check your connection and try again.');
};

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>(resolve => { canvas.toBlob(resolve, 'image/jpeg', 0.85); });

async function startReader() {
  const [tesseract, worker, core, english] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
    import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
  ]).catch(partsFailed);
  const absolute = (path: string) => new URL(path, window.location.href).href;
  // Every address is given, or Tesseract would fetch its parts from another website.
  // It adds "/eng.traineddata.gz" to langPath, and the # keeps that out of the request. Handing it the data instead fails in 7.0.0.
  const reader = await new Promise<Worker>((resolve, reject) => {
    // Without errorHandler a part that doesn't load leaves the promise waiting forever.
    tesseract.default.createWorker('eng', tesseract.default.OEM.LSTM_ONLY, {
      workerPath: absolute(worker.default), corePath: absolute(core.default), langPath: `${absolute(english.default)}#`,
      workerBlobURL: false, cacheMethod: 'none', errorHandler: reject,
    }).then(resolve, reject);
  }).catch(partsFailed);
  await reader.setParameters({ tessedit_pageseg_mode: tesseract.default.PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' });
  return {
    read: async (canvas: HTMLCanvasElement): Promise<Word[]> => {
      const { data: page } = await reader.recognize(canvas, {}, { blocks: true, text: false });
      return (page.blocks ?? []).flatMap(block => block.paragraphs).flatMap(part => part.lines).flatMap(line => line.words)
        .map(({ text, bbox, confidence }) => ({ text, ...bbox, sure: confidence }));
    },
    stop: () => reader.terminate(),
  };
}

export async function readPestecInvoice(
  file: File,
  onStep: (step: InvoiceStep) => void,
  progress: InvoiceReadProgress = createInvoiceReadProgress(),
): Promise<ReadInvoice> {
  checkFileSize(file.size);
  onStep({ doing: progress.nextPage === 1 ? 'Opening the PDF' : 'Reopening the PDF to resume', done: progress.nextPage - 1, total: progress.totalPages || 1 });
  const [{ getDocument, GlobalWorkerOptions, OPS }, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).catch(partsFailed);
  GlobalWorkerOptions.workerSrc = worker.default;
  // Without this, pictures come as bitmaps whose pixels can't be compared.
  const loading = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isOffscreenCanvasSupported: false });
  let source: Awaited<typeof loading.promise>;
  try { source = await loading.promise; } catch { throw new Error('This PDF could not be opened. Download it again from Pestec’s email and try once more.'); }
  progress.totalPages = source.numPages;

  let reader: Awaited<ReturnType<typeof startReader>> | null = null;
  try {
    for (let number = progress.nextPage; number <= source.numPages; number += 1) {
      onStep({ doing: `Reading page ${number} of ${source.numPages}`, done: number - 1, total: source.numPages });
      const page = await source.getPage(number);
      const pageReports: ReportPage[] = [];
      const pageSheets: LogSheet[] = [];
      const { height } = page.getViewport({ scale: 1 });
      const words = (await page.getTextContent()).items.flatMap((item): Word[] => {
        if (!('str' in item) || !item.str.trim()) return [];
        const [x, y] = [item.transform[4] as number, height - (item.transform[5] as number)];
        return [{ text: item.str, x0: x, x1: x + item.width, y0: y - item.height, y1: y, sure: 100 }];
      });
      const report = readReportPage(words);
      if (report) pageReports.push(report);
      // A sheet that is real text needs no picture reading.
      const typed = report ? null : readLogSheet(words);
      if (typed) pageSheets.push(typed);

      if (words.length < FEW_WORDS) {
        const { fnArray, argsArray } = await page.getOperatorList();
        for (const [index, operation] of fnArray.entries()) {
          if (operation !== OPS.paintImageXObject) continue;
          const [name, width] = argsArray[index] as [string, number, number];
          if (width < SHEET_WIDTH) continue;
          const store = name.startsWith('g_') ? page.commonObjs : page.objs;
          const image = await new Promise<PdfImage | null>(resolve => { store.get(name, resolve); });
          if (!image) continue;
          const key = pictureKey(image);
          if (progress.seen.has(key)) continue;
          const canvas = drawPicture(image);
          if (!canvas) continue;
          reader ??= await startReader();
          try {
            const sheet = readLogSheet(await reader.read(canvas));
            progress.seen.add(key);
            if (sheet) {
              progress.sheets.push(sheet);
              const blob = await toBlob(canvas);
              if (blob) progress.pictures.push({ orderNumber: sheet.orderNumber, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height });
            }
          } finally {
            // Phones allow little canvas memory, including when OCR throws and the user retries.
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      }
      page.cleanup();
      progress.pages.push(...pageReports);
      progress.sheets.push(...pageSheets);
      progress.nextPage = number + 1;
    }
    progress.finished = true;
  } finally {
    await reader?.stop();
    await loading.destroy();
  }
  if (!progress.sheets.length) throw new Error(NOT_READ);
  return { orders: buildOrders(progress.pages, progress.sheets), pictures: progress.pictures };
}

export const dropPictures = (pictures: readonly SheetPicture[]) => { for (const picture of pictures) URL.revokeObjectURL(picture.url); };
