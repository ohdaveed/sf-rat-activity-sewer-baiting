import { archiveTablesOn, zite } from './db.server';
import { loadProductCatalog } from './pesticide-catalog.server';
import { staffProductLink } from './pesticide-catalog';
import { ZiteError } from 'zitejs/start';
import type { SaveActivityInput } from './activity.server';
import type { PesticideUnit } from './pest-details';
import { isSupervisor } from './access.server';
import { appliedAtProblem, correctionProblem, correctPesticide, currentPurMark, forPur, isInPur, lastPurMark, purStatus, purTask, readCorrections, readPurHistory, type CorrectionReason } from './pesticide';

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
  // The activity saved with its complaint's ZIP when the phone sent none.
  const zipCode = input.zipCode?.trim() || (await zite.activityAreas.findOne({ id: activityId, fields: ['zipCode'] }))?.zipCode?.trim() || null;
  const catalog = await loadProductCatalog();
  await zite.pesticideApplications.bulkCreate({
    records: missing.map(item => {
      const productId = staffProductLink(catalog, item.product, item.registration, item.unit);
      return {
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
      zipCode,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      ...(productId ? { productRecord: [productId] } : {}),
      };
    }),
    matchOn: ['applicationKey'],
  });
  return missing.length;
}

const isoTime = (value: unknown) => {
  const time = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
  return Number.isNaN(time) ? '' : new Date(time).toISOString();
};

export type ApplicationCorrection = {
  id: string;
  /** How many corrections the person saw, so two people can't overwrite each other. */
  seen: number;
  /** null takes the application out: the record is marked as a mistake and keeps its values. Left out, the product stays as it is. */
  applied?: { product: string; registration: string; amount: number; unit: PesticideUnit } | null;
  /** For "Wrong date or time" only. */
  appliedAt?: string;
  code: CorrectionReason;
  note: string;
};

/**
 * Corrects a saved application and keeps the old value. A technician can't change one after logging it. A supervisor can until
 * it is marked in PUR, so what the state was told and what is saved here stay the same.
 */
export async function correctApplication(input: ApplicationCorrection, user: { id: string; email: string; name?: string | null }) {
  const record = await zite.pesticideApplications.findOne({ id: input.id });
  if (!record) throw new ZiteError('NOT_FOUND', 'This pesticide record no longer exists.');
  if (!(await isSupervisor(user.email))) throw new ZiteError('FORBIDDEN', 'Only a supervisor can change a pesticide after it is logged.');
  if (isInPur({ purHistory: readPurHistory(record.purHistory) })) throw new ZiteError('CONFLICT', 'This is marked as added to PUR, so it can’t be changed. Undo the PUR mark first.');
  const history = readCorrections(record.corrections);
  if (history.length !== input.seen) throw new ZiteError('CONFLICT', 'Someone else just corrected this. Close this and open it again.');
  const timeOnly = input.code === 'Wrong date or time';
  const problem = correctionProblem(input.code, input.note, input.applied === null) || (timeOnly ? appliedAtProblem(input.appliedAt) : '');
  if (problem) throw new ZiteError('BAD_REQUEST', problem);
  const saved = {
    product: record.product ?? '', registration: record.registrationNumber ?? '', amount: record.amount ?? null, unit: record.unit ?? '',
    mistake: Boolean(record.enteredByMistake), appliedAt: isoTime(record.appliedAt),
  };
  const applied = timeOnly ? undefined : input.applied;
  const next = timeOnly ? { ...saved, appliedAt: isoTime(input.appliedAt) } : applied ? { ...saved, ...applied, mistake: false } : { ...saved, mistake: applied === null || saved.mistake };
  const corrections = correctPesticide(saved, next, history, { name: user.name?.trim() || user.email, at: new Date().toISOString(), code: input.code, note: input.note });
  if (!corrections) throw new ZiteError('BAD_REQUEST', 'Nothing was changed.');
  // An amount/time correction keeps the product link; an identity correction must resolve it again.
  const identityChanged = Boolean(applied && (applied.product !== saved.product || applied.registration !== saved.registration || applied.unit !== saved.unit));
  const relink = identityChanged && !archiveTablesOn() && applied
    ? { productRecord: [staffProductLink(await loadProductCatalog(), applied.product, applied.registration, applied.unit)].flatMap(id => id ? [id] : []) }
    : {};
  await zite.pesticideApplications.update({
    id: record.id,
    record: {
      ...relink,
      ...(applied && { product: applied.product, registrationNumber: applied.registration, amount: applied.amount, unit: applied.unit }),
      ...(timeOnly && { appliedAt: next.appliedAt }),
      enteredByMistake: next.mistake,
      corrections: JSON.stringify(corrections),
    },
  });
  // The database can't check and save in one step. So each side looks again after it saves: if someone marked it in PUR
  // meanwhile, this puts the old values back. `savePurMark` does the same for a correction.
  const after = await zite.pesticideApplications.findOne({ id: record.id });
  if (after && isInPur({ purHistory: readPurHistory(after.purHistory) })) {
    await zite.pesticideApplications.update({
      id: record.id,
      record: {
        product: record.product ?? null, registrationNumber: record.registrationNumber ?? null, amount: record.amount ?? null, unit: record.unit ?? null,
        appliedAt: record.appliedAt ?? null, enteredByMistake: saved.mistake, corrections: record.corrections ?? null,
        ...('productRecord' in relink ? { productRecord: record.productRecord ?? [] } : {}),
      },
    });
    throw new ZiteError('CONFLICT', 'Someone just marked this as added to PUR, so your change wasn’t saved. Undo the PUR mark first.');
  }
  return { ok: true };
}

