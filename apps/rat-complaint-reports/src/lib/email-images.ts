import { samplePage, type EmailSample } from './email-samples';
import { zipFiles } from './zip';

// Saves the email samples as WebP pictures, in the browser. Each email is laid out in a hidden frame, put inside an
// SVG and drawn on a canvas, so no email leaves the page.

/** The same widths as the preview on the Email samples page. */
export const EMAIL_WIDTHS = { Phone: 375, Computer: 680 } as const;
export type EmailWidth = keyof typeof EMAIL_WIDTHS;

/** Two picture pixels for each email pixel, so the text stays sharp. */
const SCALE = 2;
const QUALITY = 0.92;
export const NO_WEBP = 'This browser can’t save WebP pictures. Open this page in Chrome, Edge or Firefox on a computer.';

/** "03-baiting-update.webp": the number keeps the pictures in the order of the list. */
export const emailImageName = (index: number, id: string) => `${String(index + 1).padStart(2, '0')}-${id}.webp`;

/** The pictures are always the light version. Otherwise a device in dark mode would save a mix of both. */
export const lightOnly = (html: string) => html.replace(/\(prefers-color-scheme:\s*dark\)/g, 'not all');

const toWebp = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => {
  // A browser that can't write WebP hands back a PNG and no error.
  canvas.toBlob(blob => (blob?.type === 'image/webp' ? resolve(blob) : reject(new Error(NO_WEBP))), 'image/webp', QUALITY);
});

async function layOut(html: string, width: number) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;top:0;left:-10000px;width:${width}px;height:600px;border:0`;
  frame.srcdoc = html;
  const loaded = new Promise(resolve => { frame.onload = resolve; });
  document.body.append(frame);
  await loaded;
  return frame;
}

/** `pictures` holds the seal and the maps as data addresses. An SVG drawn on a canvas can't load anything itself. */
async function emailWebp(html: string, width: number, pictures: Record<string, string>) {
  const frame = await layOut(lightOnly(samplePage(html)), width);
  try {
    const page = frame.contentDocument!;
    let missing = false;
    for (const image of page.images) {
      if (image.src.startsWith('data:')) continue;
      const picture = pictures[image.src];
      if (picture) image.src = picture; else missing = true;
    }
    await Promise.all([...page.images].map(image => image.decode().catch(() => undefined)));
    const height = Math.ceil(page.body.getBoundingClientRect().height);
    const markup = new XMLSerializer().serializeToString(page.documentElement);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
    const drawing = new Image(width, height);
    drawing.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await drawing.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width * SCALE;
    canvas.height = height * SCALE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The picture couldn’t be drawn. Close other tabs and try again.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(drawing, 0, 0, canvas.width, canvas.height);
    const blob = await toWebp(canvas);
    // Phones allow little canvas memory, so it is emptied before the next email.
    canvas.width = 0;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), missing };
  } finally { frame.remove(); }
}

/** One ZIP with a WebP picture of every sample. `missing` is true when the seal or a map couldn't be put in. */
export async function emailImagesZip(samples: EmailSample[], width: EmailWidth, pictures: Record<string, string>, onProgress: (done: number) => void) {
  const files: Array<{ name: string; bytes: Uint8Array }> = [];
  let missing = false;
  for (const [index, sample] of samples.entries()) {
    const image = await emailWebp(sample.html, EMAIL_WIDTHS[width], pictures);
    files.push({ name: emailImageName(index, sample.id), bytes: image.bytes });
    missing ||= image.missing;
    onProgress(index + 1);
  }
  return { zip: new Blob([zipFiles(files)], { type: 'application/zip' }), missing };
}
