import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { buildPrintableCaseFileSections, type PrintableComplaintPayload } from './case-file-logic';
import { formatFullDay } from './dates';
import { sfDayOf } from './pestec-timing';

const PAGE_WIDTH = 612; // US Letter 8.5in
const PAGE_HEIGHT = 792; // US Letter 11in
const MARGIN = 44;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
// The app's colors, from src/index.css.
const NAVY = rgb(4 / 255, 53 / 255, 120 / 255); // #043578 SF.gov brand navy
const INK = rgb(11 / 255, 12 / 255, 12 / 255);
const MUTED = rgb(74 / 255, 82 / 255, 97 / 255);
const RULE = rgb(211 / 255, 218 / 255, 228 / 255);

/** Strip characters outside WinAnsi so Helvetica never throws during PDF drawing. */
function pdfSafe(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022|\u00B7/g, '-')
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const safe = pdfSafe(text);
  const out: string[] = [];
  for (const rawPara of safe.split('\n')) {
    const words = rawPara.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
      } else {
        if (line) out.push(line);
        // Break overly long unspaced tokens safely.
        if (font.widthOfTextAtSize(word, size) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth && chunk) {
              out.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          line = chunk;
        } else {
          line = word;
        }
      }
    }
    if (line) out.push(line);
  }
  return out;
}

/**
 * Generates a multi-page SF DPH EH Complaint Form PDF client-side using pdf-lib.
 * Strictly omits all complainant PII.
 */
export async function generateComplaintFormPdf(payload: PrintableComplaintPayload): Promise<Uint8Array> {
  const sections = buildPrintableCaseFileSections(payload);
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(sections.title));
  doc.setLanguage('en-US');
  doc.setSubject('San Francisco Department of Public Health - Healthy Housing and Vector Control');
  doc.setCreator('SF Vector Activity and Treatment Tracker');

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  const ensureSpace = (needed: number) => {
    if (y - needed < MARGIN + 20) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
    }
  };

  // Top SF DPH banner bar.
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 68,
    width: PAGE_WIDTH,
    height: 68,
    color: NAVY,
  });
  page.drawText(pdfSafe(sections.title), {
    x: MARGIN,
    y: PAGE_HEIGHT - 34,
    size: 14,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(pdfSafe(sections.subtitle), {
    x: MARGIN,
    y: PAGE_HEIGHT - 52,
    size: 9,
    font: regular,
    color: rgb(233 / 255, 241 / 255, 254 / 255),
  });
  y = PAGE_HEIGHT - 88;

  const drawSectionHeading = (title: string) => {
    // Room for the heading and the start of what is under it, so a heading never ends a page.
    ensureSpace(62);
    y -= 6;
    page.drawText(pdfSafe(title), { x: MARGIN, y, size: 11, font: bold, color: NAVY });
    y -= 5;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 0.75, color: RULE });
    y -= 13;
  };

  const drawKeyValueGrid = (rows: Array<[string, string]>) => {
    const colWidth = (CONTENT_WIDTH - 16) / 2;
    for (let i = 0; i < rows.length; i += 2) {
      const left = rows[i];
      const right = rows[i + 1];
      const leftLines = left ? wrapLines(left[1], regular, 10, colWidth) : [];
      const rightLines = right ? wrapLines(right[1], regular, 10, colWidth) : [];
      const maxLines = Math.max(1, leftLines.length, rightLines.length);
      const blockHeight = 13 + maxLines * 13 + 6;
      ensureSpace(blockHeight);

      if (left) {
        page.drawText(pdfSafe(left[0]), { x: MARGIN, y, size: 9, font: bold, color: MUTED });
        leftLines.forEach((line, idx) => {
          page.drawText(line, { x: MARGIN, y: y - 13 - idx * 13, size: 10, font: regular, color: INK });
        });
      }
      if (right) {
        const rx = MARGIN + colWidth + 16;
        page.drawText(pdfSafe(right[0]), { x: rx, y, size: 9, font: bold, color: MUTED });
        rightLines.forEach((line, idx) => {
          page.drawText(line, { x: rx, y: y - 13 - idx * 13, size: 10, font: regular, color: INK });
        });
      }
      y -= blockHeight;
    }
  };

  /** A bold heading above its details. A long address goes onto a second line. */
  const drawItemHeading = (text: string, size = 10, color = INK) => {
    const lines = wrapLines(text, bold, size, CONTENT_WIDTH);
    ensureSpace(15 + lines.length * 13);
    for (const line of lines) {
      page.drawText(line, { x: MARGIN, y, size, font: bold, color });
      y -= 13;
    }
  };

  const drawParagraph = (text: string, fontSize = 10, indent = 0) => {
    const lines = wrapLines(text, regular, fontSize, CONTENT_WIDTH - indent);
    for (const line of lines) {
      ensureSpace(14);
      if (line) {
        page.drawText(line, { x: MARGIN + indent, y, size: fontSize, font: regular, color: INK });
      }
      y -= 13;
    }
  };

  drawSectionHeading('1. Complaint Summary');
  drawKeyValueGrid(sections.metadata);

  drawSectionHeading('2. Location & Property');
  drawKeyValueGrid(sections.location);

  drawSectionHeading('3. Facility Information');
  if (sections.facility.length) drawKeyValueGrid(sections.facility);
  else drawParagraph('No facility information recorded.');

  drawSectionHeading('4. Complaint Details');
  drawParagraph(sections.details);
  y -= 6;

  drawSectionHeading(`5. Activity (${sections.areas.length})`);
  if (!sections.areas.length) {
    drawParagraph('No activity recorded.');
  } else {
    for (const area of sections.areas) {
      drawItemHeading(area.heading);
      if (area.meta) {
        const metaLines = wrapLines(area.meta, regular, 9, CONTENT_WIDTH - 8);
        for (const line of metaLines) {
          ensureSpace(12);
          page.drawText(line, { x: MARGIN + 8, y, size: 9, font: regular, color: MUTED });
          y -= 12;
        }
      }
      if (area.details) drawParagraph(area.details, 9, 8);
      y -= 4;
    }
  }

  drawSectionHeading(`6. Linked Baiting Requests (${sections.requests.length})`);
  if (!sections.requests.length) {
    drawParagraph('No baiting requests linked.');
  } else {
    for (const req of sections.requests) {
      drawItemHeading(req.heading);
      if (req.meta) {
        for (const line of wrapLines(req.meta, regular, 9, CONTENT_WIDTH - 8)) {
          ensureSpace(12);
          page.drawText(line, { x: MARGIN + 8, y, size: 9, font: regular, color: MUTED });
          y -= 12;
        }
        y -= 2;
      }
    }
  }

  drawSectionHeading(`7. Inspector Notes (${sections.notes.length})`);
  if (!sections.notes.length) {
    drawParagraph('No inspector notes recorded.');
  } else {
    for (const note of sections.notes) {
      drawItemHeading(note.header, 9, NAVY);
      drawParagraph(note.body, 9, 8);
      y -= 4;
    }
  }

  // Stamp page numbers on every page.
  const pages = doc.getPages();
  const printedDate = formatFullDay(sfDayOf(new Date()));
  pages.forEach((p, idx) => {
    p.drawText(
      pdfSafe(`SF DPH Healthy Housing and Vector Control | Created ${printedDate} | Page ${idx + 1} of ${pages.length}`),
      { x: MARGIN, y: 20, size: 9, font: regular, color: MUTED },
    );
  });

  return doc.save();
}