/**
 * Records that the pesticide is in PUR for one report, or on several marked together, or with `undo`, takes back the mark made at that time. `seen` is how
 * many corrections the person saw on each record, so nobody marks an amount they didn't see. Marking twice is safe. Returns
 * the time of the mark, so it can be undone, or null when someone had already marked everything.
 *
 * Records save one at a time. If one fails after others saved, `saved` names the ones that did and `incomplete` is true, so the
 * person is told and Undo takes back exactly those.
 */
export async function savePurMark(input: { records: readonly { id: string; seen: number }[]; undo?: string }, by: string): Promise<{ at: string | null; saved: string[]; incomplete: boolean }> {
  const { records } = await zite.pesticideApplications.findAll({ filters: { id: { in: input.records.map(item => item.id) } } });
  const found = input.records.map(item => {
    const record = records.find(row => row.id === item.id);
    if (!record) throw new ZiteError('NOT_FOUND', 'This pesticide record no longer exists.');
    if (readCorrections(record.corrections).length !== item.seen) throw new ZiteError('CONFLICT', 'Someone just corrected this pesticide record. Check the new details, then try again.');
    return {
      id: record.id, product: record.product ?? '', registration: record.registrationNumber ?? '', amount: record.amount ?? null, unit: record.unit ?? '',
      mistake: Boolean(record.enteredByMistake), purHistory: readPurHistory(record.purHistory), appliedAt: isoTime(record.appliedAt),
    };
  });
  if (input.undo && lastPurMark(found)?.at !== input.undo) throw new ZiteError('CONFLICT', 'Someone else just changed this. Check it, then try again.');
  // Undo still works on a record with no number, because it only takes back a mark.
  if (!input.undo && !found.some(item => purTask(item) === 'add') && found.some(item => purTask(item) === 'blocked')) {
    throw new ZiteError('BAD_REQUEST', 'Add the EPA registration number first. PUR won’t take the pesticide without it.');
  }
  const at = new Date().toISOString();
  const saved: string[] = [];
  let incomplete = false;
  for (const item of found) {
    const current = currentPurMark(item.purHistory);
    const next = input.undo
      ? current?.at === input.undo && item.purHistory.map(mark => (mark === current ? { ...mark, undone: { by, at } } : mark))
      : purTask(item) === 'add' && [...item.purHistory, { inPur: forPur(item), by, at }];
    if (!next) continue;
    try {
      await zite.pesticideApplications.update({ id: item.id, record: { purHistory: JSON.stringify(next) } });
    } catch (error) {
      if (!saved.length) throw error;
      console.error('A PUR mark stopped partway.', error);
      incomplete = true;
      break;
    }
    saved.push(item.id);
  }
  if (input.undo || !saved.length) return { at: saved.length ? at : null, saved, incomplete };
  // A correction saved at the same moment means nobody saw what this marked, so the mark comes off again.
  const { records: after } = await zite.pesticideApplications.findAll({ filters: { id: { in: saved } } });
  const changed = found.filter(item => saved.includes(item.id) && readCorrections(after.find(row => row.id === item.id)?.corrections).length !== input.records.find(row => row.id === item.id)!.seen);
  for (const item of changed) await zite.pesticideApplications.update({ id: item.id, record: { purHistory: item.purHistory.length ? JSON.stringify(item.purHistory) : null } });
  const kept = saved.filter(id => !changed.some(item => item.id === id));
  if (!kept.length) throw new ZiteError('CONFLICT', 'Someone just corrected this pesticide record. Check the new details, then try again.');
  return { at, saved: kept, incomplete: incomplete || changed.length > 0 };
}

const PUR_PAGE = 1_500;

/**
 * Where each activity's pesticide stands with PUR, by the same rule as the badge and the button: still to add,
 * blocked because the EPA registration number is missing, or entered. One whose records were all entered by mistake
 * and never put in PUR is in no list.
 */
export async function activitiesByPur(): Promise<{ toDo: string[]; blocked: string[]; entered: string[] }> {
  const byActivity = new Map<string, Array<Parameters<typeof purStatus>[0][number]>>();
  for (let offset = 0; ; offset += PUR_PAGE) {
    const { rows } = await zite.sql({
      query: `SELECT ap."activityAreasId"::text AS "activityId", p.product, p."registrationNumber" AS registration, p.amount::float8 AS amount, p.unit,
          p."enteredByMistake" AS mistake, p."purHistory" AS "purHistory", p."appliedAt" AS "appliedAt"
        FROM "PesticideApplications" p JOIN "ActivityAreasPesticideApplications" ap ON ap."pesticideApplicationsId" = p.id
        ORDER BY p.id, ap."activityAreasId" LIMIT ${PUR_PAGE} OFFSET $1::int`,
      params: [offset],
    });
    for (const row of rows) {
      const id = String(row.activityId);
      const items = byActivity.get(id) ?? [];
      items.push({
        product: String(row.product ?? ''), registration: String(row.registration ?? ''), amount: row.amount == null ? null : Number(row.amount), unit: String(row.unit ?? ''),
        mistake: row.mistake === true, purHistory: readPurHistory(row.purHistory), appliedAt: isoTime(row.appliedAt),
      });
      byActivity.set(id, items);
    }
    if (rows.length < PUR_PAGE) break;
  }
  const status = [...byActivity].map(([id, items]) => [id, purStatus(items)] as const);
  return {
    toDo: status.filter(([, value]) => value === 'pending').map(([id]) => id),
    blocked: status.filter(([, value]) => value === 'blocked').map(([id]) => id),
    entered: status.filter(([, value]) => value === 'added').map(([id]) => id),
  };
}
