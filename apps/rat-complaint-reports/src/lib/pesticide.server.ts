import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import type { SaveActivityInput } from './activity.server';

/** The unit as `amountText` writes it: "1 briquet", "2 briquets", "1.5 fl oz". */
const unitSql = (amount: string, unit: string) =>
  `CASE WHEN ${unit} IN ('Briquets', 'Tablets') THEN lower(CASE WHEN ${amount} = 1 THEN rtrim(${unit}, 's') ELSE ${unit} END) ELSE ${unit} END`;

/**
 * A row's pesticide as one line, for a query whose activity is `a`. Records entered by mistake are left out.
 * Activity logged with the older form has its one product on the activity itself.
 */
export const PESTICIDE_LINE_SQL = `COALESCE((
  SELECT string_agg(p.product || ', ' || p.amount::float8::text || ' ' || ${unitSql('p.amount', 'p.unit')}, '; ' ORDER BY p."applicationKey")
  FROM "ActivityAreasPesticideApplications" ap JOIN "PesticideApplications" p ON p.id = ap."pesticideApplicationsId"
  WHERE ap."activityAreasId" = a.id AND NOT COALESCE(p."enteredByMistake", false)),
  NULLIF(CONCAT_WS(', ', NULLIF(a."pesticideProduct", ''), NULLIF(CONCAT_WS(' ', a."pesticideAmount"::float8::text, ${unitSql('a."pesticideAmount"', 'a."pesticideUnit"')}), '')), ''))`;

/** The same line for records read without SQL. Null means none. */
export async function pesticideLines(activityIds: readonly string[]): Promise<Map<string, string | null>> {
  if (!activityIds.length) return new Map();
  const { rows } = await zite.sql({
    query: `SELECT a.id::text AS id, ${PESTICIDE_LINE_SQL} AS pesticide FROM "ActivityAreas" a WHERE a.id = ANY(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::uuid))`,
    params: [JSON.stringify(activityIds)],
  });
  return new Map(rows.map(row => [String(row.id), row.pesticide ? String(row.pesticide) : null]));
}

export type AppliedPesticide = { product: string; registration: string; amount: number | null; unit: string };

/** Phones with the older form send one product, without a registration number. It is still saved. */
export function appliedPesticides(input: Pick<SaveActivityInput, 'pesticides' | 'pesticideProduct' | 'pesticideAmount' | 'pesticideUnit'>): AppliedPesticide[] {
  if (input.pesticides) return input.pesticides;
  return input.pesticideProduct ? [{ product: input.pesticideProduct, registration: '', amount: input.pesticideAmount ?? null, unit: input.pesticideUnit ?? '' }] : [];
}

/**
 * Saves one record for each product. Safe to repeat: records already saved are left alone, so a retry never undoes a
 * correction. Returns how many were added. Only the technician who logged the activity may add to it (`own`).
 */
export async function savePesticides(activityId: string, used: readonly AppliedPesticide[], input: SaveActivityInput, appliedAt: string, userId: string, own = true): Promise<number> {
  if (!used.length) return 0;
  const keyed = used.map((item, index) => ({ ...item, key: `${input.submissionKey}:${index + 1}` }));
  const { records } = await zite.pesticideApplications.findAll({ filters: { applicationKey: { in: keyed.map(item => item.key) } } });
  const missing = keyed.filter(item => !records.some(record => record.applicationKey === item.key));
  if (!missing.length) return 0;
  // An error keeps it on the phone, so the pesticide isn't lost.
  if (!own) throw new ZiteError('FORBIDDEN', 'Someone else logged this. They need to sign in to finish saving its pesticide.');
  await zite.pesticideApplications.bulkCreate({
    records: missing.map(item => ({
      applicationKey: item.key,
      activity: [activityId],
      product: item.product,
      registrationNumber: item.registration || null,
      amount: item.amount,
      unit: item.unit || null,
      appliedAt,
      appliedBy: [userId],
      location: input.location.trim(),
      crossStreet: input.crossStreet?.trim() || null,
      zipCode: input.zipCode?.trim() || null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
    })),
    matchOn: ['applicationKey'],
  });
  return missing.length;
}
