import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { zite } from 'zitejs/db';
import type { ExistingComplaintMatch } from './batch-pdf-intake';

/**
 * Checks up to 100 Complaint IDs in a single query so the batch PDF/scan queue
 * can immediately flag "Already in app" duplicates (including archived rows).
 */
export const checkExistingComplaintIds = signedInFn({
  method: 'POST',
  description: 'Checks up to 100 Complaint IDs against existing complaints for duplicate detection',
})
  .validator(z.object({
    complaintIds: z.array(z.string().trim().min(1).max(40)).max(100),
  }))
  .handler(async ({ data }) => {
    const normalized = Array.from(
      new Set(data.complaintIds.map(id => id.trim().toUpperCase()).filter(Boolean)),
    );
    if (!normalized.length) {
      return { existing: {} as Record<string, ExistingComplaintMatch> };
    }

    const { rows } = await zite.sql({
      query: `
        SELECT c.id::text AS id, TRIM(c."complaintId") AS "complaintId"
        FROM "Complaints" c
        WHERE UPPER(TRIM(COALESCE(c."complaintId", ''))) IN (
          SELECT jsonb_array_elements_text($1::jsonb)
        )
        ORDER BY c.created_at ASC, c.id ASC
      `,
      params: [JSON.stringify(normalized)],
    });

    const existing: Record<string, ExistingComplaintMatch> = {};
    for (const row of rows) {
      const complaintId = String(row.complaintId ?? '').trim();
      const key = complaintId.toUpperCase();
      if (!key || existing[key]) continue;
      existing[key] = {
        recordId: String(row.id),
        complaintId,
      };
    }

    return { existing };
  });
