import type { BatchFileKind } from './batch-pdf-intake';
import { PHOTO_BOX, findRedactionBoxes, rotateBox, type RedactionBox, type TextPiece } from './redaction-boxes';

// Turns a complaint file into page images on the device, and paints the covered parts in.
// Only the result of buildCoveredFile may leave the device: flat images, with no text or photo details behind them.

/** `width` and `height` are the page's own size: points for a PDF, pixels for a photo. */
export type PreparedPage = { image: Blob; url: string; width: number; height: number; boxes: RedactionBox[]; /** The app found little or no text to search here. */ unread: boolean };
export type PreparedFile = { kind: BatchFileKind; pages: PreparedPage[]; /** False when staff have to find the details themselves. */ labelsFound: boolean };

const MAX_SIDE = 2200;
const QUALITY = 0.92;
const NOT_PREPARED = 'This file could not be prepared on your device. It was not uploaded.';

function blankCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error(NOT_PREPARED);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

/** Phones allow little canvas memory, so each one is emptied as soon as it is saved. */
async function saveCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>(resolve => { canvas.toBlob(resolve, 'image/jpeg', QUALITY); });
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error(NOT_PREPARED);
  return blob;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { throw new Error('This image could not be opened. It was not uploaded.'); }
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('This image is empty. It was not uploaded.');
  return image;
}

/** Where each letter sits across a run of text, measured in the closest font the browser has. */
function letterStops(ruler: CanvasRenderingContext2D, text: string, fontFamily: string): number[] | undefined {
  ruler.font = `100px ${fontFamily}`;
  const total = ruler.measureText(text).width;
  if (!(total > 0)) return undefined;
  return Array.from({ length: text.length + 1 }, (_, i) => ruler.measureText(text.slice(0, i)).width / total);
}

async function preparePdf(file: File): Promise<PreparedFile> {
  const [{ getDocument, GlobalWorkerOptions, Util }, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const source = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: PreparedPage[] = [];
  const text: TextPiece[][] = [];
  const ruler = blankCanvas(1, 1).context;
  try {
    for (let number = 1; number <= source.numPages; number += 1) {
      const page = await source.getPage(number);
      const { width, height, transform } = page.getViewport({ scale: 1 });
      const pieces: TextPiece[] = [];
      const addPiece = (value: string, xs: number[], ys: number[], more: Pick<TextPiece, 'stops' | 'whole' | 'sideways'>) => {
        if (value.trim()) pieces.push({ text: value, left: Math.min(...xs) / width, right: Math.max(...xs) / width, top: Math.min(...ys) / height, bottom: Math.max(...ys) / height, ...more });
      };
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const [a, b, c, d, x, y] = Util.transform(transform, item.transform) as [number, number, number, number, number, number];
        const along = Math.hypot(a, b) || 1;
        // From a little below the line the letters sit on, up to their full height.
        const corners = [[0, -0.22], [0, 0.9], [item.width, -0.22], [item.width, 0.9]].map(([w, h]) => [x + (a / along) * w! + c * h!, y + (b / along) * w! + d * h!]);
        addPiece(item.str, corners.map(corner => corner[0]!), corners.map(corner => corner[1]!), a > 0 && Math.abs(b) < a / 5
          ? { stops: letterStops(ruler, item.str, content.styles[item.fontName]?.fontFamily ?? 'sans-serif') }
          : { whole: true, sideways: true });
      }
      // Typed answers in a fillable form, and comments typed on the page, are drawn but aren't part of its text.
      for (const note of await page.getAnnotations()) {
        if (!Array.isArray(note.rect) || note.subtype === 'Popup') continue;
        const value = [note.fieldValue, note.contentsObj?.str].flat().filter(part => typeof part === 'string').join('\n');
        const [x1, y1, x2, y2] = note.rect as [number, number, number, number];
        const [left, top] = Util.applyTransform([x1, y1], transform) as [number, number];
        const [right, bottom] = Util.applyTransform([x2, y2], transform) as [number, number];
        addPiece(value, [left, right], [top, bottom], { whole: true });
      }
      text.push(pieces);

      const viewport = page.getViewport({ scale: Math.min(2, MAX_SIDE / Math.max(width, height)) });
      const { canvas, context } = blankCanvas(viewport.width, viewport.height);
      await page.render({ canvasContext: context, viewport }).promise;
      const image = await saveCanvas(canvas);
      pages.push({ image, url: URL.createObjectURL(image), width, height, boxes: [], unread: false });
      page.cleanup();
    }
  } catch (error) {
    for (const page of pages) URL.revokeObjectURL(page.url);
    throw error;
  } finally {
    await source.destroy();
  }
  const { boxes, labelsFound, unread } = findRedactionBoxes(text);
  return { kind: 'pdf', pages: pages.map((page, i) => ({ ...page, boxes: boxes[i] ?? [], unread: unread[i] ?? true })), labelsFound };
}

