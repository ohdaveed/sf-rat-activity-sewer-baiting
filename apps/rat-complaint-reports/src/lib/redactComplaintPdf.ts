const FORM_ASPECT_RATIO = 1275 / 1649;
const REDACTION_BOXES = [
  { left: 0.066, top: 0.393, right: 0.37, bottom: 0.417 }, // Complainant name
  { left: 0.355, top: 0.393, right: 0.94, bottom: 0.417 }, // Complainant email
  { left: 0.066, top: 0.43, right: 0.37, bottom: 0.454 }, // Complaint phone number
  { left: 0.355, top: 0.43, right: 0.94, bottom: 0.454 }, // Complainant address
];

export async function redactComplaintPdf(file: File): Promise<Blob> {
  const [{ getDocument, GlobalWorkerOptions }, worker, { PDFDocument }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    import('pdf-lib'),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const source = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const output = await PDFDocument.create();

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
      }

      const image = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The PDF page could not be converted securely. It was not uploaded.')), 'image/jpeg', 0.92);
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
    return new Blob([pdfBuffer], { type: 'application/pdf' });
  } finally {
    await source.destroy();
  }
}
