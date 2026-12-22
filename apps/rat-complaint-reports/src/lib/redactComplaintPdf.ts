const FORM_ASPECT_RATIO = 1275 / 1649;
const REDACTION_BOXES = [
  { left: 0.066, top: 0.393, right: 0.37, bottom: 0.417 }, // Complainant name
  { left: 0.355, top: 0.393, right: 0.94, bottom: 0.417 }, // Complainant email
  { left: 0.066, top: 0.43, right: 0.37, bottom: 0.454 }, // Complainant phone number
  { left: 0.355, top: 0.43, right: 0.94, bottom: 0.454 }, // Complainant address
];

/** Slightly wider redaction band used on camera photos to account for framing variance. */
const CAMERA_REDACTION_BAND = { left: 0.04, top: 0.38, right: 0.96, bottom: 0.465 };
const MAX_CAMERA_DIMENSION = 2200;

export type RedactedDocumentResult = {
  blob: Blob;
  previewDataUrl: string;
};

export async function redactComplaintPdfWithPreview(file: File): Promise<RedactedDocumentResult> {
  const [{ getDocument, GlobalWorkerOptions }, worker, { PDFDocument }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    import('pdf-lib'),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const source = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const output = await PDFDocument.create();
  let previewDataUrl = '';

  try {
    for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
      const page = await source.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      if (pageNumber === 1 && Math.abs(baseViewport.width / baseViewport.height - FORM_ASPECT_RATIO) > 0.025) {
        throw new Error('This PDF does not match the complaint form layout. It was not uploaded.');
      }
      const scale = 1.5;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('The PDF could not be prepared for secure redaction. It was not uploaded.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport }).promise;

      if (pageNumber === 1) {
        context.fillStyle = '#000000';
        for (const box of REDACTION_BOXES) {
          const paddingX = canvas.width * 0.003;
          const paddingY = canvas.height * 0.003;
          const left = box.left * canvas.width - paddingX;
          const top = box.top * canvas.height - paddingY;
          const right = box.right * canvas.width + paddingX;
          const bottom = box.bottom * canvas.height + paddingY;
          context.fillRect(left, top, right - left, bottom - top);
        }
        previewDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      }

      const image = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The PDF page could not be converted securely. It was not uploaded.'))), 'image/jpeg', 0.92);
      });
      const embeddedImage = await output.embedJpg(new Uint8Array(await image.arrayBuffer()));
      const outputPage = output.addPage([baseViewport.width, baseViewport.height]);
      outputPage.drawImage(embeddedImage, { x: 0, y: 0, width: baseViewport.width, height: baseViewport.height });
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }
    const saved = await output.save();
    const pdfBuffer = new ArrayBuffer(saved.byteLength);
    new Uint8Array(pdfBuffer).set(saved);
    return {
      blob: new Blob([pdfBuffer], { type: 'application/pdf' }),
      previewDataUrl,
    };
  } finally {
    await source.destroy();
  }
}

export async function redactComplaintPdf(file: File): Promise<Blob> {
  const { blob } = await redactComplaintPdfWithPreview(file);
  return blob;
}

/**
 * Redacts a camera scan or image of a complaint form on-device before upload.
 * Re-encoding through canvas strips EXIF metadata and masks the complainant band.
 */
export async function redactComplaintImage(file: File): Promise<RedactedDocumentResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('This image could not be opened for redaction. It was not uploaded.'));
      element.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error('This image appears to be empty. It was not uploaded.');
    }

    const scale = Math.min(1, MAX_CAMERA_DIMENSION / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('The image could not be prepared for secure redaction. It was not uploaded.');
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(img, 0, 0, width, height);

    // Mask the complainant contact band on-device before any upload occurs.
    context.fillStyle = '#000000';
    const left = CAMERA_REDACTION_BAND.left * width;
    const top = CAMERA_REDACTION_BAND.top * height;
    const right = CAMERA_REDACTION_BAND.right * width;
    const bottom = CAMERA_REDACTION_BAND.bottom * height;
    context.fillRect(left, top, right - left, bottom - top);

    const previewDataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        result => (result ? resolve(result) : reject(new Error('The image could not be converted securely. It was not uploaded.'))),
        'image/jpeg',
        0.9,
      );
    });

    canvas.width = 0;
    canvas.height = 0;
    return { blob, previewDataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
