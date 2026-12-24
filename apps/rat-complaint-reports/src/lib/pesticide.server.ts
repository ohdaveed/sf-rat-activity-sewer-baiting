import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import type { SaveActivityInput } from './activity.server';
import { currentPurMark, forPur, lastPurMark, purGap, purTask, readCorrections, readPurHistory } from './pesticide';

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

/**
 * Records that PUR now matches one report's pesticide, or with `undo`, takes back the mark made at that time. `seen` is how
 * many corrections the person saw on each record, so nobody marks an amount they didn't see. Marking twice is safe. Returns
 * the time of the mark, so it can be undone, or null when someone had already marked everything.
 * A report can't be marked while any record in it lacks what the state's form asks for. Correcting the record clears that.
 */
export async function savePurMark(input: { records: readonly { id: string; seen: number }[]; undo?: string }, by: string): Promise<{ at: string | null }> {
  const { records } = await zite.pesticideApplications.findAll({ filters: { id: { in: input.records.map(item => item.id) } } });
  const found = input.records.map(item => {
    const record = records.find(row => row.id === item.id);
    if (!record) throw new ZiteError('NOT_FOUND', 'This pesticide record no longer exists.');
    if (readCorrections(record.corrections).length !== item.seen) throw new ZiteError('CONFLICT', 'Someone just corrected this pesticide record. Check the new details, then try again.');
    return {
      id: record.id, product: record.product ?? '', registration: record.registrationNumber ?? '', amount: record.amount ?? null, unit: record.unit ?? '',
      mistake: Boolean(record.enteredByMistake), purHistory: readPurHistory(record.purHistory),
    };
  });
  if (input.undo && lastPurMark(found)?.at !== input.undo) throw new ZiteError('CONFLICT', 'Someone else just changed this. Check it, then try again.');
  const gap = !input.undo && found.filter(item => purTask(item).task !== 'none').map(purGap).find(Boolean);
  if (gap) throw new ZiteError('BAD_REQUEST', `${gap} Correct it, then mark it.`);
  const at = new Date().toISOString();
  let saved = false;
  for (const item of found) {
    const current = currentPurMark(item.purHistory);
    const next = input.undo
      ? current?.at === input.undo && item.purHistory.map(mark => (mark === current ? { ...mark, undone: { by, at } } : mark))
      : purTask(item).task !== 'none' && [...item.purHistory, { inPur: forPur(item), by, at }];
    if (!next) continue;
    await zite.pesticideApplications.update({ id: item.id, record: { purHistory: JSON.stringify(next) } });
    saved = true;
  }
  return { at: saved ? at : null };
}

/** The activities with pesticide someone still has to add, change or remove in PUR, by the same rule as the button. */
export async function activitiesWithPurToDo(): Promise<string[]> {
  // One row holding everything, so a limit on rows can't leave any out.
  const { rows } = await zite.sql({
    query: `SELECT COALESCE(jsonb_agg(jsonb_build_object('activityId', ap."activityAreasId", 'product', p.product, 'registration', p."registrationNumber",
        'amount', p.amount, 'unit', p.unit, 'mistake', p."enteredByMistake", 'purHistory', p."purHistory")), '[]'::jsonb)::text AS records
      FROM "PesticideApplications" p JOIN "ActivityAreasPesticideApplications" ap ON ap."pesticideApplicationsId" = p.id`,
  });
  const records = JSON.parse(String(rows[0]?.records ?? '[]')) as { activityId: string; product: string | null; registration: string | null; amount: number | null; unit: string | null; mistake: boolean | null; purHistory: string | null }[];
  return [...new Set(records.filter(record => purTask({
    product: record.product ?? '', registration: record.registration ?? '', amount: record.amount, unit: record.unit ?? '',
    mistake: Boolean(record.mistake), purHistory: readPurHistory(record.purHistory),
  }).task !== 'none').map(record => record.activityId))];
}
