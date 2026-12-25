import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { resendMosquitoAlert } from './mosquito-alert-resend.server';
import { correctMosquitoReport } from './mosquito-correction.server';
import { LIFE_STAGES, STANDING_WATER, STREET_SIDES, WATER_SOURCES } from './pest-details';
import { SIGN_LEVELS } from './sign-levels';

export const saveMosquitoCorrection = signedInFn({ method: 'POST', description: 'Corrects a mosquito report and keeps the old answers' })
  .validator(z.object({
    id: z.string().uuid(),
    seen: z.number().int().min(0),
    answers: z.object({
      observedAt: z.string().datetime(),
      standingWater: z.enum(STANDING_WATER),
      waterSources: z.array(z.enum(WATER_SOURCES)),
      waterOther: z.string().trim().max(300),
      lifeStages: z.array(z.enum(LIFE_STAGES)),
      level: z.enum(SIGN_LEVELS),
      sides: z.array(z.enum(STREET_SIDES)),
      spotNote: z.string().trim().max(250),
    }),
  }))
  .handler(({ data, context }) => correctMosquitoReport(data, context.user));

export const sendMissedMosquitoAlert = signedInFn({ method: 'POST', description: 'Sends a mosquito alert email that did not go out when the activity was logged' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(({ data, context }) => resendMosquitoAlert(data.id, context.user));