async function preparePhoto(file: File): Promise<PreparedFile> {
  const original = URL.createObjectURL(file);
  try {
    const photo = await loadImage(original);
    const scale = Math.min(1, MAX_SIDE / Math.max(photo.naturalWidth, photo.naturalHeight));
    const { canvas, context } = blankCanvas(photo.naturalWidth * scale, photo.naturalHeight * scale);
    const { width, height } = canvas;
    context.drawImage(photo, 0, 0, width, height);
    const image = await saveCanvas(canvas);
    return { kind: 'image', pages: [{ image, url: URL.createObjectURL(image), width, height, boxes: [{ ...PHOTO_BOX }], unread: true }], labelsFound: false };
  } finally { URL.revokeObjectURL(original); }
}

/** Reads a file on the device and suggests what to cover. Nothing is uploaded. */
export const prepareComplaintFile = (file: File, kind: BatchFileKind): Promise<PreparedFile> => (kind === 'pdf' ? preparePdf(file) : preparePhoto(file));

/** Turns a page a quarter turn clockwise, with its boxes. The old page's `url` stops working. */
export async function rotatePage(page: PreparedPage): Promise<PreparedPage> {
  const source = await loadImage(page.url);
  const { canvas, context } = blankCanvas(source.naturalHeight, source.naturalWidth);
  context.translate(canvas.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(source, 0, 0);
  const image = await saveCanvas(canvas);
  URL.revokeObjectURL(page.url);
  return { image, url: URL.createObjectURL(image), width: page.height, height: page.width, boxes: page.boxes.map(rotateBox), unread: page.unread };
}

async function paintPage(page: PreparedPage): Promise<Blob> {
  const source = await loadImage(page.url);
  const { canvas, context } = blankCanvas(source.naturalWidth, source.naturalHeight);
  context.drawImage(source, 0, 0);
  context.fillStyle = '#000000';
  for (const box of page.boxes) {
    // Whole pixels, rounded outward, so no edge is left half covered.
    const left = Math.floor(box.left * canvas.width);
    const top = Math.floor(box.top * canvas.height);
    context.fillRect(left, top, Math.ceil(box.right * canvas.width) - left, Math.ceil(box.bottom * canvas.height) - top);
  }
  return saveCanvas(canvas);
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error(NOT_PREPARED));
  reader.readAsDataURL(blob);
});

/** The file to upload, with every box painted into its page. */
export async function buildCoveredFile(prepared: PreparedFile): Promise<{ blob: Blob; previewDataUrl: string }> {
  const [first, ...rest] = prepared.pages;
  if (!first) throw new Error('This file has no pages. It was not uploaded.');
  const cover = await paintPage(first);
  const previewDataUrl = await asDataUrl(cover);
  if (prepared.kind === 'image') return { blob: cover, previewDataUrl };

  const { PDFDocument } = await import('pdf-lib');
  const output = await PDFDocument.create();
  const addPage = async (page: PreparedPage, image: Blob) => {
    const embedded = await output.embedJpg(new Uint8Array(await image.arrayBuffer()));
    output.addPage([page.width, page.height]).drawImage(embedded, { x: 0, y: 0, width: page.width, height: page.height });
  };
  await addPage(first, cover);
  for (const page of rest) await addPage(page, await paintPage(page));
  const saved = await output.save();
  return { blob: new Blob([new Uint8Array(saved)], { type: 'application/pdf' }), previewDataUrl };
}

/** Forgets the uncovered pages. */
export function releasePrepared(prepared: PreparedFile | null | undefined) {
  for (const page of prepared?.pages ?? []) URL.revokeObjectURL(page.url);
}
