import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { requireSupervisor } from './access.server';
import { loadRepeatBasins, loadTreatmentFailures, sendFailureNotice, settleFailure } from './treatment-failures.server';
import { refuseRetiredPestecAction } from './retired-workflows.server';

export const listTreatmentFailures = signedInFn({ method: 'GET', description: 'Lists catch basins where Pestec’s treatment failed (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'review treatment failures');
    return loadTreatmentFailures();
  });

export const listRepeatBasins = signedInFn({ method: 'GET', description: 'Lists catch basins where Pestec’s treatment keeps failing (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'review repeat catch basins');
    return loadRepeatBasins();
  });

export const sendTreatmentFailureNotice = signedInFn({ method: 'POST', description: 'Emails Pestec a treatment failure notice (supervisors only)' })
  .validator(z.object({ activityId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    refuseRetiredPestecAction();
    await requireSupervisor(context.user, 'send treatment failure notices');
    return { outcome: await sendFailureNotice(data.activityId, context.user) };
  });

export const settleTreatmentFailure = signedInFn({ method: 'POST', description: 'Marks a treatment failure resolved or not a failure (supervisors only)' })
  .validator(z.object({ activityId: z.string().uuid(), status: z.enum(['Resolved', 'Not a failure']), note: z.string().trim().min(1, 'Add a short note.').max(1000) }))
  .handler(async ({ data, context }) => {
    await requireSupervisor(context.user, 'settle treatment failures');
    await settleFailure(data.activityId, data.status, data.note, context.user);
    return { ok: true };
  });
