import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { PESTICIDE_UNITS } from './pest-details';
import { CORRECTION_REASONS, PUR_MARK_MAX } from './pesticide';
import { correctApplication, savePurMark } from './pesticide.server';

export const correctPesticideApplication = signedInFn({ method: 'POST', description: 'Corrects a logged pesticide application and keeps the old value' })
  .validator(z.object({
    id: z.string().min(1),
    /** How many corrections the person saw, so two people can't overwrite each other. */
    seen: z.number().int().min(0),
    /** null takes the application out. Left out, the product stays as it is. */
    applied: z.object({
      product: z.string().trim().min(1).max(200),
      registration: z.string().trim().min(1).max(60),
      amount: z.number().positive().max(99999.99),
      unit: z.enum(PESTICIDE_UNITS),
    }).nullish(),
    /** For "Wrong date or time" only. */
    appliedAt: z.string().datetime().optional(),
    code: z.enum(CORRECTION_REASONS),
    /** Needed only for "Other". */
    note: z.string().trim().max(500).default(''),
  }))
  .handler(({ data, context }) => correctApplication(data, context.user));

export const markPur = signedInFn({ method: 'POST', description: "Records that the state's Pesticide Use Report matches the pesticide on one or more mosquito reports, or undoes that" })
  .validator(z.object({
    records: z.array(z.object({ id: z.string().uuid(), seen: z.number().int().min(0) })).min(1).max(PUR_MARK_MAX),
    /** The time of the mark to take back. */
    undo: z.string().datetime().optional(),
  }))
  .handler(({ data, context }) => savePurMark(data, context.user.name?.trim() || context.user.email));
