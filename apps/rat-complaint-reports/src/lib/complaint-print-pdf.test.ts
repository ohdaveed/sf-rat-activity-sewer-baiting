/// <reference types="bun-types/test" />
import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { PDFPage, type PDFPageDrawTextOptions } from 'pdf-lib';
import type { PrintableComplaintPayload } from './case-file-logic';
import { generateComplaintFormPdf } from './complaint-print-pdf';

const MARGIN = 44;
const PAGE_WIDTH = 612;
const place = 'The alley behind the shops on the north side of Example Street between 1st Avenue and 2nd Avenue, by the loading dock';

describe('the printed complaint form', () => {
  const drawn: { text: string; options: PDFPageDrawTextOptions }[] = [];
  const spy = spyOn(PDFPage.prototype, 'drawText').mockImplementation((text, options) => { drawn.push({ text, options: options! }); });
  afterEach(() => spy.mockRestore());

  it('wraps a long heading instead of running it off the page', async () => {
    await generateComplaintFormPdf({
      complaint: { complaintId: '9-1', address: '1 Example St', latitude: null, longitude: null },
      inspectorName: 'Test Inspector',
      notes: [{ id: 'n1', noteDate: '2026-12-01', note: 'Seen', noteType: place, createdAt: '' }],
      activityAreas: [{ id: 'a1', location: place, dateObserved: '2026-12-01', pests: ['Rats'], signsObserved: [], signLevels: {}, activityLevel: 'High', latitude: null, longitude: null, photos: [], pestDetails: [] }],
      requests: [{ id: 'r1', requestNumber: 'SBR-1', locationOfSewer: place, dateActivityObserved: '2026-12-01', observedRodentActivity: [], signLevels: {}, pestsObserved: ['Rats'], pestecVisits: [] }],
    } as unknown as PrintableComplaintPayload);
    const tooWide = drawn.filter(({ text, options }) => (options.x ?? 0) + options.font!.widthOfTextAtSize(text, options.size!) > PAGE_WIDTH - MARGIN + 0.01);
    expect(tooWide.map(item => item.text)).toEqual([]);
    // Every heading is still there, whole.
    expect(drawn.map(item => item.text).join(' ').split('by the loading dock').length - 1).toBeGreaterThanOrEqual(3);
  });
});
