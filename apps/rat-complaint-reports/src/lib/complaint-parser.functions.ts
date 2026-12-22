import { z } from 'zod';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { signedInFn, ZiteError } from 'zitejs/start';
import { integrations } from 'zitejs/integrations';

const nullableString = (max: number) => z.string().trim().max(max).nullable().optional().default(null);

const extractedSchema = z.object({
  complaintId: nullableString(60),
  caseNumber: nullableString(80),
  locationId: nullableString(80),
  dateReceived: z.string().trim().max(40).nullable().optional().default(null),
  dateClosed: z.string().trim().max(40).nullable().optional().default(null),
  locationType: z.enum(['Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other']).nullable().optional().default(null),
  complaintType: z.enum(['Rats', 'Mice', 'Other pest']).nullable().optional().default(null),
  methodReceived: z.enum(['311', 'Phone', 'Email', 'Walk-in', 'Referral']).nullable().optional().default(null),
  address: nullableString(250),
  crossStreet: nullableString(250),
  unitNumber: nullableString(80),
  blockLot: nullableString(80),
  zipCode: nullableString(16),
  facilityName: nullableString(200),
  facilityOwnership: nullableString(200),
  facilityContactName: nullableString(200),
  facilityContactPhone: nullableString(80),
  facilityContactEmail: nullableString(200),
  assignedInspector: nullableString(160),
  complaintDetails: nullableString(4000),
  complaintNotes: nullableString(12000),
});

const prompt = `Read this redacted complaint PDF or form scan and return one JSON object with exactly these keys: complaintId, caseNumber, locationId, dateReceived, dateClosed, locationType, complaintType, methodReceived, address, crossStreet, unitNumber, blockLot, zipCode, facilityName, facilityOwnership, facilityContactName, facilityContactPhone, facilityContactEmail, assignedInspector, complaintDetails, complaintNotes.
Use null for missing, illegible, or ambiguous values. Do not guess.
Format dateReceived and dateClosed as YYYY-MM-DD when visible.
complaintId is the Environmental Health Complaint ID or Complaint Number (for example 420151 or 9-112569), not the 311 case number.
assignedInspector is the assigned inspector or staff member name/email printed on the form.
complaintNotes should preserve any dated inspection or abatement notes lines printed on the form (one dated entry per line when multiple dates appear).
locationType must be one of Residential, Business, Park, City Owned Property, Street / Sidewalk, Other. Use City Owned Property for schools, recreational or athletic fields; use Park for other park locations.
complaintType must be one of Rats, Mice, Other pest.
methodReceived must be one of 311, Phone, Email, Walk-in, Referral.
Only extract the incident location, facility, inspector, and complaint/report information. Do not return any complainant name, personal address, phone number, email address, or other complainant identifying or contact information, even if any part appears in the document. facilityName may contain a business or facility name only. Keep complaintDetails and complaintNotes free of complainant personal information. Return JSON only.`;

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function detectDocumentMimeType(bytes: Uint8Array): 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-') {
    return 'application/pdf';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8
    && bytes[0] === 0x89
    && bytes[1] === 0x50
    && bytes[2] === 0x4e
    && bytes[3] === 0x47
    && bytes[4] === 0x0d
    && bytes[5] === 0x0a
    && bytes[6] === 0x1a
    && bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12
    && new TextDecoder().decode(bytes.subarray(0, 4)) === 'RIFF'
    && new TextDecoder().decode(bytes.subarray(8, 12)) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export const parseComplaintPdf = signedInFn({
  method: 'POST',
  description: 'Extracts non-personal complaint details from a redacted PDF or camera scan with Gemini',
})
  .validator(z.object({ url: z.string().url() }))
  .handler(async ({ data }) => {
    const fileUrl = new URL(data.url);
    if (fileUrl.protocol !== 'https:' || !['uploads.zite.com', 'eu-uploads.zite.com'].includes(fileUrl.hostname)) {
      throw new ZiteError('BAD_REQUEST', 'Choose a document uploaded to this app.');
    }

    const response = await fetch(fileUrl);
    if (!response.ok) throw new ZiteError('BAD_REQUEST', 'The uploaded document could not be opened.');
    const maxFileBytes = 20 * 1024 * 1024;
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > maxFileBytes) {
      throw new ZiteError('BAD_REQUEST', 'This file is over 20 MB and too large for automatic reading. You can still enter details manually.');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxFileBytes) {
      throw new ZiteError('BAD_REQUEST', 'This file is over 20 MB and too large for automatic reading. You can still enter details manually.');
    }
    const mimeType = detectDocumentMimeType(bytes);
    if (!mimeType) {
      throw new ZiteError('BAD_REQUEST', 'The selected file is not a readable PDF or image.');
    }

    try {
      const { accessToken } = await integrations.get('gemini');
      const model = new GoogleGenerativeAI(accessToken).getGenerativeModel({
        model: 'gemini-3.8-flash',
        generationConfig: { responseMimeType: 'application/json' },
      });
      const result = await model.generateContent([
        prompt,
        { inlineData: { mimeType, data: toBase64(bytes) } },
      ]);
      const parsed = extractedSchema.safeParse(JSON.parse(result.response.text()));
      if (!parsed.success) throw new Error('Gemini returned fields in an unexpected format.');
      return parsed.data;
    } catch (error) {
      if (error instanceof ZiteError) throw error;
      console.error('Gemini could not extract complaint details from the uploaded document.', error);
      throw new ZiteError('BAD_REQUEST', 'Could not read this document automatically. Check that it is legible, or enter the required fields manually.');
    }
  });
