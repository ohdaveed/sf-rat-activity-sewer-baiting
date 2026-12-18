import { z } from 'zod';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { signedInFn, ZiteError } from 'zitejs/start';
import { integrations } from 'zitejs/integrations';

const extractedSchema = z.object({
  caseNumber: z.string().trim().max(80).nullable(),
  dateReceived: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  locationType: z.enum(['Residential', 'Business', 'Park', 'City Owned Property', 'Street / Sidewalk', 'Other']).nullable(),
  complaintType: z.enum(['Rats', 'Mice', 'Other pest']).nullable(),
  methodReceived: z.enum(['311', 'Phone', 'Email', 'Walk-in', 'Referral']).nullable(),
  address: z.string().trim().max(250).nullable(),
  crossStreet: z.string().trim().max(250).nullable(),
  unitNumber: z.string().trim().max(80).nullable(),
  zipCode: z.string().trim().max(16).nullable(),
  facilityName: z.string().trim().max(200).nullable(),
  complaintDetails: z.string().trim().max(4000).nullable(),
});

const prompt = `Read this redacted complaint PDF and return one JSON object with exactly these keys: caseNumber, dateReceived, locationType, complaintType, methodReceived, address, crossStreet, unitNumber, zipCode, facilityName, complaintDetails.
Use null for missing, illegible, or ambiguous values. Do not guess. Format dateReceived as YYYY-MM-DD. locationType must be one of Residential, Business, Park, City Owned Property, Street / Sidewalk, Other. Use City Owned Property for schools, recreational or athletic fields; use Park for other park locations. complaintType must be one of Rats, Mice, Other pest. methodReceived must be one of 311, Phone, Email, Walk-in, Referral.
Only extract the incident location and complaint/report information. Do not return any complainant name, personal address, phone number, email address, or other identifying/contact information, even if it appears in the document. facilityName may contain a business or facility name only. Keep complaintDetails concise and omit personal information. Return JSON only.`;

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export const parseComplaintPdf = signedInFn({
  method: 'POST',
  description: 'Extracts non-personal complaint details from a redacted PDF with Gemini',
})
  .validator(z.object({ url: z.string().url() }))
  .handler(async ({ data }) => {
    const fileUrl = new URL(data.url);
    if (fileUrl.protocol !== 'https:' || !['uploads.zite.com', 'eu-uploads.zite.com'].includes(fileUrl.hostname)) {
      throw new ZiteError('BAD_REQUEST', 'Choose a PDF uploaded to this app.');
    }

    const response = await fetch(fileUrl);
    if (!response.ok) throw new ZiteError('BAD_REQUEST', 'The uploaded PDF could not be opened.');
    const maxPdfBytes = 15 * 1024 * 1024;
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > maxPdfBytes) throw new ZiteError('BAD_REQUEST', 'This PDF is too large for automatic reading. You can still attach it and enter details manually.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxPdfBytes) throw new ZiteError('BAD_REQUEST', 'This PDF is too large for automatic reading. You can still attach it and enter details manually.');
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
      throw new ZiteError('BAD_REQUEST', 'The selected file is not a readable PDF.');
    }

    try {
      const { accessToken } = await integrations.get('gemini');
      const model = new GoogleGenerativeAI(accessToken).getGenerativeModel({
        model: 'gemini-3.8-flash',
        generationConfig: { responseMimeType: 'application/json' },
      });
      const result = await model.generateContent([
        prompt,
        { inlineData: { mimeType: 'application/pdf', data: toBase64(bytes) } },
      ]);
      const parsed = extractedSchema.safeParse(JSON.parse(result.response.text()));
      if (!parsed.success) throw new Error('Gemini returned fields in an unexpected format.');
      return parsed.data;
    } catch (error) {
      if (error instanceof ZiteError) throw error;
      console.error('Gemini could not extract complaint details from the uploaded PDF.', error);
      throw new ZiteError('BAD_REQUEST', 'Gemini could not read this PDF. Check that it is redacted and readable, then try again.');
    }
  });
