import { zite } from './db.server';

/** A trimmed 311 Case # already used by another complaint, including archived complaints. */
export async function find311CaseNumberConflict(value: string | null | undefined, exceptComplaintId?: string) {
  const caseNumber = value?.trim() ?? '';
  if (!caseNumber) return undefined;

  const { rows } = await zite.sql({
    query: `
      SELECT id::text AS id
      FROM "Complaints"
      WHERE UPPER(TRIM(COALESCE("_311CaseNumber", ''))) = UPPER($1)
        AND ($2::text IS NULL OR id::text <> $2)
      ORDER BY created_at, id
      LIMIT 1
    `,
    params: [caseNumber, exceptComplaintId ?? null],
  });
  return rows[0]?.id ? String(rows[0].id) : undefined;
}

export function duplicate311CaseNumberMessage(value: string) {
  return `311 Case # ${value.trim()} is already used by another complaint.`;
}
