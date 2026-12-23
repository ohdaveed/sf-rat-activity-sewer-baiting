import { zite } from 'zitejs/db';
import type { SaveActivityInput } from './activity.server';

/**
 * A row's pesticide as one line, for a query whose activity is `a`. Records entered by mistake are left out.
 * Activity logged with the older form has its one product on the activity itself.
 */
export const PESTICIDE_LINE_SQL = `COALESCE((
  SELECT string_agg(p.product || ', ' || p.amount::float8::text || ' ' || p.unit, '; ' ORDER BY p."applicationKey")
  FROM "ActivityAreasPesticideApplications" ap JOIN "PesticideApplications" p ON p.id = ap."pesticideApplicationsId"
  WHERE ap."activityAreasId" = a.id AND NOT COALESCE(p."enteredByMistake", false)),
  NULLIF(CONCAT_WS(', ', NULLIF(a."pesticideProduct", ''), NULLIF(CONCAT_WS(' ', a."pesticideAmount"::float8::text, a."pesticideUnit"), '')), ''))`;

export type AppliedPesticide = { product: string; registration: string; amount: number | null; unit: string };

/** Phones with the older form send one product, without a registration number. It is still saved. */
export function appliedPesticides(input: Pick<SaveActivityInput, 'pesticides' | 'pesticideProduct' | 'pesticideAmount' | 'pesticideUnit'>): AppliedPesticide[] {
  if (input.pesticides) return input.pesticides;
  return input.pesticideProduct ? [{ product: input.pesticideProduct, registration: '', amount: input.pesticideAmount ?? null, unit: input.pesticideUnit ?? '' }] : [];
}

/**
 * Saves one record for each product. Safe to repeat: records already saved are left alone, so a retry never undoes a
 * correction. Returns how many were added.
 */
export async function savePesticides(activityId: string, used: readonly AppliedPesticide[], input: SaveActivityInput, appliedAt: string, userId: string): Promise<number> {
  if (!used.length) return 0;
  const keyed = used.map((item, index) => ({ ...item, key: `${input.submissionKey}:${index + 1}` }));
  const { records } = await zite.pesticideApplications.findAll({ filters: { applicationKey: { in: keyed.map(item => item.key) } } });
  const missing = keyed.filter(item => !records.some(record => record.applicationKey === item.key));
  if (!missing.length) return 0;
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
