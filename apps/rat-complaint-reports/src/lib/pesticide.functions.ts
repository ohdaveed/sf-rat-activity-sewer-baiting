import { z } from 'zod';
import { zite } from 'zitejs/db';
import { signedInFn, ZiteError } from 'zitejs/start';
import { isSupervisor } from './access.server';
import { PESTICIDE_UNITS } from './pest-details';
import { CORRECTION_REASONS, correctionProblem, correctPesticide, readCorrections, registrationProblem } from './pesticide';
import { savePurMark } from './pesticide.server';

export const correctPesticideApplication = signedInFn({ method: 'POST', description: 'Corrects a logged pesticide application and keeps the old value' })
  .validator(z.object({
    id: z.string().min(1),
    /** How many corrections the person saw, so two people can't overwrite each other. */
    seen: z.number().int().min(0),
    /** null takes the application out: the record is marked as a mistake and keeps its values. */
    applied: z.object({
      product: z.string().trim().min(1).max(200),
      registration: z.string().trim().min(1).max(60),
      amount: z.number().positive().max(99999.99),
      unit: z.enum(PESTICIDE_UNITS),
    }).nullable(),
    code: z.enum(CORRECTION_REASONS),
    /** Needed only for "Other". */
    note: z.string().trim().max(500).default(''),
  }))
  .handler(async ({ data, context }) => {
    const record = await zite.pesticideApplications.findOne({ id: data.id });
    if (!record) throw new ZiteError('NOT_FOUND', 'This pesticide record no longer exists.');
    if (![record.appliedBy ?? []].flat().includes(context.user.id) && !(await isSupervisor(context.user.email))) {
      throw new ZiteError('FORBIDDEN', 'Only the technician who applied it or a supervisor can correct this.');
    }
    const history = readCorrections(record.corrections);
    if (history.length !== data.seen) throw new ZiteError('CONFLICT', 'Someone else just corrected this. Close this and open it again.');
    const saved = { product: record.product ?? '', registration: record.registrationNumber ?? '', amount: record.amount ?? null, unit: record.unit ?? '', mistake: Boolean(record.enteredByMistake) };
    const problem = correctionProblem(data.code, data.note, saved, data.applied) || (data.applied ? registrationProblem(data.applied.registration) : '');
    if (problem) throw new ZiteError('BAD_REQUEST', problem);
    const next = data.applied ? { ...data.applied, mistake: false } : { ...saved, mistake: true };
    const corrections = correctPesticide(saved, next, history, { name: context.user.name?.trim() || context.user.email, at: new Date().toISOString(), code: data.code, note: data.note });
    if (!corrections) throw new ZiteError('BAD_REQUEST', 'Nothing was changed.');
    await zite.pesticideApplications.update({
      id: record.id,
      record: {
        ...(data.applied && { product: data.applied.product, registrationNumber: data.applied.registration, amount: data.applied.amount, unit: data.applied.unit }),
        enteredByMistake: next.mistake,
        corrections: JSON.stringify(corrections),
      },
    });
    return { ok: true };
  });

export const markPur = signedInFn({ method: 'POST', description: "Records that the state's Pesticide Use Report matches a mosquito report's pesticide, or undoes that" })
  .validator(z.object({
    records: z.array(z.object({ id: z.string().uuid(), seen: z.number().int().min(0) })).min(1).max(50),
    /** The time of the mark to take back. */
    undo: z.string().datetime().optional(),
  }))
  .handler(({ data, context }) => savePurMark(data, context.user.name?.trim() || context.user.email));
